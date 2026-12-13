/**
 * Exports for bibliometric tools (VOSviewer, Bibliometrix, CiteSpace).
 *
 * Records imported from the same kind of file are written back with their original
 * fields (kept in `raw`), so cited references, affiliations and database ids survive
 * the round trip and citation / co-citation maps still work. Records from any other
 * source are rebuilt from the fields Saring knows.
 */
import Papa from "papaparse";
import type { ParsedRef, RawRecord } from "./import/types";

export type BiblioRef = Omit<ParsedRef, "raw"> & { raw?: RawRecord | null };

// ---------------------------------------------------------------- names

/** Split an author string into surname and given names, whatever style it was imported in. */
export function splitName(name: string): { last: string; given: string } {
  const n = name.trim();
  if (n.includes(",")) {
    const [last, ...rest] = n.split(",");
    return { last: last.trim(), given: rest.join(",").trim() };
  }
  const parts = n.split(/\s+/);
  if (parts.length > 1 && /^[A-Z]{1,3}$/.test(parts[parts.length - 1])) {
    // "Liu F" / "Liu FS" (MEDLINE / Scopus style)
    return { last: parts.slice(0, -1).join(" "), given: parts[parts.length - 1] };
  }
  if (parts.length === 1) return { last: n, given: "" };
  return { last: parts[parts.length - 1], given: parts.slice(0, -1).join(" ") };
}

function initials(given: string): string {
  if (/^[A-Z]{1,3}$/.test(given)) return given;
  return given
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((p) => p.split("-").map((q) => q[0]?.toUpperCase() ?? "").join("-"))
    .join("");
}

/** "Liu, F" (Web of Science AU) */
export const wosName = (a: string) => {
  const { last, given } = splitName(a);
  return given ? `${last}, ${initials(given)}` : last;
};

/** "Liu F." (Scopus Authors) */
export const scopusName = (a: string) => {
  const { last, given } = splitName(a);
  const i = initials(given);
  return i ? `${last} ${i.split("").filter((c) => c !== "-").join(".")}.` : last;
};

const fullName = (a: string) => {
  const { last, given } = splitName(a);
  return given ? `${last}, ${given}` : last;
};

function pageRange(pages: string): [string, string] {
  const [sp = "", ep = ""] = pages.split(/[-–]/).map((p) => p.trim());
  return [sp, ep];
}

const DOC_TYPES: Record<string, string> = {
  jour: "Article", journal: "Article", article: "Article", "journal article": "Article", j: "Article",
  conf: "Conference Paper", cpaper: "Conference Paper", "conference paper": "Conference Paper", inproceedings: "Conference Paper",
  book: "Book", chap: "Book Chapter", review: "Review",
};
const docType = (t: string) => DOC_TYPES[t.trim().toLowerCase()] ?? (t.trim() || "Article");

// ---------------------------------------------------------------- Web of Science plain text

/** True when a CSV raw record is a Web of Science tab-delimited row (headers are WoS field tags). */
function isWosTab(raw: RawRecord) {
  return raw.format === "csv" && raw.fields.some(([h]) => h === "UT" || h === "PT") && raw.fields.every(([h]) => /^[A-Z][A-Z0-9]$/.test(h));
}

const WOS_LIST_TAGS = new Set(["AU", "AF", "CR", "BE", "CA"]);

function wosFields(r: BiblioRef): [string, string][] {
  if (r.raw?.format === "ciw") return r.raw.fields;
  if (r.raw && isWosTab(r.raw)) {
    return r.raw.fields.flatMap(([tag, v]) =>
      WOS_LIST_TAGS.has(tag) ? v.split(/;\s*/).filter(Boolean).map((x) => [tag, x.trim()] as [string, string]) : [[tag, v.trim()] as [string, string]],
    );
  }
  const [bp, ep] = pageRange(r.pages);
  const out: [string, string][] = [["PT", "J"]];
  for (const a of r.authors) out.push(["AU", wosName(a)]);
  for (const a of r.authors) out.push(["AF", fullName(a)]);
  out.push(
    ["TI", r.title], ["SO", r.journal.toUpperCase()], ["LA", r.language], ["DT", docType(r.publication_type)],
    ["DE", r.keywords.join("; ")], ["AB", r.abstract], ["PU", r.publisher], ["PY", r.year ? String(r.year) : ""],
    ["VL", r.volume], ["IS", r.issue], ["BP", bp], ["EP", ep], ["DI", r.doi], ["PM", r.pmid],
  );
  return out.filter(([, v]) => v);
}

/** Web of Science "Plain text" (.txt). VOSviewer: "Read data from bibliographic database files" → Web of Science. */
export function toWoS(list: BiblioRef[]): string {
  const recs = list.map((r) => {
    let s = "";
    let prev = "";
    for (const [tag, raw] of wosFields(r)) {
      if (tag === "FN" || tag === "VR" || tag === "ER" || tag === "EF") continue;
      const v = raw.replace(/\s*\n\s*/g, " ");
      s += tag === prev ? `   ${v}\n` : `${tag} ${v}\n`;
      prev = tag;
    }
    return s + "ER\n";
  });
  return `FN Clarivate Analytics Web of Science\nVR 1.0\n${recs.join("\n")}\nEF\n`;
}

// ---------------------------------------------------------------- Scopus CSV

const SCOPUS_COLUMNS = [
  "Authors", "Author full names", "Title", "Year", "Source title", "Volume", "Issue", "Art. No.", "Page start", "Page end",
  "Cited by", "DOI", "Link", "Affiliations", "Abstract", "Author Keywords", "Index Keywords", "References", "Publisher",
  "PubMed ID", "Language of Original Document", "Document Type", "Source", "EID",
];

function isScopus(raw: RawRecord) {
  return raw.format === "csv" && raw.fields.some(([h]) => h === "Source title" || h === "EID");
}

function scopusRow(r: BiblioRef): Record<string, string> {
  if (r.raw && isScopus(r.raw)) return Object.fromEntries(r.raw.fields);
  const [sp, ep] = pageRange(r.pages);
  return {
    Authors: r.authors.map(scopusName).join("; "),
    "Author full names": r.authors.map(fullName).join("; "),
    Title: r.title,
    Year: r.year ? String(r.year) : "",
    "Source title": r.journal,
    Volume: r.volume,
    Issue: r.issue,
    "Page start": sp,
    "Page end": ep,
    DOI: r.doi,
    Link: r.url,
    Abstract: r.abstract,
    "Author Keywords": r.keywords.join("; "),
    Publisher: r.publisher,
    "PubMed ID": r.pmid,
    "Language of Original Document": r.language,
    "Document Type": docType(r.publication_type),
  };
}

/** Scopus CSV. VOSviewer: "Read data from bibliographic database files" → Scopus. */
export function toScopusCSV(list: BiblioRef[]): string {
  const rows = list.map(scopusRow);
  // Keep the column order of the original Scopus export, then add the standard columns it lacked.
  const cols: string[] = [];
  const seen = new Set<string>();
  const add = (c: string) => { if (!seen.has(c)) { seen.add(c); cols.push(c); } };
  for (const r of list) if (r.raw && isScopus(r.raw)) r.raw.fields.forEach(([h]) => add(h));
  SCOPUS_COLUMNS.forEach(add);
  for (const row of rows) Object.keys(row).forEach(add);
  return "﻿" + Papa.unparse({ fields: cols, data: rows.map((row) => cols.map((c) => row[c] ?? "")) }, { newline: "\n" });
}

// ---------------------------------------------------------------- RIS

const risLine = (t: string, v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "" : `${t}  - ${v}\n`);

function risRebuilt(a: BiblioRef): string {
  let s = "TY  - JOUR\n";
  s += risLine("TI", a.title);
  for (const au of a.authors) s += risLine("AU", au);
  s += risLine("PY", a.year) + risLine("DA", a.pub_date) + risLine("T2", a.journal) + risLine("VL", a.volume) + risLine("IS", a.issue);
  const [sp, ep] = pageRange(a.pages);
  s += risLine("SP", sp) + risLine("EP", ep) + risLine("DO", a.doi) + risLine("UR", a.url) + risLine("AN", a.pmid) + risLine("AB", a.abstract) + risLine("LA", a.language) + risLine("PB", a.publisher);
  for (const k of a.keywords) s += risLine("KW", k);
  return s + "ER  - \n";
}

/** RIS; records imported from RIS keep every original tag. */
export function toRIS(list: BiblioRef[]): string {
  return list
    .map((a) => {
      if (a.raw?.format !== "ris") return risRebuilt(a);
      const f = a.raw.fields.filter(([t]) => t !== "ER");
      const ty = f.find(([t]) => t === "TY")?.[1] || "JOUR";
      return `TY  - ${ty}\n` + f.filter(([t]) => t !== "TY").map(([t, v]) => risLine(t, v.replace(/\s*\n\s*/g, " "))).join("") + "ER  - \n";
    })
    .join("\n");
}
