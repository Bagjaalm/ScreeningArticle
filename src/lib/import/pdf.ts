"use client";
import { emptyRef, finalize, normalizeDoi, type ParsedRef } from "./types";

type TextItem = { str: string; transform: number[]; height: number };

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

/** Pull title / abstract / DOI out of a PDF file, then enrich from Crossref when a DOI is found. */
export async function parsePDF(file: File): Promise<ParsedRef> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const r = emptyRef();
  try {
    const meta = await doc.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as Record<string, string>;
    const pages: { text: string; items: TextItem[] }[] = [];
    for (let p = 1; p <= Math.min(doc.numPages, 3); p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = (tc.items as unknown as TextItem[]).filter((it) => typeof it.str === "string");
      let text = "";
      let lastY: number | null = null;
      for (const it of items) {
        const y = it.transform[5];
        if (lastY !== null && Math.abs(y - lastY) > 2) text += "\n";
        else if (text && !text.endsWith(" ")) text += " ";
        text += it.str;
        lastY = y;
      }
      pages.push({ text, items });
    }
    const all = pages.map((p) => p.text).join("\n");

    r.doi = normalizeDoi(all.match(/(?:doi[:\s]*|doi\.org\/)?(10\.\d{4,9}\/[^\s"<>]+)/i)?.[1] ?? "");

    // title: metadata if plausible, else the largest-font lines on page 1
    const metaTitle = (info.Title ?? "").trim();
    if (metaTitle && metaTitle.length > 15 && !/\.(docx?|pdf|tex)$|^untitled|^microsoft/i.test(metaTitle)) {
      r.title = metaTitle;
    } else if (pages[0]) {
      const sized = pages[0].items
        .filter((it) => it.str.trim().length > 0)
        .map((it) => ({ s: it.str, size: Math.round(Math.abs(it.transform[3]) || it.height), y: it.transform[5] }));
      const sizes = [...new Set(sized.map((x) => x.size))].sort((a, b) => b - a);
      for (const size of sizes) {
        const t = sized.filter((x) => x.size === size).map((x) => x.s).join(" ").replace(/\s+/g, " ").trim();
        if (t.length >= 15 && t.length <= 400 && /[a-z]/i.test(t)) { r.title = t; break; }
      }
    }
    if (info.Author) r.authors = info.Author.split(/;|,\s(?=\S+\s\S)| and /).map((a) => a.trim()).filter(Boolean);

    const abs = all.match(/\b(?:abstract|abstrak|summary)\b[:.\s]*\n?([\s\S]{80,4000}?)(?:\n\s*(?:keywords?|kata kunci|key words|introduction|background|pendahuluan|1\.?\s+introduction)\b)/i);
    if (abs) r.abstract = abs[1].replace(/-\n/g, "").replace(/\n/g, " ");
    const kw = all.match(/\b(?:keywords?|kata kunci|key words)\s*[:—-]\s*([^\n]{3,300})/i);
    if (kw) r.keywords = kw[1].split(/[;,·•]\s*/);
    r.year = Number(all.match(/\b(19[5-9]\d|20[0-4]\d)\b/)?.[1]) || null;
  } finally {
    await task.destroy();
  }
  if (r.doi) await enrichFromCrossref(r);
  if (!r.title) r.title = file.name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ");
  return finalize(r);
}

/** Fill missing fields from Crossref (free, no key, CORS enabled). */
export async function enrichFromCrossref(r: ParsedRef): Promise<ParsedRef> {
  try {
    const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(r.doi)}`);
    if (!res.ok) return r;
    const m = (await res.json()).message;
    const title = (m.title?.[0] ?? "") as string;
    if (title) r.title = title;
    const authors = (m.author ?? []).map((a: { family?: string; given?: string; name?: string }) =>
      a.family ? `${a.family} ${(a.given ?? "").split(/\s+/).map((g) => g[0]).join("")}`.trim() : a.name ?? "",
    );
    if (authors.length) r.authors = authors;
    r.journal = r.journal || (m["container-title"]?.[0] ?? "");
    const dp = m.issued?.["date-parts"]?.[0] ?? m.published?.["date-parts"]?.[0];
    if (dp?.[0]) {
      r.year = dp[0];
      r.pub_date = dp.map((x: number) => String(x).padStart(2, "0")).join("-");
    }
    r.volume = r.volume || (m.volume ?? "");
    r.issue = r.issue || (m.issue ?? "");
    r.pages = r.pages || (m.page ?? "");
    r.publisher = r.publisher || (m.publisher ?? "");
    r.publication_type = r.publication_type || (m.type ?? "");
    if (m.abstract && (!r.abstract || r.abstract.length < 100)) r.abstract = String(m.abstract).replace(/<[^>]+>/g, " ");
    if (m.subject?.length && !r.keywords.length) r.keywords = m.subject;
    r.url = r.url || (m.URL ?? "");
  } catch {
    // offline or blocked: keep what the PDF gave us
  }
  return r;
}
