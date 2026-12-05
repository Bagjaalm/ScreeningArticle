// Turn the text pieces of a PDF page into readable paragraphs: columns in reading
// order, headings apart, hyphenated line breaks joined. Every piece keeps its box
// on the page, so a highlight made in the clean text shows up on the PDF and back.
import type { Rect } from "./model";

/** One text piece from pdf.js, in page units with the origin at the top-left. */
export interface RawItem {
  str: string;
  x: number;
  y: number; // top
  w: number;
  h: number; // font size
}

export interface Token {
  text: string;
  /** null for the spaces added between pieces */
  rect: Rect | null;
  /** position of the piece in reading order across the document (null for added spaces) */
  i: number | null;
}

export interface Block {
  kind: "heading" | "para";
  page: number;
  tokens: Token[];
}

interface Line {
  items: RawItem[];
  y: number;
  h: number;
  x0: number;
  x1: number;
}

function median(xs: number[]) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Where the gutter between two columns is, or null for a one-column page. */
export function findGutter(items: RawItem[], width: number): number | null {
  const body = items.filter((it) => it.w < width * 0.6);
  if (body.length < 12) return null;
  const bins = new Array(100).fill(0);
  for (const it of body) {
    const a = Math.max(0, Math.floor((it.x / width) * 100));
    const b = Math.min(99, Math.floor(((it.x + it.w) / width) * 100));
    for (let k = a; k <= b; k++) bins[k]++;
  }
  let best = -1;
  for (let k = 38; k <= 62; k++) if (best < 0 || bins[k] < bins[best]) best = k;
  const split = ((best + 0.5) / 100) * width;
  const left = body.filter((it) => it.x + it.w <= split).length;
  const right = body.filter((it) => it.x >= split).length;
  if (bins[best] > body.length * 0.08 || left < body.length * 0.2 || right < body.length * 0.2) return null;
  return split;
}

function toLines(items: RawItem[]): Line[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: Line[] = [];
  for (const it of sorted) {
    const line = lines.find((l) => Math.abs(l.y - it.y) < Math.max(l.h, it.h) * 0.5);
    if (line) {
      line.items.push(it);
      line.x0 = Math.min(line.x0, it.x);
      line.x1 = Math.max(line.x1, it.x + it.w);
      line.h = Math.max(line.h, it.h);
    } else {
      lines.push({ items: [it], y: it.y, h: it.h, x0: it.x, x1: it.x + it.w });
    }
  }
  for (const l of lines) l.items.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => a.y - b.y);
}

/** Lines of one page in reading order, each tagged with its column. */
export function readingOrder(items: RawItem[], width: number): { line: Line; col: "L" | "R" | "F" }[] {
  const text = items.filter((it) => it.str.trim());
  const gutter = findGutter(text, width);
  if (gutter === null) return toLines(text).map((line) => ({ line, col: "F" as const }));
  const L = text.filter((it) => it.x + it.w <= gutter);
  const R = text.filter((it) => it.x >= gutter);
  const F = text.filter((it) => it.x < gutter && it.x + it.w > gutter);
  const fl = toLines(F);
  const ll = toLines(L);
  const rl = toLines(R);
  const out: { line: Line; col: "L" | "R" | "F" }[] = [];
  let top = -Infinity;
  for (const f of [...fl, null]) {
    const bottom = f ? f.y : Infinity;
    const inBand = (l: Line) => l.y >= top && l.y < bottom;
    for (const l of ll.filter(inBand)) out.push({ line: l, col: "L" });
    for (const l of rl.filter(inBand)) out.push({ line: l, col: "R" });
    if (f) out.push({ line: f, col: "F" });
    top = bottom;
  }
  return out;
}

export function buildBlocks(pages: { items: RawItem[]; width: number; height: number }[], counter = { i: 0 }): Block[] {
  const blocks: Block[] = [];
  const allSizes = pages.flatMap((p) => p.items.filter((it) => it.str.trim()).map((it) => Math.round(it.h * 2) / 2));
  const body = median(allSizes) || 10;
  pages.forEach((pg, pi) => {
    const page = pi + 1;
    const lines = readingOrder(pg.items, pg.width);
    const typical: Record<string, number> = {};
    for (const c of ["L", "R", "F"]) typical[c] = median(lines.filter((l) => l.col === c).map((l) => l.line.x1 - l.line.x0));
    let cur: Block | null = null;
    let prev: { line: Line; col: string } | null = null;
    for (const { line, col } of lines) {
      const isHeading = line.h > body * 1.18 && line.items.map((it) => it.str).join("").length < 160;
      const gap = prev ? line.y - (prev.line.y + prev.line.h) : 0;
      const prevText = prev ? prev.line.items.map((it) => it.str).join("").trimEnd() : "";
      const prevShort = prev ? prev.line.x1 - prev.line.x0 < typical[prev.col] * 0.8 && /[.:?!]$/.test(prevText) : false;
      const newBlock = !cur || !prev || prev.col !== col || gap > Math.max(line.h, prev.line.h) * 0.9 || gap < -line.h ||
        isHeading !== (cur.kind === "heading") || prevShort;
      if (newBlock) {
        cur = { kind: isHeading ? "heading" : "para", page, tokens: [] };
        blocks.push(cur);
      } else if (cur!.tokens.length) {
        // join with the previous line: drop the hyphen of a word broken across lines
        const last = [...cur!.tokens].reverse().find((t) => t.rect);
        const firstText = line.items[0].str.trimStart();
        if (last && /[A-Za-z]-$/.test(last.text.trimEnd()) && /^[a-z]/.test(firstText)) last.text = last.text.trimEnd().slice(0, -1);
        else cur!.tokens.push({ text: " ", rect: null, i: null });
      }
      line.items.forEach((it, k) => {
        if (k > 0) {
          const before = line.items[k - 1];
          const space = it.x - (before.x + before.w) > it.h * 0.12 && !/\s$/.test(before.str) && !/^\s/.test(it.str);
          if (space) cur!.tokens.push({ text: " ", rect: null, i: null });
        }
        cur!.tokens.push({ text: it.str, i: counter.i++, rect: { p: page, x: it.x / pg.width, y: it.y / pg.height, w: it.w / pg.width, h: (it.h * 1.15) / pg.height } });
      });
      prev = { line, col };
    }
  });
  return blocks;
}

/** Is the centre of this piece inside any of the boxes? */
export function covered(r: Rect, boxes: Rect[]) {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  return boxes.some((b) => b.p === r.p && cx >= b.x - 0.002 && cx <= b.x + b.w + 0.002 && cy >= b.y - 0.004 && cy <= b.y + b.h + 0.004);
}
