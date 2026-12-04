"use client";
import { useMemo, useState } from "react";
import { indexDecisions, statusOf } from "@/lib/status";
import { inChunks, sb } from "@/lib/supabase";
import type { Article } from "@/lib/types";
import { useReview } from "./review-context";
import { Button, Modal, Select, toast } from "./ui";

type Source = "title_abstract" | "full_text" | "extraction";

/** Pick articles from an earlier stage and add them to extraction or risk-of-bias. */
export function AddArticlesDialog({ open, onClose, target }: { open: boolean; onClose: () => void; target: "in_extraction" | "in_rob" }) {
  const { articles, decisions, finals, labels, me, review, reload } = useReview();
  const [source, setSource] = useState<Source>("full_text");
  const [pick, setPick] = useState<Set<string>>(new Set(["include"]));
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const out: Record<string, Article[]> = { include: [], maybe: [], label: [] };
    if (source === "extraction") {
      out.include = articles.filter((a) => a.in_extraction && a.extraction_status === "completed");
      out.maybe = articles.filter((a) => a.in_extraction && a.extraction_status !== "completed");
    } else {
      const idx = indexDecisions(decisions, finals, source);
      for (const a of articles) {
        const s = statusOf(idx, a.id, me.id).status;
        if (s === "include") out.include.push(a);
        if (s === "maybe") out.maybe.push(a);
      }
    }
    if (label) {
      const ids = new Set(labels.filter((l) => l.label === label).map((l) => l.article_id));
      out.label = articles.filter((a) => ids.has(a.id));
    }
    return out;
  }, [source, articles, decisions, finals, me.id, labels, label]);

  const chosen = new Map<string, Article>();
  for (const k of pick) for (const a of groups[k] ?? []) chosen.set(a.id, a);
  const fresh = [...chosen.values()].filter((a) => !a[target]);

  async function add() {
    setBusy(true);
    try {
      await inChunks(fresh.map((a) => a.id), 200, async (ids) => {
        const r = await sb().from("articles").update({ [target]: true }).in("id", ids);
        if (r.error) throw new Error(r.error.message);
      });
      toast(`Added ${fresh.length} articles.`);
      await reload(["articles"]);
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const names = source === "extraction" ? { include: "Completed extraction", maybe: "Extraction not completed" } : { include: "Included articles", maybe: "Maybe articles" };
  return (
    <Modal open={open} onClose={onClose} title="Add articles" footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!fresh.length || busy} onClick={add}>Add {fresh.length || ""}</Button>
      </>
    }>
      <p className="mb-1 text-xs font-semibold text-stone-600">Add articles from</p>
      <Select className="mb-4 w-full" value={source} onChange={(v) => setSource(v as Source)} options={[
        { value: "title_abstract", label: "Title & abstract screening" },
        { value: "full_text", label: "Full text screening" },
        ...(target === "in_rob" ? [{ value: "extraction", label: "Data extraction" }] : []),
      ]} />
      <div className="grid gap-2 sm:grid-cols-3">
        {(["include", "maybe"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2">
            <input type="checkbox" checked={pick.has(k)} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add(k); else n.delete(k); setPick(n); }} />
            <span className="flex-1">{names[k]}</span><b>{groups[k].length}</b>
          </label>
        ))}
        <label className="flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2">
          <input type="checkbox" checked={pick.has("label")} onChange={(e) => { const n = new Set(pick); if (e.target.checked) n.add("label"); else n.delete("label"); setPick(n); }} />
          <select className="min-w-0 flex-1 bg-transparent" value={label} onChange={(e) => { setLabel(e.target.value); setPick(new Set(pick).add("label")); }}>
            <option value="">Labeled data…</option>
            {review?.labels.map((l) => <option key={l}>{l}</option>)}
          </select>
          <b>{groups.label.length}</b>
        </label>
      </div>
      <p className="mt-3 text-xs text-stone-500">{chosen.size - fresh.length > 0 && `${chosen.size - fresh.length} already added. `}With blind mode on, your own decisions are used.</p>
    </Modal>
  );
}
