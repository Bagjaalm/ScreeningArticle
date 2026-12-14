"use client";
import { FileUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { applyDecisionPlan } from "@/lib/actions";
import { parseDecisionCSV, planDecisions, type DecisionFile } from "@/lib/import/decisions";
import { useReview } from "./review-context";
import { Button, Modal, Spinner, Toggle, toast } from "./ui";

const AI_LABEL = "AI pre-screen";

/**
 * Import screening decisions from a CSV (e.g. a Saring export screened elsewhere) onto the
 * references already in this review, so screening carries on where it left off.
 */
export function DecisionImportDialog(props: { open: boolean; onClose: () => void; initialFile?: File | null }) {
  // mounted only while open, so every opening starts fresh
  return props.open ? <DecisionImport {...props} /> : null;
}

function DecisionImport({ onClose, initialFile }: { onClose: () => void; initialFile?: File | null }) {
  const { reviewId, review, articles, deleted, decisions, me, patchReview, reload } = useReview();
  const [file, setFile] = useState<{ name: string; parsed: DecisionFile | null } | null>(null);
  const [reading, setReading] = useState(false);
  const [overwrite, setOverwrite] = useState(false);
  const [useLabel, setUseLabel] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function read(f: File) {
    setReading(true);
    try {
      setFile({ name: f.name, parsed: parseDecisionCSV(await f.text()) });
    } catch {
      setFile({ name: f.name, parsed: null });
    } finally {
      setReading(false);
    }
  }

  useEffect(() => {
    if (!initialFile) return;
    let live = true;
    initialFile.text().then(
      (text) => live && setFile({ name: initialFile.name, parsed: parseDecisionCSV(text) }),
      () => live && setFile({ name: initialFile.name, parsed: null }),
    );
    return () => { live = false; };
  }, [initialFile]);

  const plan = useMemo(() => {
    if (!file?.parsed || !review) return null;
    const mine = new Set(decisions.filter((d) => d.user_id === me.id).map((d) => `${d.article_id}|${d.stage}`));
    return planDecisions(file.parsed, [...articles, ...deleted], mine, { overwrite, knownReasons: review.exclusion_reasons });
  }, [file, review, articles, deleted, decisions, me.id, overwrite]);

  const hasExtra = Boolean(file?.parsed?.columns.extra);

  async function apply() {
    if (!plan || !review) return;
    setBusy(true);
    try {
      if (plan.newReasons.length) await patchReview({ exclusion_reasons: [...review.exclusion_reasons, ...plan.newReasons] });
      const label = hasExtra && useLabel ? AI_LABEL : null;
      if (label && !review.labels.includes(label)) await patchReview({ labels: [...review.labels, label] });
      await applyDecisionPlan(reviewId, plan, { label }, (d, t) => setProgress([d, t]));
      toast(`Saved ${plan.decisions.length} decisions${plan.duplicates.length ? ` and removed ${plan.duplicates.length} duplicates` : ""}.`);
      await reload(["articles", "decisions", "labels", "notes", "pairs"]);
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const n = (x: number) => x.toLocaleString();
  return (
    <Modal open onClose={() => !busy && onClose()} title="Import screening decisions" footer={
      <>
        {progress && <span className="mr-auto self-center text-xs text-stone-500">Saving {n(progress[0])} / {n(progress[1])}…</span>}
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="primary" onClick={apply} disabled={!plan || busy || !(plan.decisions.length + plan.duplicates.length)}>
          {busy && <Spinner />} Apply to {plan ? n(plan.decisions.length + plan.duplicates.length) : ""} references
        </Button>
      </>
    }>
      <p className="mb-3 text-sm text-stone-600">
        Screened your references outside Saring (for example with AI) after exporting them as CSV? Upload that file here.
        Saring finds the same references in this review and fills in the decisions. Nothing is added twice.
      </p>
      <button onClick={() => input.current?.click()} className="flex w-full items-center gap-3 rounded-xl border-2 border-dashed border-stone-300 px-4 py-3 text-left hover:border-brand-500 hover:bg-stone-50">
        <FileUp size={18} className="text-brand-600" />
        <span className="flex-1 truncate">{reading || (initialFile && !file) ? "Reading…" : file ? file.name : "Choose a CSV file"}</span>
        <input ref={input} type="file" accept=".csv" hidden onChange={(e) => e.target.files?.[0] && read(e.target.files[0])} />
      </button>

      {file && !file.parsed && !reading && (
        <p className="mt-3 text-sm text-rose-600">No decision column found. The file needs a column such as title_abstract_decision, decision or keputusan.</p>
      )}

      {plan && (
        <div className="mt-4 space-y-3">
          <p className="text-sm">
            <b>{n(plan.matched)}</b> of {n(plan.total)} rows match references in this review
            {plan.unmatched.length > 0 && <span className="text-amber-700"> ({n(plan.unmatched.length)} not found, they are skipped)</span>}.
          </p>
          <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200 text-sm">
            {plan.counts.exclude > 0 && <Row label="Excluded" value={n(plan.counts.exclude)} tone="text-rose-700" />}
            {plan.counts.include > 0 && <Row label="Included" value={n(plan.counts.include)} tone="text-emerald-700" />}
            {plan.counts.maybe > 0 && <Row label="Maybe" value={n(plan.counts.maybe)} tone="text-amber-700" />}
            {plan.decisions.length - plan.counts.exclude - plan.counts.include - plan.counts.maybe > 0 && (
              <Row label="Full-text decisions" value={n(plan.decisions.length - plan.counts.exclude - plan.counts.include - plan.counts.maybe)} />
            )}
            {plan.duplicates.length > 0 && <Row label="Duplicates moved to “Deleted duplicates”" value={n(plan.duplicates.length)} />}
            {plan.kept > 0 && <Row label="Already decided by you (kept as is)" value={n(plan.kept)} tone="text-stone-500" />}
            <Row label="Left to screen" value={n(plan.undecided)} tone="text-stone-500" />
          </ul>
          {plan.newReasons.length > 0 && (
            <p className="text-xs text-stone-500">New exclusion reasons added to this review: {plan.newReasons.join(", ")}. Longer explanations are saved as notes.</p>
          )}
          <div className="flex flex-col gap-2">
            <Toggle checked={overwrite} onChange={setOverwrite} label="Replace decisions I already made" />
            {hasExtra && <Toggle checked={useLabel} onChange={setUseLabel} label={<>Label these articles “{AI_LABEL}” so you can check them later</>} />}
          </div>
          <p className="text-xs text-stone-500">Decisions are saved as yours. You can still change any of them while screening.</p>
        </div>
      )}
    </Modal>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <li className="flex items-center justify-between px-3 py-2">
      <span>{label}</span>
      <b className={tone}>{value}</b>
    </li>
  );
}
