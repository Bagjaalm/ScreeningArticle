import Papa from "papaparse";
import type { Article } from "./types";

export function download(filename: string, content: string | Blob, type = "text/plain;charset=utf-8") {
  const blob = typeof content === "string" ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCSV(rows: Record<string, unknown>[]): string {
  return "﻿" + Papa.unparse(rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? v.join("; ") : v ?? ""]))));
}

export function articleRow(a: Article, extra: Record<string, unknown> = {}) {
  return {
    id: a.seq, title: a.title, authors: a.authors, year: a.year ?? "", journal: a.journal, volume: a.volume, issue: a.issue,
    pages: a.pages, doi: a.doi, pmid: a.pmid, url: a.url, keywords: a.keywords, abstract: a.abstract, ...extra,
  };
}

export function toRIS(list: Article[]): string {
  const L = (t: string, v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? "" : `${t}  - ${v}\n`);
  return list
    .map((a) => {
      let s = "TY  - JOUR\n";
      s += L("TI", a.title);
      for (const au of a.authors) s += L("AU", au);
      s += L("PY", a.year) + L("DA", a.pub_date) + L("T2", a.journal) + L("VL", a.volume) + L("IS", a.issue);
      const [sp, ep] = a.pages.split(/[-–]/);
      s += L("SP", sp) + L("EP", ep) + L("DO", a.doi) + L("UR", a.url) + L("AN", a.pmid) + L("AB", a.abstract) + L("LA", a.language);
      for (const k of a.keywords) s += L("KW", k);
      return s + "ER  - \n";
    })
    .join("\n");
}

export function toBibTeX(list: Article[]): string {
  const esc = (s: string) => s.replace(/[{}]/g, "").replace(/([&%$#_])/g, "\\$1");
  const used = new Set<string>();
  return list
    .map((a) => {
      const sur = (a.authors[0] ?? "anon").split(/[,\s]/)[0].toLowerCase().replace(/[^a-z]/g, "") || "anon";
      let key = `${sur}${a.year ?? ""}`;
      for (let i = 0; used.has(key); i++) key = `${sur}${a.year ?? ""}${String.fromCharCode(97 + i)}`;
      used.add(key);
      const f: [string, string | number | null][] = [
        ["title", a.title], ["author", a.authors.join(" and ")], ["journal", a.journal], ["year", a.year], ["volume", a.volume],
        ["number", a.issue], ["pages", a.pages.replace(/[-–]/, "--")], ["doi", a.doi], ["pmid", a.pmid], ["url", a.url],
        ["abstract", a.abstract], ["keywords", a.keywords.join(", ")],
      ];
      const body = f.filter(([, v]) => v !== null && v !== "").map(([k, v]) => `  ${k} = {${esc(String(v))}}`).join(",\n");
      return `@article{${key},\n${body}\n}`;
    })
    .join("\n\n");
}
