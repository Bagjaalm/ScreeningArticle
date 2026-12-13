/**
 * The record exactly as it was in the imported file, field by field and in order.
 * Kept so an export can hand the original fields (cited references, affiliations,
 * Scopus/WoS ids, ...) back to tools like VOSviewer.
 * Tagged formats store [tag, value] pairs; CSV stores [column header, value] pairs.
 */
export interface RawRecord {
  format: "ris" | "ciw" | "csv";
  fields: [string, string][];
}

export interface ParsedRef {
  title: string;
  abstract: string;
  authors: string[];
  journal: string;
  year: number | null;
  pub_date: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  pmid: string;
  url: string;
  keywords: string[];
  publication_type: string;
  language: string;
  publisher: string;
  raw?: RawRecord | null;
}

export type ImportFormat =
  | "ris"
  | "endnote_xml"
  | "endnote_tagged"
  | "csv"
  | "bibtex"
  | "pubmed_xml"
  | "nbib"
  | "ciw"
  | "pdf";

export const FORMAT_LABELS: Record<ImportFormat, string> = {
  ris: "RIS / RefMan",
  endnote_xml: "EndNote XML",
  endnote_tagged: "EndNote export (.enw)",
  csv: "CSV",
  bibtex: "BibTeX",
  pubmed_xml: "PubMed XML",
  nbib: "PubMed / MEDLINE (.nbib)",
  ciw: "Web of Science (.ciw)",
  pdf: "PDF",
};

export function emptyRef(): ParsedRef {
  return {
    title: "",
    abstract: "",
    authors: [],
    journal: "",
    year: null,
    pub_date: "",
    volume: "",
    issue: "",
    pages: "",
    doi: "",
    pmid: "",
    url: "",
    keywords: [],
    publication_type: "",
    language: "",
    publisher: "",
  };
}

export function cleanText(s: unknown): string {
  if (s == null) return "";
  return String(s).replace(/\s+/g, " ").trim();
}

export function normalizeDoi(s: string): string {
  if (!s) return "";
  const m = s.match(/10\.\d{4,9}\/[^\s"<>]+/i);
  if (!m) return "";
  return m[0].replace(/[.,;)\]]+$/, "").toLowerCase();
}

export function parseYear(s: string): number | null {
  const m = (s || "").match(/\b(1[5-9]\d\d|20\d\d|21\d\d)\b/);
  return m ? Number(m[1]) : null;
}

export function finalize(r: ParsedRef): ParsedRef {
  r.title = cleanText(r.title).replace(/^\[(.*)\]\.?$/, "$1");
  r.abstract = cleanText(r.abstract);
  r.authors = r.authors.map(cleanText).filter(Boolean);
  r.journal = cleanText(r.journal);
  r.doi = normalizeDoi(r.doi);
  r.pmid = cleanText(r.pmid).replace(/\D/g, "");
  r.keywords = Array.from(new Set(r.keywords.map(cleanText).filter(Boolean)));
  if (r.year == null) r.year = parseYear(r.pub_date);
  if (!r.pub_date && r.year) r.pub_date = String(r.year);
  r.pub_date = cleanText(r.pub_date);
  for (const k of ["volume", "issue", "pages", "url", "publication_type", "language", "publisher"] as const) {
    r[k] = cleanText(r[k]);
  }
  return r;
}

export function hasContent(r: ParsedRef): boolean {
  return Boolean(r.title || r.abstract || r.doi || r.pmid);
}
