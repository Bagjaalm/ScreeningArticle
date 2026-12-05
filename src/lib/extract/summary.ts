// Citations in the written summary and Vancouver-style numbering.
// A citation is stored in the summary text as [[h:<highlight id>]] (a passage) or [[a:<article id>]] (a whole article).
import type { ExArticle, ExHighlight } from "./model";

export const CITE_RE = /\[\[(h|a):([0-9a-zA-Z-]+)\]\]/g;

export type Piece = { kind: "text"; text: string } | { kind: "cite"; ref: "h" | "a"; id: string };

export function parseSummary(text: string): Piece[] {
  const out: Piece[] = [];
  let last = 0;
  for (const m of text.matchAll(CITE_RE)) {
    if (m.index! > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    out.push({ kind: "cite", ref: m[1] as "h" | "a", id: m[2] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

/**
 * Number the articles Vancouver-style: in the order they are first cited in the summary,
 * then the articles not cited yet, in the order they were added.
 */
export function numberArticles(summary: string, highlights: Pick<ExHighlight, "id" | "article_id">[], articles: Pick<ExArticle, "id">[]) {
  const artOf = new Map(highlights.map((h) => [h.id, h.article_id]));
  const known = new Set(articles.map((a) => a.id));
  const order: string[] = [];
  for (const p of parseSummary(summary)) {
    if (p.kind !== "cite") continue;
    const a = p.ref === "a" ? p.id : artOf.get(p.id);
    if (a && known.has(a) && !order.includes(a)) order.push(a);
  }
  const cited = order.length;
  for (const a of articles) if (!order.includes(a.id)) order.push(a.id);
  return { num: new Map(order.map((id, i) => [id, i + 1])), order, cited };
}

/** One reference in Vancouver style: up to six authors, then "et al." */
export function vancouver(a: Pick<ExArticle, "authors" | "title" | "journal" | "year" | "doi">) {
  const names = a.authors.map((n) => n.replace(/\./g, "").trim()).filter(Boolean);
  const who = names.length > 6 ? `${names.slice(0, 6).join(", ")}, et al` : names.join(", ");
  const title = a.title.trim().replace(/[.\s]+$/, "");
  const parts = [who, title, a.journal.trim(), a.year ? String(a.year) : ""].filter(Boolean);
  return parts.join(". ") + "." + (a.doi ? ` doi:${a.doi}` : "");
}
