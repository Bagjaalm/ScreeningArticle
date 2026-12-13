import { emptyRef, finalize, hasContent, type ParsedRef } from "./types";

type Fields = Map<string, string[]>;

function push(f: Fields, tag: string, val: string) {
  const arr = f.get(tag);
  if (arr) arr.push(val);
  else f.set(tag, [val]);
}

const first = (f: Fields, ...tags: string[]) => {
  for (const t of tags) {
    const v = f.get(t);
    if (v && v.length && v[0].trim()) return v[0];
  }
  return "";
};
const all = (f: Fields, ...tags: string[]) => tags.flatMap((t) => f.get(t) ?? []);

const pairs = (f: Fields): [string, string][] => [...f].flatMap(([tag, vals]) => vals.map((v) => [tag, v] as [string, string]));

function lines(text: string) {
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split("\n");
}

// ---------------------------------------------------------------- RIS
export function parseRIS(text: string): ParsedRef[] {
  const out: ParsedRef[] = [];
  let f: Fields | null = null;
  let last = "";
  for (const line of lines(text)) {
    const m = line.match(/^([A-Z][A-Z0-9])  ?-(?: (.*))?$/);
    if (m) {
      const tag = m[1];
      const val = (m[2] ?? "").trim();
      if (tag === "TY") {
        f = new Map();
        push(f, "TY", val);
      } else if (tag === "ER") {
        if (f) out.push(risToRef(f));
        f = null;
      } else if (f) {
        push(f, tag, val);
      }
      last = tag;
    } else if (f && line.trim() && last) {
      const arr = f.get(last);
      if (arr) arr[arr.length - 1] += " " + line.trim();
    }
  }
  if (f) out.push(risToRef(f));
  return out.filter(hasContent);
}

function risToRef(f: Fields): ParsedRef {
  const r = emptyRef();
  r.title = first(f, "TI", "T1", "CT", "BT");
  r.abstract = all(f, "AB", "N2").join(" ");
  r.authors = all(f, "AU", "A1", "A2").filter(Boolean);
  if (!r.authors.length) r.authors = all(f, "A3", "A4");
  r.journal = first(f, "T2", "JO", "JF", "JA", "J2", "T3");
  if (r.journal === r.title) r.journal = first(f, "JO", "JF", "JA", "J2");
  r.pub_date = first(f, "DA", "PY", "Y1");
  r.year = null;
  const py = first(f, "PY", "Y1", "DA");
  const ym = py.match(/\d{4}/);
  if (ym) r.year = Number(ym[0]);
  r.volume = first(f, "VL");
  r.issue = first(f, "IS");
  const sp = first(f, "SP");
  const ep = first(f, "EP");
  r.pages = sp && ep ? `${sp}-${ep}` : sp;
  r.doi = first(f, "DO", "DI") || all(f, "UR", "L3", "M3", "N1").find((u) => /10\.\d{4,}\//.test(u)) || "";
  r.url = first(f, "UR", "L2", "LK");
  const an = first(f, "AN");
  if (/^\d{5,9}$/.test(an.trim())) r.pmid = an;
  const pm = all(f, "UR", "N1", "M1").join(" ").match(/pubmed[^\d]*(\d{5,9})/i);
  if (!r.pmid && pm) r.pmid = pm[1];
  r.keywords = all(f, "KW").flatMap((k) => k.split(/;\s*/));
  r.publication_type = first(f, "TY");
  r.language = first(f, "LA");
  r.publisher = first(f, "PB");
  r.raw = { format: "ris", fields: pairs(f) };
  return finalize(r);
}

// ---------------------------------------------------------------- MEDLINE / NBIB
export function parseNBIB(text: string): ParsedRef[] {
  const out: ParsedRef[] = [];
  let f: Fields | null = null;
  let last = "";
  const flush = () => {
    if (f && f.size) out.push(nbibToRef(f));
    f = null;
  };
  for (const line of lines(text)) {
    const m = line.match(/^([A-Z]{2,4})\s*- (.*)$/);
    if (m) {
      const tag = m[1];
      if (tag === "PMID") flush();
      if (!f) f = new Map();
      push(f, tag, m[2].trim());
      last = tag;
    } else if (/^\s{2,}\S/.test(line) && f && last) {
      const arr = f.get(last)!;
      arr[arr.length - 1] += " " + line.trim();
    } else if (!line.trim()) {
      // blank lines separate records in MEDLINE format
      if (f && f.has("TI")) flush();
    }
  }
  flush();
  return out.filter(hasContent);
}

function nbibToRef(f: Fields): ParsedRef {
  const r = emptyRef();
  r.pmid = first(f, "PMID");
  r.title = first(f, "TI", "BTI");
  r.abstract = all(f, "AB").join(" ");
  r.authors = all(f, "AU");
  if (!r.authors.length) r.authors = all(f, "FAU");
  r.journal = first(f, "JT", "TA");
  r.pub_date = first(f, "DP", "DEP");
  r.volume = first(f, "VI");
  r.issue = first(f, "IP");
  r.pages = first(f, "PG");
  const ids = [...all(f, "LID"), ...all(f, "AID")];
  r.doi = ids.find((x) => /\[doi\]/.test(x))?.replace(/\s*\[doi\]/, "") ?? "";
  r.keywords = [...all(f, "OT"), ...all(f, "MH").map((m) => m.replace(/\*/g, "").split("/")[0])];
  r.publication_type = first(f, "PT");
  r.language = first(f, "LA");
  r.publisher = first(f, "PB");
  if (r.pmid) r.url = `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`;
  return finalize(r);
}

// ---------------------------------------------------------------- Web of Science plain text (.ciw / .txt)
export function parseCIW(text: string): ParsedRef[] {
  const out: ParsedRef[] = [];
  let f: Fields | null = null;
  let last = "";
  for (const line of lines(text)) {
    const m = line.match(/^([A-Z][A-Z0-9]) (.*)$/);
    if (m && !line.startsWith("   ")) {
      const tag = m[1];
      if (tag === "FN" || tag === "VR") continue;
      if (tag === "PT") f = new Map();
      if (!f) f = new Map();
      push(f, tag, m[2].trim());
      last = tag;
    } else if (/^ER\s*$/.test(line)) {
      if (f) out.push(ciwToRef(f));
      f = null;
    } else if (/^EF\s*$/.test(line)) {
      break;
    } else if (/^\s{3}\S/.test(line) && f && last) {
      // continuation: authors, keywords and references are new entries; others are wrapped text
      if (["AU", "AF", "CR", "C1", "EM", "BE", "CA"].includes(last)) push(f, last, line.trim());
      else {
        const arr = f.get(last)!;
        arr[arr.length - 1] += " " + line.trim();
      }
    }
  }
  if (f && f.size) out.push(ciwToRef(f));
  return out.filter(hasContent);
}

function ciwToRef(f: Fields): ParsedRef {
  const r = emptyRef();
  r.title = first(f, "TI");
  r.abstract = all(f, "AB").join(" ");
  r.authors = all(f, "AU");
  if (!r.authors.length) r.authors = all(f, "AF");
  r.journal = first(f, "SO", "J9", "JI");
  const py = first(f, "PY");
  r.pub_date = [first(f, "PD"), py].filter(Boolean).join(" ");
  r.year = py ? Number(py) || null : null;
  r.volume = first(f, "VL");
  r.issue = first(f, "IS");
  const bp = first(f, "BP");
  const ep = first(f, "EP");
  r.pages = bp && ep ? `${bp}-${ep}` : bp || first(f, "AR");
  r.doi = first(f, "DI");
  r.pmid = first(f, "PM");
  r.keywords = [...all(f, "DE"), ...all(f, "ID")].flatMap((k) => k.split(/;\s*/));
  r.publication_type = first(f, "DT", "PT");
  r.language = first(f, "LA");
  r.publisher = first(f, "PU");
  const ut = first(f, "UT");
  if (r.doi) r.url = `https://doi.org/${r.doi}`;
  else if (ut) r.url = `https://www.webofscience.com/wos/woscc/full-record/${ut}`;
  r.raw = { format: "ciw", fields: pairs(f) };
  return finalize(r);
}

// ---------------------------------------------------------------- EndNote tagged (.enw, Refer style)
export function parseENW(text: string): ParsedRef[] {
  const out: ParsedRef[] = [];
  let f: Fields | null = null;
  let last = "";
  const flush = () => {
    if (f && f.size) out.push(enwToRef(f));
    f = null;
  };
  for (const line of lines(text)) {
    const m = line.match(/^%(\S) ?(.*)$/);
    if (m) {
      if (m[1] === "0") flush();
      if (!f) f = new Map();
      push(f, m[1], m[2].trim());
      last = m[1];
    } else if (!line.trim()) {
      flush();
    } else if (f && last) {
      const arr = f.get(last)!;
      arr[arr.length - 1] += " " + line.trim();
    }
  }
  flush();
  return out.filter(hasContent);
}

function enwToRef(f: Fields): ParsedRef {
  const r = emptyRef();
  r.title = first(f, "T");
  r.abstract = all(f, "X").join(" ");
  r.authors = all(f, "A");
  r.journal = first(f, "J", "B");
  r.pub_date = first(f, "8", "D");
  r.year = Number(first(f, "D")) || null;
  r.volume = first(f, "V");
  r.issue = first(f, "N");
  r.pages = first(f, "P");
  r.doi = first(f, "R") || all(f, "U").find((u) => /10\.\d{4,}\//.test(u)) || "";
  r.url = first(f, "U");
  r.keywords = all(f, "K").flatMap((k) => k.split(/[;\n]\s*/));
  r.publication_type = first(f, "0");
  r.language = first(f, "G");
  r.publisher = first(f, "I");
  const m = first(f, "M");
  if (/^\d{5,9}$/.test(m)) r.pmid = m;
  return finalize(r);
}
