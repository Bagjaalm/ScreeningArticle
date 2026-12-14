"use client";
import { FileUp, FileText, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { detectDuplicates, importFiles } from "@/lib/actions";
import { parseFile, type ParsedFile } from "@/lib/import";
import { FORMAT_LABELS } from "@/lib/import/types";
import { Badge, Button, Input, Label, Spinner, clsx, toast } from "./ui";

const ACCEPT = ".ris,.txt,.xml,.csv,.bib,.bibtex,.nbib,.ciw,.enw,.pdf";

/** Drop files, preview what was found, then save them to a review. */
export function ImportPanel({
  reviewId,
  onDone,
  onCancel,
  submitLabel = "Import",
  onDecisionFile,
}: {
  reviewId: string | null;
  onDone: (count: number) => void;
  onCancel?: () => void;
  submitLabel?: string;
  /** offered for CSVs that already hold screening decisions: update the existing references instead */
  onDecisionFile?: (file: File) => void;
}) {
  const [files, setFiles] = useState<ParsedFile[]>([]);
  const [parsing, setParsing] = useState(0);
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function add(list: FileList | File[]) {
    const arr = Array.from(list);
    setParsing((n) => n + arr.length);
    for (const f of arr) {
      const parsed = await parseFile(f);
      setFiles((prev) => [...prev, parsed]);
      setParsing((n) => n - 1);
    }
  }

  async function save() {
    if (!reviewId) return;
    setBusy(true);
    try {
      const n = await importFiles(reviewId, files, source, (d, t) => setProgress([d, t]));
      const dups = await detectDuplicates(reviewId);
      toast(`Imported ${n} references${dups ? `, ${dups} possible duplicates found` : ""}.`);
      onDone(n);
      setFiles([]);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const total = files.reduce((n, f) => n + f.refs.length, 0);

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        onClick={() => input.current?.click()}
        className={clsx(
          "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-8 text-center transition-colors",
          drag ? "border-brand-500 bg-brand-50" : "border-stone-300 hover:border-brand-500 hover:bg-stone-50",
        )}
      >
        <FileUp className="text-brand-600" />
        <p className="font-medium">Drop files here or click to choose</p>
        <p className="text-xs text-stone-500">
          EndNote (.xml, .enw), RIS / RefMan, CSV, BibTeX, PubMed XML, PubMed / MEDLINE (.nbib, .txt), Web of Science (.ciw, .txt), PDF
        </p>
        <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => e.target.files && add(e.target.files)} />
      </div>

      {(files.length > 0 || parsing > 0) && (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
          {files.map((f, i) => (
            <li key={i} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <FileText size={16} className="shrink-0 text-stone-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{f.file.name}</p>
                <p className="truncate text-xs text-stone-500">
                  {f.error ? <span className="text-rose-600">{f.error}</span> : f.format === "pdf" ? `“${f.refs[0]?.title}”` : `${FORMAT_LABELS[f.format!]}`}
                </p>
              </div>
              {f.format && <Badge tone={f.refs.length ? "brand" : "red"}>{f.refs.length} record{f.refs.length === 1 ? "" : "s"}</Badge>}
              <button className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-rose-600" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label="Remove file">
                <Trash2 size={15} />
              </button>
              {onDecisionFile && f.hasDecisions && (
                <div className="basis-full rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  This file already has screening decisions. If these references are already in this review, update them instead of importing them again.
                  <Button size="sm" variant="primary" className="ml-2 mt-1" onClick={() => onDecisionFile(f.file)}>Continue screening with these decisions</Button>
                </div>
              )}
            </li>
          ))}
          {parsing > 0 && (
            <li className="flex items-center gap-2 px-3 py-2 text-stone-500">
              <Spinner /> Reading {parsing} file{parsing > 1 ? "s" : ""}…
            </li>
          )}
        </ul>
      )}

      <div>
        <Label>Source database (optional)</Label>
        <Input value={source} onChange={(e) => setSource(e.target.value)} placeholder="e.g. PubMed, Scopus, Web of Science" />
        <p className="mt-1 text-xs text-stone-500">Used to label this import and in the PRISMA diagram.</p>
      </div>

      <div className="flex items-center justify-end gap-2">
        {progress && <span className="mr-auto text-xs text-stone-500">Saving {progress[0]} / {progress[1]}…</span>}
        {onCancel && <Button variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button variant="primary" onClick={save} disabled={!total || busy || parsing > 0 || !reviewId}>
          {busy ? <Spinner /> : null} {submitLabel} {total ? `${total} references` : ""}
        </Button>
      </div>
    </div>
  );
}
