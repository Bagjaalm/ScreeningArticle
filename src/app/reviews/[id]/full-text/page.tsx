"use client";
import { FileSearch } from "lucide-react";
import { useMemo, useState } from "react";
import { autoRetrieve } from "@/components/fulltext-panel";
import { useReview } from "@/components/review-context";
import { ScreeningWorkspace } from "@/components/screening";
import { Button, Empty, Spinner, toast } from "@/components/ui";
import { indexDecisions, statusOf } from "@/lib/status";

export default function FullTextPage() {
  const { articles, decisions, finals, me, canEdit, reload } = useReview();
  const [withMaybe, setWithMaybe] = useState(false);
  const [progress, setProgress] = useState<[number, number, number] | null>(null);
  const pool = useMemo(() => {
    const idx = indexDecisions(decisions, finals, "title_abstract");
    return articles.filter((a) => {
      const s = statusOf(idx, a.id, me.id).status;
      return s === "include" || (withMaybe && s === "maybe");
    });
  }, [articles, decisions, finals, me.id, withMaybe]);

  async function retrieveAll() {
    const todo = pool.filter((a) => !a.pdf_path && (a.doi || a.pmid));
    if (!todo.length) return toast("Every article with a DOI or PMID already has a PDF.");
    let found = 0;
    for (let i = 0; i < todo.length; i++) {
      setProgress([i, todo.length, found]);
      const r = await autoRetrieve(todo[i]).catch(() => ({ found: false }));
      if (r.found) found++;
    }
    setProgress(null);
    await reload(["articles"]);
    toast(`Found ${found} open-access PDFs for ${todo.length} articles.`);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs">
        <span className="text-stone-600">Articles included at title/abstract stage move here. {pool.filter((a) => a.pdf_path).length} of {pool.length} have a PDF.</span>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={withMaybe} onChange={(e) => setWithMaybe(e.target.checked)} /> Also show “maybe” articles</label>
        {canEdit && (
          <Button size="sm" className="ml-auto" onClick={retrieveAll} disabled={!!progress || !pool.length}>
            {progress ? <><Spinner /> Searching {progress[0] + 1}/{progress[1]} · found {progress[2]}</> : <><FileSearch size={13} /> Auto-retrieve open-access PDFs</>}
          </Button>
        )}
      </div>
      {pool.length ? (
        <ScreeningWorkspace stage="full_text" pool={pool} />
      ) : (
        <Empty title="No articles for full-text screening yet">Include articles in the Screening tab first. {decisions.length > 0 && "With blind mode on, your own include decisions are used."}</Empty>
      )}
    </div>
  );
}
