import Papa from "papaparse";
import { emptyRef, finalize, hasContent, type ParsedRef } from "./types";

const ALIASES: Record<keyof Omit<ParsedRef, "year" | "raw">, string[]> & { year: string[] } = {
  title: ["title", "article title", "document title", "ti", "primary title", "titles"],
  abstract: ["abstract", "ab", "abstract note", "summary"],
  authors: ["authors", "author", "author full names", "au", "author(s)", "creators"],
  journal: ["journal", "source title", "publication title", "source", "journal/book", "so", "secondary title", "journal title"],
  year: ["year", "publication year", "py", "pub year"],
  pub_date: ["date", "publication date", "create date", "pub date", "pd", "date published"],
  volume: ["volume", "vl"],
  issue: ["issue", "number", "is"],
  pages: ["pages", "page", "page start", "start page", "pagination"],
  doi: ["doi", "di", "digital object identifier"],
  pmid: ["pmid", "pubmed id", "pubmed_id", "pm"],
  url: ["url", "link", "links"],
  keywords: ["keywords", "author keywords", "index keywords", "keywords plus", "manual tags", "mesh terms", "de", "kw"],
  publication_type: ["type", "document type", "item type", "publication type", "dt", "pt"],
  language: ["language", "language of original document", "la"],
  publisher: ["publisher", "pu"],
};

export function parseCSV(text: string): ParsedRef[] {
  const body = text.replace(/^﻿/, "");
  // Web of Science tab-delimited files are not quoted, so a stray " must not start a quoted field
  const tabbed = body.split(/\r?\n/, 1)[0].includes("\t");
  const res = Papa.parse<Record<string, string>>(body, {
    header: true,
    ...(tabbed ? { delimiter: "\t", quoteChar: "\u0000" } : {}),
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  const headers = res.meta.fields ?? [];
  const lower = headers.map((h) => h.toLowerCase().replace(/[_]+/g, " ").trim());
  const col: Partial<Record<keyof ParsedRef, string>> = {};
  for (const [field, names] of Object.entries(ALIASES) as [keyof ParsedRef, string[]][]) {
    for (const name of names) {
      const idx = lower.indexOf(name);
      if (idx >= 0) { col[field] = headers[idx]; break; }
    }
  }
  const splitList = (v: string, authors = false) => {
    if (!v) return [];
    if (v.includes(";")) return v.split(/;\s*/);
    if (v.includes("\n")) return v.split(/\n/);
    if (authors && /\band\b/.test(v)) return v.split(/\s+and\s+|,\s*(?=[A-Z][a-z]+\s)/);
    if (authors) {
      // "Smith J, Doe A" style: split on commas when parts look like "Surname Initials"
      const parts = v.split(/,\s*/);
      if (parts.length > 1 && parts.every((p) => /^[\p{L}'\- ]+ [A-Z]{1,3}$/u.test(p.trim()))) return parts;
      return [v];
    }
    return v.split(/,\s*/);
  };
  return res.data
    .map((row) => {
      const r = emptyRef();
      const g = (k: keyof ParsedRef) => (col[k] ? (row[col[k]!] ?? "") : "");
      r.title = g("title");
      r.abstract = g("abstract");
      r.authors = splitList(g("authors"), true);
      r.journal = g("journal");
      r.year = Number(String(g("year")).match(/\d{4}/)?.[0]) || null;
      r.pub_date = g("pub_date");
      r.volume = g("volume");
      r.issue = g("issue");
      r.pages = g("pages");
      r.doi = g("doi");
      r.pmid = g("pmid");
      r.url = g("url");
      r.keywords = splitList(g("keywords"));
      r.publication_type = g("publication_type");
      r.language = g("language");
      r.publisher = g("publisher");
      r.raw = { format: "csv", fields: headers.filter((h) => (row[h] ?? "").trim()).map((h) => [h, row[h]] as [string, string]) };
      return finalize(r);
    })
    .filter(hasContent);
}
