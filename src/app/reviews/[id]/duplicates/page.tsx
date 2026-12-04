"use client";
import { ArrowLeft, Check, CopyX, Undo2, Wand2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useReview } from "@/components/review-context";
import { Badge, Button, Empty, clsx, toast } from "@/components/ui";
import { resolvePair, undoPair } from "@/lib/actions";
import { wordDiff } from "@/lib/dedupe";
import type { Article, DupPair } from "@/lib/types";

const FIELDS: [keyof Article, string][] = [
  ["title", "Title"], ["authors", "Authors"], ["journal", "Journal"], ["year", "Year"], ["pub_date", "Date"],
  ["volume", "Volume"], ["issue", "Issue"], ["pages", "Pages"], ["doi", "DOI"], ["pmid", "PMID"],
  ["abstract", "Abstract"], ["keywords", "Keywords"],
];

const val = (a: Article, k: keyof Article) => {
  const v = a[k];
  return Array.isArray(v) ? v.join("; ") : v == null ? "" : String(v);
};
const richness = (a: Article) => FIELDS.reduce((n, [k]) => n + (val(a, k) ? 1 : 0), 0) + (a.abstract.length > 50 ? 2 : 0);

export default function Duplicates() {
  const { pairs, articles, deleted, batches, reviewId, canEdit, reload, setLocal } = useReview();
  const [tab, setTab] = useState<DupPair["status"]>("unresolved");
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map([...articles, ...deleted].map((a) => [a.id, a])), [articles, deleted]);
  const batchName = (id: string | null) => batches.find((b) => b.id === id)?.filename ?? "";
  const list = pairs.filter((p) => p.status === tab && byId.has(p.a_id) && byId.has(p.b_id));
  const current = list.find((p) => p.id === sel) ?? list[0];

  useEffect(() => {
    if (current && current.id !== sel) setSel(current.id);
  }, [current, sel]);

  async function act(p: DupPair, keep: string | null) {
    setBusy(true);
    try {
      await resolvePair(p, keep);
      setLocal("pairs", (ps) => ps.map((x) => (x.id === p.id ? { ...x, status: keep ? "resolved" : "not_duplicate", kept_id: keep } : x)));
      const idx = list.findIndex((x) => x.id === p.id);
      setSel(list[idx + 1]?.id ?? list[idx - 1]?.id ?? null);
      reload(["articles", "pairs"]);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function autoResolve() {
    const exact = pairs.filter((p) => p.status === "unresolved" && p.score >= 0.999);
    if (!exact.length) return toast("No exact matches (100%) to resolve automatically.");
    if (!confirm(`Resolve ${exact.length} exact matches automatically? The record with more complete data is kept.`)) return;
    setBusy(true);
    const gone = new Set<string>();
    for (const p of exact) {
      if (gone.has(p.a_id) || gone.has(p.b_id)) continue;
      const a = byId.get(p.a_id)!, b = byId.get(p.b_id)!;
      const keep = richness(a) >= richness(b) ? a.id : b.id;
      await resolvePair(p, keep);
      gone.add(keep === a.id ? b.id : a.id);
    }
    await reload(["articles", "pairs"]);
    setBusy(false);
    toast(`Resolved ${gone.size} duplicates.`);
  }

  const counts = {
    unresolved: pairs.filter((p) => p.status === "unresolved").length,
    resolved: pairs.filter((p) => p.status === "resolved").length,
    not_duplicate: pairs.filter((p) => p.status === "not_duplicate").length,
  };

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-80 shrink-0 flex-col border-r border-stone-200 bg-white">
        <div className="space-y-2 border-b border-stone-100 p-3">
          <Link href={`/reviews/${reviewId}`} className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-ink"><ArrowLeft size={12} /> Overview</Link>
          <h1 className="font-semibold">Resolve duplicates</h1>
          <div className="flex gap-1 text-xs">
            {(["unresolved", "resolved", "not_duplicate"] as const).map((t) => (
              <button key={t} onClick={() => { setTab(t); setSel(null); }}
                className={clsx("rounded-md px-2 py-1", tab === t ? "bg-brand-100 font-semibold text-brand-700" : "text-stone-600 hover:bg-stone-100")}>
                {t === "not_duplicate" ? "Not duplicate" : t[0].toUpperCase() + t.slice(1)} ({counts[t]})
              </button>
            ))}
          </div>
          {canEdit && tab === "unresolved" && counts.unresolved > 0 && (
            <Button size="sm" className="w-full" onClick={autoResolve} disabled={busy}><Wand2 size={13} /> Auto-resolve exact matches</Button>
          )}
        </div>
        <ul className="scroll-thin flex-1 overflow-y-auto">
          {list.map((p) => {
            const a = byId.get(p.a_id)!;
            return (
              <li key={p.id}>
                <button onClick={() => setSel(p.id)} className={clsx("block w-full border-b border-stone-100 px-3 py-2 text-left hover:bg-stone-50", current?.id === p.id && "bg-brand-50")}>
                  <div className="mb-1 flex items-center gap-2">
                    <Badge tone={p.score >= 0.999 ? "red" : p.score >= 0.93 ? "amber" : "stone"}>{Math.round(p.score * 100)}%</Badge>
                    <span className="text-xs text-stone-400">#{a.seq} · #{byId.get(p.b_id)!.seq}</span>
                  </div>
                  <p className="line-clamp-2 text-xs">{a.title}</p>
                </button>
              </li>
            );
          })}
          {!list.length && <li className="p-6 text-center text-stone-500">Nothing here.</li>}
        </ul>
      </aside>
      <main className="flex-1 overflow-y-auto p-4">
        {!current ? (
          <Empty title={tab === "unresolved" ? "No unresolved duplicates" : "Nothing to show"}>
            {tab === "unresolved" && "Run duplicate detection from the overview after each import."}
          </Empty>
        ) : (
          <PairView pair={current} a={byId.get(current.a_id)!} b={byId.get(current.b_id)!} batchName={batchName} busy={busy || !canEdit}
            onKeep={(id) => act(current, id)}
            onUndo={async () => { await undoPair(current); await reload(["articles", "pairs"]); }} />
        )}
      </main>
    </div>
  );
}

function PairView({ pair, a, b, batchName, busy, onKeep, onUndo }: {
  pair: DupPair; a: Article; b: Article; batchName: (id: string | null) => string; busy: boolean;
  onKeep: (id: string | null) => void; onUndo: () => void;
}) {
  return (
    <div className="mx-auto max-w-6xl rounded-xl border border-stone-200 bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-100 px-4 py-3">
        <span className="text-lg font-semibold">{Math.round(pair.score * 100)}% similar</span>
        <span className="text-xs text-stone-500"><span className="diff-a px-1">red</span> and <span className="diff-b px-1">green</span> mark words that differ</span>
        <div className="ml-auto flex gap-2">
          {pair.status === "unresolved" ? (
            <>
              <Button variant="primary" disabled={busy} onClick={() => onKeep(a.id)}><Check size={14} /> Keep left</Button>
              <Button variant="primary" disabled={busy} onClick={() => onKeep(b.id)}><Check size={14} /> Keep right</Button>
              <Button disabled={busy} onClick={() => onKeep(null)}><CopyX size={14} /> Not a duplicate</Button>
            </>
          ) : (
            <Button disabled={busy} onClick={onUndo}><Undo2 size={14} /> Undo</Button>
          )}
        </div>
      </div>
      <table className="w-full table-fixed text-left">
        <thead>
          <tr className="text-xs text-stone-500">
            <th className="w-28 px-4 py-2" />
            {[a, b].map((x) => (
              <th key={x.id} className="px-4 py-2 font-normal">
                <span className="font-semibold text-ink">#{x.seq}</span> · {batchName(x.batch_id)}
                {pair.kept_id === x.id && <Badge tone="green" className="ml-2">Kept</Badge>}
                {x.dup_status === "deleted" && <Badge tone="red" className="ml-2">Deleted</Badge>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FIELDS.map(([k, label]) => {
            const va = val(a, k), vb = val(b, k);
            if (!va && !vb) return null;
            const [da, db] = va === vb ? [[{ text: va, changed: false }], [{ text: vb, changed: false }]] : wordDiff(va, vb);
            return (
              <tr key={k} className={clsx("border-t border-stone-100 align-top", va !== vb && "bg-stone-50/50")}>
                <td className="px-4 py-2 text-xs font-semibold text-stone-500">{label}</td>
                <td className={clsx("px-4 py-2 break-words", k === "abstract" && "text-xs leading-relaxed")}>
                  {va ? da.map((t, i) => <span key={i} className={t.changed ? "diff-a" : undefined}>{t.text}</span>) : <span className="text-stone-300">empty</span>}
                </td>
                <td className={clsx("px-4 py-2 break-words", k === "abstract" && "text-xs leading-relaxed")}>
                  {vb ? db.map((t, i) => <span key={i} className={t.changed ? "diff-b" : undefined}>{t.text}</span>) : <span className="text-stone-300">empty</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
