import { parseBibTeX } from "./bibtex";
import { parseCSV } from "./csv";
import { looksLikeDecisionCSV } from "./decisions";
import { parseCIW, parseENW, parseNBIB, parseRIS } from "./tagged";
import type { ImportFormat, ParsedRef } from "./types";
import { parseEndNoteXML, parsePubMedXML } from "./xml";

export * from "./types";

/** Guess the format from the file name and the first few KB of text. */
export function detectFormat(filename: string, head: string): ImportFormat | null {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  const h = head.replace(/^﻿/, "").trimStart().slice(0, 5000);
  if (ext === "pdf" || h.startsWith("%PDF")) return "pdf";
  if (h.startsWith("<")) {
    if (/<PubmedArticleSet|<PubmedArticle\b/.test(h)) return "pubmed_xml";
    if (/<xml>|<records>|<record>/.test(h)) return "endnote_xml";
  }
  if (/^FN (Clarivate|Thomson)/m.test(h) || (/^PT [JBSP]\s*$/m.test(h) && /^(AU|TI|SO) /m.test(h))) return "ciw";
  if (/^PMID- ?\d+/m.test(h)) return "nbib";
  if (/^TY  - /m.test(h)) return "ris";
  // Web of Science "Tab-delimited" export: a header row of field tags (PT, AU, TI, ...) separated by tabs
  const first = h.split("\n")[0];
  if (first.includes("\t") && /(^|\t)TI(\t|$)/.test(first) && /(^|\t)(PT|AU)(\t|$)/.test(first)) return "csv";
  if (/^%0 /m.test(h) || (/^%T /m.test(h) && /^%A /m.test(h))) return "endnote_tagged";
  if (/@\w+\s*[{(]/.test(h)) return "bibtex";
  const map: Record<string, ImportFormat> = {
    ris: "ris", nbib: "nbib", ciw: "ciw", bib: "bibtex", bibtex: "bibtex", csv: "csv",
    enw: "endnote_tagged", xml: "endnote_xml", txt: "nbib",
  };
  if (ext === "csv" || (h.split("\n")[0].includes(",") && /title/i.test(h.split("\n")[0]))) return "csv";
  return map[ext] ?? null;
}

export function parseText(format: ImportFormat, text: string): ParsedRef[] {
  switch (format) {
    case "ris": return parseRIS(text);
    case "nbib": return parseNBIB(text);
    case "ciw": return parseCIW(text);
    case "endnote_tagged": return parseENW(text);
    case "endnote_xml": return parseEndNoteXML(text);
    case "pubmed_xml": return parsePubMedXML(text);
    case "bibtex": return parseBibTeX(text);
    case "csv": return parseCSV(text);
    case "pdf": throw new Error("PDF files are parsed with parsePDF()");
  }
}

export interface ParsedFile {
  file: File;
  format: ImportFormat | null;
  refs: ParsedRef[];
  error?: string;
  /** a CSV that already holds screening decisions (e.g. a Saring export screened elsewhere) */
  hasDecisions?: boolean;
}

export async function parseFile(file: File): Promise<ParsedFile> {
  try {
    if (file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf") {
      const { parsePDF } = await import("./pdf");
      return { file, format: "pdf", refs: [await parsePDF(file)] };
    }
    const text = await file.text();
    const format = detectFormat(file.name, text.slice(0, 5000));
    if (!format) return { file, format, refs: [], error: "Unrecognised file format" };
    const refs = parseText(format, text);
    const hasDecisions = format === "csv" && looksLikeDecisionCSV(text);
    return { file, format, refs, hasDecisions, error: refs.length ? undefined : "No records found in this file" };
  } catch (e) {
    return { file, format: null, refs: [], error: e instanceof Error ? e.message : String(e) };
  }
}
