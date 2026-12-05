// Values for the comparison table and charts.
import type { ExHighlight, ExValue } from "./model";

/** What a box says for one article: typed text first, then its highlights (notes when written). */
export function cellText(articleId: string, fieldId: string, highlights: ExHighlight[], values: ExValue[]) {
  const typed = values.find((v) => v.article_id === articleId && v.field_id === fieldId)?.manual.trim();
  const hs = highlights.filter((h) => h.article_id === articleId && h.field_id === fieldId).map((h) => h.note || h.text);
  return [typed, ...hs].filter(Boolean).join(" · ");
}

/** Group short labels ("Indonesia", "indonesia ") together; long text is cut. */
export function countBy(labels: (string | null)[]) {
  const m = new Map<string, { label: string; n: number }>();
  for (const raw of labels) {
    const label = (raw ?? "").trim().replace(/[.;,]+$/, "") || "Not recorded";
    const short = label.length > 40 ? label.slice(0, 38) + "…" : label;
    const key = short.toLowerCase();
    const cur = m.get(key);
    if (cur) cur.n++;
    else m.set(key, { label: short, n: 1 });
  }
  return [...m.values()];
}

