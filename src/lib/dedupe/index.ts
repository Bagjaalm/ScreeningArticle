export interface DedupeRecord {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  journal: string;
  doi: string;
  pmid: string;
  abstract?: string;
}

export interface DuplicatePair {
  a: string;
  b: string;
  score: number; // 0..1
}

export function normTitle(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Levenshtein-based similarity in [0,1]. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  if (a.length > b.length) [a, b] = [b, a];
  let prev = new Array(a.length + 1);
  let cur = new Array(a.length + 1);
  for (let i = 0; i <= a.length; i++) prev[i] = i;
  for (let j = 1; j <= b.length; j++) {
    cur[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[i] = Math.min(prev[i] + 1, cur[i - 1] + 1, prev[i - 1] + cost);
    }
    [prev, cur] = [cur, prev];
  }
  return 1 - prev[a.length] / Math.max(a.length, b.length);
}

const surname = (a: string) =>
  normTitle(a.includes(",") ? a.split(",")[0] : a.split(/\s+/)[0] ?? "").split(" ")[0] ?? "";

function authorSim(a: string[], b: string[]): number | null {
  if (!a.length || !b.length) return null;
  const sa = new Set(a.slice(0, 10).map(surname));
  const sb = new Set(b.slice(0, 10).map(surname));
  let inter = 0;
  for (const x of sa) if (sb.has(x)) inter++;
  return inter / Math.min(sa.size, sb.size);
}

/** Overall similarity between two records, 0..1. */
export function scorePair(x: DedupeRecord, y: DedupeRecord, tx = normTitle(x.title), ty = normTitle(y.title)): number {
  if (x.doi && y.doi && x.doi === y.doi) return tx && ty && similarity(tx, ty) < 0.5 ? 0.8 : 1;
  if (x.pmid && y.pmid && x.pmid === y.pmid) return 1;
  if (!tx || !ty) return 0;
  const t = similarity(tx, ty);
  let score = t * 0.75;
  let weight = 0.75;
  const au = authorSim(x.authors, y.authors);
  if (au !== null) { score += au * 0.15; weight += 0.15; }
  if (x.year && y.year) { score += (Math.abs(x.year - y.year) <= 1 ? 1 : 0) * 0.1; weight += 0.1; }
  // different DOIs are strong evidence of different papers
  if (x.doi && y.doi && x.doi !== y.doi) score -= 0.15;
  return Math.max(0, Math.min(1, score / weight));
}

/**
 * Find likely duplicates. Uses word-pair blocking so it stays fast on thousands of records,
 * plus exact DOI / PMID matches.
 */
export function findDuplicates(records: DedupeRecord[], threshold = 0.85): DuplicatePair[] {
  const titles = records.map((r) => normTitle(r.title));
  const blocks = new Map<string, number[]>();
  const add = (key: string, i: number) => {
    const b = blocks.get(key);
    if (b) b.push(i);
    else blocks.set(key, [i]);
  };
  records.forEach((r, i) => {
    if (r.doi) add("doi:" + r.doi, i);
    if (r.pmid) add("pmid:" + r.pmid, i);
    const words = titles[i].split(" ").filter((w) => w.length > 2);
    // first-words key and several word-pair keys tolerate small typos anywhere
    for (let k = 0; k + 1 < words.length && k < 12; k += 2) add(`w:${words[k]}_${words[k + 1]}`, i);
    if (words.length) add(`len:${words.slice(-2).join("_")}`, i);
  });
  const seen = new Set<string>();
  const pairs: DuplicatePair[] = [];
  for (const idx of blocks.values()) {
    if (idx.length < 2 || idx.length > 400) continue;
    for (let p = 0; p < idx.length; p++) {
      for (let q = p + 1; q < idx.length; q++) {
        const i = idx[p], j = idx[q];
        const key = i < j ? `${i}|${j}` : `${j}|${i}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const ti = titles[i], tj = titles[j];
        if (ti && tj && Math.abs(ti.length - tj.length) / Math.max(ti.length, tj.length) > 0.3 &&
            !(records[i].doi && records[i].doi === records[j].doi)) continue;
        const s = scorePair(records[i], records[j], ti, tj);
        if (s >= threshold) pairs.push({ a: records[i].id, b: records[j].id, score: Math.round(s * 1000) / 1000 });
      }
    }
  }
  return pairs.sort((x, y) => y.score - x.score);
}

/** Word-level diff used to highlight differences in the resolver. */
export function wordDiff(a: string, b: string): { text: string; changed: boolean }[][] {
  const wa = a.split(/(\s+)/);
  const wb = b.split(/(\s+)/);
  const n = wa.length, m = wb.length;
  if (n * m > 400000) return [[{ text: a, changed: a !== b }], [{ text: b, changed: a !== b }]];
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  const eq = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = eq(wa[i], wb[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const ra: { text: string; changed: boolean }[] = [];
  const rb: { text: string; changed: boolean }[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (eq(wa[i], wb[j])) { ra.push({ text: wa[i++], changed: false }); rb.push({ text: wb[j++], changed: false }); }
    else if (dp[i + 1][j] >= dp[i][j + 1]) ra.push({ text: wa[i++], changed: !/^\s+$/.test(wa[i - 1]) });
    else rb.push({ text: wb[j++], changed: !/^\s+$/.test(wb[j - 1]) });
  }
  while (i < n) ra.push({ text: wa[i++], changed: true });
  while (j < m) rb.push({ text: wb[j++], changed: true });
  return [ra, rb];
}
