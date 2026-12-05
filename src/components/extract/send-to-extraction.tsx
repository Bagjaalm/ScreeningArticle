"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { importFromReview, listProjects } from "@/lib/extract/api";
import type { Article } from "@/lib/types";
import { Button, Input, Label, Modal, Spinner, toast } from "../ui";

/** Copy the articles in a review's data extraction (with PDFs) into an Extraction workspace project. */
export function SendToExtraction({ open, onClose, reviewId, reviewTitle, articles }: {
  open: boolean; onClose: () => void; reviewId: string; reviewTitle: string; articles: Article[];
}) {
  const router = useRouter();
  const [projects, setProjects] = useState<{ id: string; title: string; source_review_id: string | null }[] | null>(null);
  const [target, setTarget] = useState("new");
  const [title, setTitle] = useState(reviewTitle);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    listProjects().then((ps) => {
      if (!live) return;
      setProjects(ps);
      const linked = ps.find((p) => p.source_review_id === reviewId);
      setTarget(linked ? linked.id : "new");
    }).catch(() => live && setProjects([]));
    return () => { live = false; };
  }, [open, reviewId]);

  async function send() {
    setProgress({ done: 0, total: articles.length });
    try {
      const r = await importFromReview(
        target === "new" ? { title: title.trim() || reviewTitle, reviewId } : { projectId: target },
        articles,
        (done, total) => setProgress({ done, total }),
      );
      toast(`${r.added} article${r.added === 1 ? "" : "s"} sent${r.skipped ? `, ${r.skipped} already there` : ""}${r.missingPdf ? `, ${r.missingPdf} without a PDF` : ""}`);
      router.push(`/extract/${r.projectId}`);
    } catch (e) {
      toast((e as Error).message, "error");
      setProgress(null);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !progress && onClose()}
      title="Send to the Extraction workspace"
      footer={
        <>
          <Button onClick={onClose} disabled={!!progress}>Cancel</Button>
          <Button variant="primary" disabled={!articles.length || !!progress || projects === null} onClick={send}>
            {progress ? <><Spinner /> {progress.done}/{progress.total}</> : `Send ${articles.length} article${articles.length === 1 ? "" : "s"}`}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-stone-600">
          Copies the {articles.length} article{articles.length === 1 ? "" : "s"} in this review&apos;s data extraction, with their PDFs, into an Extraction project where you can read and highlight them.
          This review is not changed, and articles already sent are skipped.
        </p>
        {!articles.length && <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">Add articles to data extraction first.</p>}
        <div>
          <Label>Project</Label>
          {projects === null ? <Spinner /> : (
            <select value={target} onChange={(e) => setTarget(e.target.value)} className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm">
              <option value="new">New project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.title}{p.source_review_id === reviewId ? " (from this review)" : ""}</option>)}
            </select>
          )}
        </div>
        {target === "new" && (
          <div>
            <Label>New project title</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        )}
      </div>
    </Modal>
  );
}
