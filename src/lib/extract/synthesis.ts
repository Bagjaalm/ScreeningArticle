// Synthesis by theme: every finding gathered under its theme, grouped by study,
// with a count of how many studies support each theme. Pure, so it is testable.
import { shortCite, type ExArticle, type ExField, type ExHighlight, type ExTemplate, type ExTheme } from "./model";
import { vancouver } from "./summary";

export interface SynthStudy {
  article: ExArticle;
  items: ExHighlight[];
}

export interface SynthGroup {
  /** null for findings that have no theme yet */
  theme: ExTheme | null;
  name: string;
  color: string;
  studies: SynthStudy[];
  findings: number;
}

export const UNGROUPED = "Not grouped yet";

/**
 * One group per theme (in theme order), then "Not grouped yet" when some findings have no theme.
 * Inside a group: studies by citation number, a study's findings by page.
 */
export function buildSynthesis(themes: ExTheme[], findings: ExHighlight[], articles: ExArticle[], num: Map<string, number>): SynthGroup[] {
  const art = new Map(articles.map((a) => [a.id, a]));
  const known = new Set(themes.map((t) => t.id));
  const make = (theme: ExTheme | null, items: ExHighlight[]): SynthGroup => {
    const by = new Map<string, ExHighlight[]>();
    for (const h of items) {
      if (!art.has(h.article_id)) continue;
      by.set(h.article_id, [...(by.get(h.article_id) ?? []), h]);
    }
    const studies = [...by.entries()]
      .map(([id, hs]) => ({ article: art.get(id)!, items: [...hs].sort((a, b) => a.page - b.page || a.created_at.localeCompare(b.created_at)) }))
      .sort((a, b) => (num.get(a.article.id) ?? 1e9) - (num.get(b.article.id) ?? 1e9));
    return {
      theme,
      name: theme?.name ?? UNGROUPED,
      color: theme?.color ?? "#52606d",
      studies,
      findings: studies.reduce((n, s) => n + s.items.length, 0),
    };
  };
  const groups = themes.map((t) => make(t, findings.filter((f) => f.theme_id === t.id)));
  const loose = findings.filter((f) => !f.theme_id || !known.has(f.theme_id));
  if (loose.length) groups.push(make(null, loose));
  return groups;
}

/** "4 of 9 studies" style wording for how widely a theme is supported. */
export function supportLabel(n: number, total: number) {
  return `${n} of ${total} stud${total === 1 ? "y" : "ies"}`;
}

/** The form box a highlight was filed in, for "from Outcomes" labels. */
export function boxOf(h: ExHighlight, article: ExArticle, templates: ExTemplate[]): ExField | undefined {
  return (templates.find((x) => x.id === article.template_id) ?? templates[0])?.fields.find((x) => x.id === h.field_id);
}

/** One spreadsheet row per finding, for the CSV export (opens in Excel). */
export function synthesisRows(groups: SynthGroup[], templates: ExTemplate[], num: Map<string, number>, totalStudies: number): Record<string, string | number>[] {
  type Row = Record<string, string | number>;
  return groups.flatMap((g): Row[] => {
    const base = {
      theme: g.name,
      "studies supporting theme": g.studies.length,
      "of total studies": totalStudies,
      "findings in theme": g.findings,
      "my theme summary": g.theme?.description ?? "",
    };
    if (!g.studies.length) {
      return [{ ...base, "ref no": "", citation: "", title: "", authors: "", year: "", journal: "", doi: "", page: "", "my note": "", "highlighted text": "", box: "" }];
    }
    return g.studies.flatMap((s) => s.items.map((h) => ({
      ...base,
      "ref no": num.get(s.article.id) ?? "",
      citation: shortCite(s.article),
      title: s.article.title,
      authors: s.article.authors.join("; "),
      year: s.article.year ?? "",
      journal: s.article.journal,
      doi: s.article.doi,
      page: h.page,
      "my note": h.note,
      "highlighted text": h.kind === "area" ? "(picture of an area)" : h.text,
      box: boxOf(h, s.article, templates)?.label ?? "",
    })));
  });
}

/** The references used in the synthesis, in citation-number order, Vancouver style. */
export function synthesisReferences(groups: SynthGroup[], num: Map<string, number>) {
  const seen = new Map<string, ExArticle>();
  for (const g of groups) for (const s of g.studies) seen.set(s.article.id, s.article);
  return [...seen.values()]
    .sort((a, b) => (num.get(a.id) ?? 1e9) - (num.get(b.id) ?? 1e9))
    .map((a) => ({ n: num.get(a.id) ?? 0, text: vancouver(a) }));
}

export function safeFileName(s: string) {
  return (s.trim().replace(/[^\w\- ]+/g, "").replace(/\s+/g, "_").slice(0, 60) || "synthesis");
}
