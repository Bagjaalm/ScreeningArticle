import type { Decision, DecisionRow, FinalDecision, Stage } from "./types";

export type Consensus = Decision | "conflict" | "undecided";

export interface ArticleStatus {
  mine: DecisionRow | null;
  all: DecisionRow[];
  final: FinalDecision | null;
  status: Consensus;
}

export interface DecisionIndex {
  byArticle: Map<string, DecisionRow[]>;
  finals: Map<string, FinalDecision>;
}

export function indexDecisions(decisions: DecisionRow[], finals: FinalDecision[], stage: Stage): DecisionIndex {
  const byArticle = new Map<string, DecisionRow[]>();
  for (const d of decisions) {
    if (d.stage !== stage) continue;
    const arr = byArticle.get(d.article_id);
    if (arr) arr.push(d);
    else byArticle.set(d.article_id, [d]);
  }
  const f = new Map<string, FinalDecision>();
  for (const x of finals) if (x.stage === stage) f.set(x.article_id, x);
  return { byArticle, finals: f };
}

export function statusOf(idx: DecisionIndex, articleId: string, myId: string): ArticleStatus {
  const all = idx.byArticle.get(articleId) ?? [];
  const mine = all.find((d) => d.user_id === myId) ?? null;
  const final = idx.finals.get(articleId) ?? null;
  let status: Consensus = "undecided";
  if (final) status = final.decision;
  else if (all.length) {
    const kinds = new Set(all.map((d) => d.decision));
    status = kinds.size === 1 ? all[0].decision : "conflict";
  }
  return { mine, all, final, status };
}

/** Keyword match counts are case-insensitive whole-phrase matches. */
export function keywordRegex(words: string[]): RegExp | null {
  const clean = words.map((w) => w.trim()).filter(Boolean);
  if (!clean.length) return null;
  const esc = clean.sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`\\b(${esc.join("|")})`, "gi");
}
