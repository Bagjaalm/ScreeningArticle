import Papa from "papaparse";
import { normTitle } from "../dedupe";
import type { Decision, Stage } from "../types";

/**
 * Bring screening decisions from a CSV back into a review.
 *
 * Typical flow: export the references from Saring as CSV, screen them elsewhere (by hand or with an AI)
 * in an extra column, then import the file again. Rows are matched to the review's existing references
 * (by Saring's "id" column, checked against the title, then DOI, PMID or title), so nothing is added twice.
 *
 * Understood columns:
 * - Saring's own export: title_abstract_decision / title_abstract_reasons, full_text_decision / full_text_reasons
 * - one extra decision column for title & abstract screening, e.g. "pra_skrining_claude", "decision",
 *   "keputusan", "ai_decision", with an optional reason column ("alasan_claude", "reason", "alasan", ...)
 */

export type Verdict = Decision | "duplicate" | null;

export interface DecisionColumns {
  id?: string;
  title?: string;
  doi?: string;
  pmid?: string;
  ta?: string;
  taReasons?: string;
  ft?: string;
  ftReasons?: string;
  extra?: string;
  extraReasons?: string;
}

export interface DecisionRowIn {
  key: string; // the file's own id for the row ("id" column), or its row number
  seq: number | null;
  title: string;
  doi: string;
  pmid: string;
  ta: Verdict;
  taReasons: string[];
  ft: Verdict;
  ftReasons: string[];
  extra: Verdict;
  extraReason: string;
}

export interface DecisionFile {
  columns: DecisionColumns;
  rows: DecisionRowIn[];
}

const SARING = new Set(["title_abstract_decision", "title_abstract_reasons", "full_text_decision", "full_text_reasons"]);
const norm = (h: string) => h.trim().toLowerCase().replace(/[\s\-]+/g, "_");

/** Interpret a free-text decision ("Exclude jelas", "Include", "Sisa untuk diskrining", "Duplikat", ...). */
export function verdictOf(raw: string): Verdict {
  const v = raw.trim().toLowerCase();
  if (!v) return null;
  if (/dupli/.test(v)) return "duplicate";
  if (/^(undecided|belum|sisa|pending|to screen|unscreened|none|n\/a|-)/.test(v) || /untuk di ?skrining|perlu di ?cek|to be screened/.test(v)) return null;
  if (/\b(maybe|mungkin|ragu|unclear|uncertain|unsure)\b/.test(v)) return "maybe";
  if (/(exclu|eksklu|tolak|reject)/.test(v) || /^(no|tidak)$/.test(v)) return "exclude";
  if (/(inclu|inklu|masuk|accept|keep)/.test(v) || /^(yes|ya)$/.test(v)) return "include";
  return null;
}

/** Find the columns this feature understands. Returns null when the file holds no decisions. */
export function findDecisionColumns(headers: string[]): DecisionColumns | null {
  const by = new Map(headers.map((h) => [norm(h), h]));
  const pick = (...names: string[]) => names.map((n) => by.get(n)).find(Boolean);
  const cols: DecisionColumns = {
    id: pick("id", "saring_id", "record_id", "seq"),
    title: pick("title", "article_title", "document_title", "ti"),
    doi: pick("doi", "di"),
    pmid: pick("pmid", "pubmed_id"),
    ta: pick("title_abstract_decision"),
    taReasons: pick("title_abstract_reasons"),
    ft: pick("full_text_decision"),
    ftReasons: pick("full_text_reasons"),
  };
  const others = headers.filter((h) => !SARING.has(norm(h)));
  cols.extra = others.find((h) => /(skrining|screening|decision|keputusan|verdict)/.test(norm(h)));
  if (cols.extra) {
    cols.extraReasons = others.find((h) => h !== cols.extra && /(alasan|reason|rationale|justification)/.test(norm(h)));
  }
  return cols.ta || cols.ft || cols.extra ? cols : null;
}

const list = (v: string) => (v ?? "").split(/;\s*/).map((s) => s.trim()).filter(Boolean);

export function parseDecisionCSV(text: string): DecisionFile | null {
  const res = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim() });
  const columns = findDecisionColumns(res.meta.fields ?? []);
  if (!columns) return null;
  const g = (row: Record<string, string>, c?: string) => (c ? (row[c] ?? "").trim() : "");
  const rows = res.data.map((row, i) => {
    const id = g(row, columns.id);
    return {
      key: id || `row ${i + 2}`,
      seq: /^\d+$/.test(id) ? Number(id) : null,
      title: g(row, columns.title),
      doi: g(row, columns.doi),
      pmid: g(row, columns.pmid),
      ta: verdictOf(g(row, columns.ta)),
      taReasons: list(g(row, columns.taReasons)),
      ft: verdictOf(g(row, columns.ft)),
      ftReasons: list(g(row, columns.ftReasons)),
      extra: verdictOf(g(row, columns.extra)),
      extraReason: g(row, columns.extraReasons),
    };
  });
  return { columns, rows };
}

/** Cheap check on the first line of a CSV, used to offer this import from the regular import dialog. */
export function looksLikeDecisionCSV(text: string): boolean {
  const first = text.replace(/^﻿/, "").split(/\r?\n/, 1)[0] ?? "";
  if (first.includes("\t")) return false;
  const headers = Papa.parse<string[]>(first).data[0] ?? [];
  return findDecisionColumns(headers) !== null;
}

export interface ExistingArticle {
  id: string;
  seq: number;
  title: string;
  doi: string;
  pmid: string;
  dup_status: string | null;
}

export interface PlannedDecision {
  articleId: string;
  stage: Stage;
  decision: Decision;
  reasons: string[];
  note: string; // longer explanation kept as a note on the article ("" for none)
  fromExtra: boolean;
}

export interface DecisionPlan {
  total: number;
  matched: number;
  unmatched: string[]; // file ids of rows that matched no reference
  decisions: PlannedDecision[];
  kept: number; // rows skipped because you already decided them
  duplicates: { dropId: string; keepId: string | null }[];
  undecided: number; // matched rows with nothing to apply (left to screen)
  newReasons: string[];
  counts: Record<Decision, number>;
}

const cleanDoi = (d: string) => d.trim().toLowerCase().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/, "");

/** "Category: detail" → reason "Category" plus the full text as a note. */
export function splitReason(text: string): { reason: string; note: string } {
  const t = text.trim();
  if (!t) return { reason: "", note: "" };
  const m = t.match(/^([^:]{2,80}):\s*(.+)$/);
  if (m) return { reason: m[1].trim(), note: t };
  return t.length > 80 ? { reason: t.slice(0, 77).trimEnd() + "…", note: t } : { reason: t, note: "" };
}

export function planDecisions(
  file: DecisionFile,
  articles: ExistingArticle[],
  mine: Set<string>, // `${articleId}|${stage}` for decisions you already made
  opts: { overwrite: boolean; knownReasons: string[] },
): DecisionPlan {
  const bySeq = new Map<number, ExistingArticle>();
  const byDoi = new Map<string, ExistingArticle>();
  const byPmid = new Map<string, ExistingArticle>();
  const byTitle = new Map<string, ExistingArticle>();
  // active references win over deleted duplicates when both match
  for (const a of [...articles].sort((x, y) => Number(!!y.dup_status) - Number(!!x.dup_status))) {
    bySeq.set(a.seq, a);
    if (a.doi) byDoi.set(cleanDoi(a.doi), a);
    if (a.pmid) byPmid.set(a.pmid.trim(), a);
    const t = normTitle(a.title);
    if (t.length > 10) byTitle.set(t, a);
  }

  const matchRow = (r: DecisionRowIn): ExistingArticle | null => {
    const t = normTitle(r.title);
    if (r.seq !== null) {
      const a = bySeq.get(r.seq);
      // the id only counts when the title agrees, so a file from another review can't hit the wrong article
      if (a && (!t || normTitle(a.title) === t)) return a;
    }
    return (r.doi && byDoi.get(cleanDoi(r.doi))) || (r.pmid && byPmid.get(r.pmid.trim())) || (t.length > 10 && byTitle.get(t)) || null;
  };

  const plan: DecisionPlan = {
    total: file.rows.length, matched: 0, unmatched: [], decisions: [], kept: 0, duplicates: [], undecided: 0, newReasons: [],
    counts: { include: 0, maybe: 0, exclude: 0 },
  };
  const known = new Set(opts.knownReasons.map((r) => r.toLowerCase()));
  const fileIdToArticle = new Map<string, string>();
  const matched: [DecisionRowIn, ExistingArticle][] = [];
  const seen = new Set<string>();
  for (const r of file.rows) {
    const a = matchRow(r);
    if (!a || seen.has(a.id)) {
      if (!a) plan.unmatched.push(r.key);
      continue;
    }
    seen.add(a.id);
    fileIdToArticle.set(r.key, a.id);
    matched.push([r, a]);
  }
  plan.matched = matched.length;

  for (const [r, a] of matched) {
    let any = false;
    if (r.extra === "duplicate" || (r.extra === null && r.ta === "duplicate")) {
      const ref = r.extraReason.match(/(\d+)\s*$/)?.[1];
      const keepId = ref ? (fileIdToArticle.get(ref) ?? bySeq.get(Number(ref))?.id ?? null) : null;
      if (!a.dup_status && keepId !== a.id) plan.duplicates.push({ dropId: a.id, keepId });
      continue;
    }
    const stages: [Stage, Verdict, string[], string, boolean][] = [];
    if (r.extra) {
      const { reason, note } = splitReason(r.extraReason);
      const reasons = r.extra === "exclude" ? (reason ? [reason] : r.taReasons) : [];
      stages.push(["title_abstract", r.extra, reasons, note, true]);
    } else if (r.ta) stages.push(["title_abstract", r.ta, r.ta === "exclude" ? r.taReasons : [], "", false]);
    if (r.ft) stages.push(["full_text", r.ft, r.ft === "exclude" ? r.ftReasons : [], "", false]);
    for (const [stage, v, reasons, note, fromExtra] of stages) {
      if (!v || v === "duplicate") continue;
      any = true;
      if (!opts.overwrite && mine.has(`${a.id}|${stage}`)) {
        plan.kept++;
        continue;
      }
      plan.decisions.push({ articleId: a.id, stage, decision: v, reasons, note, fromExtra });
      if (stage === "title_abstract") plan.counts[v]++;
      for (const x of reasons) if (!known.has(x.toLowerCase())) { known.add(x.toLowerCase()); plan.newReasons.push(x); }
    }
    if (!any) plan.undecided++;
  }
  return plan;
}
