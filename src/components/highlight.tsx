"use client";
import { Fragment, useMemo } from "react";
import { keywordRegex } from "@/lib/status";

/** Highlights include keywords (green), exclude keywords (red) and the search term (yellow). */
export function Highlight({ text, include, exclude, search }: { text: string; include: string[]; exclude: string[]; search?: string }) {
  const parts = useMemo(() => {
    const inc = new Set(include.map((w) => w.toLowerCase().trim()).filter(Boolean));
    const exc = new Set(exclude.map((w) => w.toLowerCase().trim()).filter(Boolean));
    const words = [...inc, ...exc];
    if (search && search.trim().length > 1) words.push(search.trim().toLowerCase());
    const re = keywordRegex(words);
    if (!re || !text) return [{ t: text, k: "" }];
    const out: { t: string; k: string }[] = [];
    let last = 0;
    for (const m of text.matchAll(re)) {
      const i = m.index ?? 0;
      if (i > last) out.push({ t: text.slice(last, i), k: "" });
      const w = m[0].toLowerCase();
      out.push({ t: m[0], k: inc.has(w) ? "kw-inc" : exc.has(w) ? "kw-exc" : "kw-search" });
      last = i + m[0].length;
    }
    if (last < text.length) out.push({ t: text.slice(last), k: "" });
    return out;
  }, [text, include, exclude, search]);
  return (
    <>
      {parts.map((p, i) => (p.k ? <mark key={i} className={p.k}>{p.t}</mark> : <Fragment key={i}>{p.t}</Fragment>))}
    </>
  );
}

export function countKeywords(texts: string[], words: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const w of words) {
    const re = keywordRegex([w]);
    if (!re) continue;
    let n = 0;
    for (const t of texts) {
      re.lastIndex = 0;
      if (re.test(t)) n++;
    }
    counts.set(w, n);
  }
  return counts;
}
