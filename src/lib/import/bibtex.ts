import { emptyRef, finalize, hasContent, type ParsedRef } from "./types";

const ACCENTS: Record<string, Record<string, string>> = {
  "'": { a: "á", e: "é", i: "í", o: "ó", u: "ú", y: "ý", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú", c: "ć", n: "ń", s: "ś", z: "ź" },
  "`": { a: "à", e: "è", i: "ì", o: "ò", u: "ù", A: "À", E: "È", I: "Ì", O: "Ò", U: "Ù" },
  '"': { a: "ä", e: "ë", i: "ï", o: "ö", u: "ü", A: "Ä", E: "Ë", I: "Ï", O: "Ö", U: "Ü", y: "ÿ" },
  "^": { a: "â", e: "ê", i: "î", o: "ô", u: "û", A: "Â", E: "Ê", I: "Î", O: "Ô", U: "Û" },
  "~": { a: "ã", n: "ñ", o: "õ", A: "Ã", N: "Ñ", O: "Õ" },
  c: { c: "ç", C: "Ç", s: "ş", S: "Ş" },
  v: { c: "č", s: "š", z: "ž", r: "ř", e: "ě", C: "Č", S: "Š", Z: "Ž", R: "Ř" },
};

export function delatex(s: string): string {
  let t = s;
  t = t.replace(/\\([`'"^~])\s*\{?\\?([a-zA-Z])\}?/g, (m, acc: string, ch: string) => ACCENTS[acc]?.[ch] ?? ch);
  t = t.replace(/\\([cv])\{([a-zA-Z])\}/g, (m, acc: string, ch: string) => ACCENTS[acc]?.[ch] ?? ch);
  t = t
    .replace(/\\ss\b/g, "ß")
    .replace(/\\o\b/g, "ø")
    .replace(/\\O\b/g, "Ø")
    .replace(/\\aa\b/g, "å")
    .replace(/\\AA\b/g, "Å")
    .replace(/\\ae\b/g, "æ")
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/\\_/g, "_")
    .replace(/\\\$/g, "$")
    .replace(/--/g, "–")
    .replace(/\\textendash\b/g, "–")
    .replace(/\\(?:textit|textbf|emph|textrm|mathrm|textsc|text)\{([^{}]*)\}/g, "$1")
    .replace(/~/g, " ")
    .replace(/[{}]/g, "");
  return t;
}

/** Tolerant BibTeX parser (handles nested braces, quotes, @string macros, concatenation with #). */
export function parseBibTeX(src: string): ParsedRef[] {
  const s = src.replace(/^﻿/, "");
  const macros: Record<string, string> = {
    jan: "January", feb: "February", mar: "March", apr: "April", may: "May", jun: "June",
    jul: "July", aug: "August", sep: "September", oct: "October", nov: "November", dec: "December",
  };
  const out: ParsedRef[] = [];
  let i = 0;
  const n = s.length;

  const skipWs = () => {
    while (i < n && /\s/.test(s[i])) i++;
  };
  const readBraced = (): string => {
    // assumes s[i] === '{'
    let depth = 0;
    const start = i + 1;
    for (; i < n; i++) {
      if (s[i] === "\\") { i++; continue; }
      if (s[i] === "{") depth++;
      else if (s[i] === "}") {
        depth--;
        if (depth === 0) { i++; return s.slice(start, i - 1); }
      }
    }
    return s.slice(start);
  };
  const readQuoted = (): string => {
    let depth = 0;
    const start = ++i;
    for (; i < n; i++) {
      if (s[i] === "\\") { i++; continue; }
      if (s[i] === "{") depth++;
      else if (s[i] === "}") depth--;
      else if (s[i] === '"' && depth === 0) { i++; return s.slice(start, i - 1); }
    }
    return s.slice(start);
  };
  const readValue = (): string => {
    let val = "";
    for (;;) {
      skipWs();
      if (s[i] === "{") val += readBraced();
      else if (s[i] === '"') val += readQuoted();
      else {
        const m = /^[^,}#\s)]+/.exec(s.slice(i, i + 200));
        const tok = m ? m[0] : "";
        i += tok.length;
        val += /^\d+$/.test(tok) ? tok : macros[tok.toLowerCase()] ?? tok;
      }
      skipWs();
      if (s[i] === "#") { i++; continue; }
      return val;
    }
  };

  while (i < n) {
    const at = s.indexOf("@", i);
    if (at < 0) break;
    i = at + 1;
    const tm = /^([a-zA-Z]+)\s*([{(])/.exec(s.slice(i, i + 40));
    if (!tm) continue;
    const type = tm[1].toLowerCase();
    i += tm[0].length;
    const close = tm[2] === "{" ? "}" : ")";
    if (type === "comment" || type === "preamble") {
      i--; // back to the brace
      if (s[i] === "{") readBraced();
      continue;
    }
    const fields: Record<string, string> = {};
    if (type !== "string") {
      // citation key
      const km = /^[^,\s]*\s*,/.exec(s.slice(i, i + 500));
      if (km) i += km[0].length;
    }
    for (;;) {
      skipWs();
      if (i >= n) break;
      if (s[i] === close) { i++; break; }
      if (s[i] === ",") { i++; continue; }
      const nm = /^([^=\s,{}]+)\s*=/.exec(s.slice(i, i + 200));
      if (!nm) {
        // malformed: skip to next line
        const nl = s.indexOf("\n", i);
        i = nl < 0 ? n : nl + 1;
        if (s[i] === "@") break;
        continue;
      }
      i += nm[0].length;
      fields[nm[1].toLowerCase()] = readValue();
    }
    if (type === "string") {
      for (const [k, v] of Object.entries(fields)) macros[k.toLowerCase()] = v;
      continue;
    }
    out.push(bibToRef(type, fields));
  }
  return out.filter(hasContent);
}

function bibToRef(type: string, f: Record<string, string>): ParsedRef {
  const r = emptyRef();
  const g = (k: string) => delatex(f[k] ?? "");
  r.title = g("title");
  r.abstract = g("abstract");
  r.authors = (f.author ?? "")
    .split(/\s+and\s+/i)
    .map((a) => delatex(a).trim())
    .filter(Boolean);
  r.journal = g("journal") || g("journaltitle") || g("booktitle");
  r.year = Number((f.year ?? f.date ?? "").match(/\d{4}/)?.[0]) || null;
  r.pub_date = [g("year") || g("date"), g("month")].filter(Boolean).join(" ");
  r.volume = g("volume");
  r.issue = g("number") || g("issue");
  r.pages = g("pages");
  r.doi = g("doi");
  r.url = g("url");
  r.pmid = g("pmid");
  r.keywords = g("keywords").split(/[;,]\s*/);
  r.publication_type = type;
  r.language = g("language");
  r.publisher = g("publisher");
  return finalize(r);
}
