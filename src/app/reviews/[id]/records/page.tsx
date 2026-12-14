"use client";
import { Download, FileCheck2, Search, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { DecisionImportDialog } from "@/components/decision-import";
import { Popover } from "@/components/popover";
import { useReview } from "@/components/review-context";
import { DecisionBadge } from "@/components/screening";
import { Badge, Button, Input, Select, clsx, toast } from "@/components/ui";
import { fetchRaw } from "@/lib/actions";
import { articleRow, download, toBibTeX, toCSV } from "@/lib/export";
import { toRIS, toScopusCSV, toWoS } from "@/lib/export-biblio";
import { indexDecisions, statusOf } from "@/lib/status";
import { sb } from "@/lib/supabase";
import type { Article } from "@/lib/types";

export default function Records() {
  const { articles, deleted, batches, decisions, finals, me, review, canEdit, reload } = useReview();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<"active" | "deleted">("active");
  const [status, setStatus] = useState("");
  const [ftStatus, setFtStatus] = useState("");
  const [batch, setBatch] = useState("");
  const [limit, setLimit] = useState(300);
  const [importDecisions, setImportDecisions] = useState(false);
  const ta = useMemo(() => indexDecisions(decisions, finals, "title_abstract"), [decisions, finals]);
  const ft = useMemo(() => indexDecisions(decisions, finals, "full_text"), [decisions, finals]);
  const batchName = (id: string | null) => batches.find((b) => b.id === id);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return (show === "active" ? articles : deleted).filter((a) => {
      if (ql && !`${a.title} ${a.authors.join(" ")} ${a.journal} ${a.doi} ${a.seq}`.toLowerCase().includes(ql)) return false;
      if (batch && a.batch_id !== batch) return false;
      if (status && statusOf(ta, a.id, me.id).status !== status) return false;
      if (ftStatus && statusOf(ft, a.id, me.id).status !== ftStatus) return false;
      return true;
    });
  }, [articles, deleted, show, q, batch, status, ftStatus, ta, ft, me.id]);

  async function exportAs(kind: "csv" | "ris" | "bib" | "wos" | "scopus") {
    const name = (review?.title ?? "review").replace(/[^\w]+/g, "_").slice(0, 40);
    if (kind === "csv") {
      const rows = list.map((a: Article) => {
        const s1 = statusOf(ta, a.id, me.id);
        const s2 = statusOf(ft, a.id, me.id);
        return articleRow(a, {
          import: batchName(a.batch_id)?.filename ?? "", source: batchName(a.batch_id)?.source ?? "",
          title_abstract_decision: s1.status, title_abstract_reasons: [...new Set(s1.all.flatMap((d) => d.reasons))],
          full_text_decision: s2.status, full_text_reasons: [...new Set(s2.all.flatMap((d) => d.reasons))],
          has_pdf: a.pdf_path ? "yes" : "no",
        });
      });
      download(`${name}.csv`, toCSV(rows), "text/csv;charset=utf-8");
    } else if (kind === "bib") download(`${name}.bib`, toBibTeX(list));
    else {
      // RIS, WoS and Scopus hand back the original imported fields (cited references etc.) where Saring has them
      const raw = await fetchRaw(list.map((a) => a.id));
      const refs = list.map((a) => ({ ...a, raw: raw.get(a.id) ?? null }));
      if (kind === "ris") download(`${name}.ris`, toRIS(refs));
      else if (kind === "wos") download(`${name}_wos.txt`, toWoS(refs));
      else download(`${name}_scopus.csv`, toScopusCSV(refs), "text/csv;charset=utf-8");
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
        <div className="flex rounded-lg bg-stone-100 p-0.5 text-xs">
          {(["active", "deleted"] as const).map((s) => (
            <button key={s} onClick={() => setShow(s)} className={clsx("rounded-md px-2.5 py-1", show === s && "bg-white font-semibold shadow-sm")}>
              {s === "active" ? `References (${articles.length})` : `Deleted duplicates (${deleted.length})`}
            </button>
          ))}
        </div>
        <span className="text-stone-500">Showing {list.length}</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-stone-400" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="w-56 py-1.5 pl-8" />
          </div>
          <Select value={status} onChange={setStatus} placeholder="Any screening status" className="py-1.5"
            options={[["include", "Included"], ["maybe", "Maybe"], ["exclude", "Excluded"], ["conflict", "Conflict"], ["undecided", "Undecided"]].map(([value, label]) => ({ value, label }))} />
          <Select value={ftStatus} onChange={setFtStatus} placeholder="Any full-text status" className="py-1.5"
            options={[["include", "Full text: included"], ["maybe", "Full text: maybe"], ["exclude", "Full text: excluded"], ["conflict", "Full text: conflict"], ["undecided", "Full text: undecided"]].map(([value, label]) => ({ value, label }))} />
          <Select value={batch} onChange={setBatch} placeholder="All imports" className="py-1.5" options={batches.map((b) => ({ value: b.id, label: b.filename }))} />
          {canEdit && <Button onClick={() => setImportDecisions(true)} title="Upload a CSV with decisions made outside Saring"><FileCheck2 size={14} /> Import decisions</Button>}
          <Popover align="right" trigger={(o, t) => <Button onClick={t}><Download size={14} /> Export</Button>}>
            {(close) => (
              <div className="flex flex-col text-left">
                <p className="px-2 pb-1 text-xs text-stone-500">Exports the {list.length} rows shown</p>
                {!status && !ftStatus && <p className="max-w-64 px-2 pb-1 text-xs text-amber-700">Tip: pick “Included” in the screening filters first to export only the articles you kept.</p>}
                {([["csv", "CSV (with decisions)"], ["ris", "RIS (EndNote, Zotero, Mendeley)"], ["bib", "BibTeX"]] as const).map(([k, l]) => (
                  <button key={k} className="rounded px-2 py-1.5 text-left hover:bg-stone-50" onClick={() => { exportAs(k); close(); }}>{l}</button>
                ))}
                <p className="mt-1 border-t border-stone-100 px-2 pb-1 pt-2 text-xs font-semibold text-stone-600">For VOSviewer / bibliometrics</p>
                {([["wos", "Web of Science (.txt)", "Best for WoS imports: keeps cited references"], ["scopus", "Scopus (.csv)", "Best for Scopus imports: keeps references"], ["ris", "RIS", "Co-authorship and keyword maps only"]] as const).map(([k, l, d]) => (
                  <button key={`v-${k}`} className="rounded px-2 py-1.5 text-left hover:bg-stone-50" onClick={() => {
                    exportAs(k).catch((e) => toast(e instanceof Error ? e.message : String(e), "error"));
                    close();
                  }}>{l}<span className="block text-xs text-stone-400">{d}</span></button>
                ))}
              </div>
            )}
          </Popover>
        </div>
      </div>
      <div className="scroll-thin flex-1 overflow-auto bg-white" onScroll={(e) => {
        const el = e.currentTarget;
        if (el.scrollTop + el.clientHeight > el.scrollHeight - 300) setLimit((n) => n + 300);
      }}>
        <table className="w-full table-fixed text-left">
          <thead className="sticky top-0 z-10 bg-stone-50 text-xs text-stone-500">
            <tr>
              <th className="w-14 px-3 py-2">#</th><th className="px-2">Title</th><th className="w-24">Year</th>
              <th className="w-56">Authors</th><th className="w-48">Journal</th><th className="w-40">Screening</th>
              {show === "deleted" && canEdit && <th className="w-20" />}
            </tr>
          </thead>
          <tbody>
            {list.slice(0, limit).map((a) => {
              const s = statusOf(ta, a.id, me.id);
              return (
                <tr key={a.id} className="border-t border-stone-100 align-top hover:bg-stone-50">
                  <td className="px-3 py-2 text-stone-400">{a.seq}</td>
                  <td className="px-2 py-2"><p className="line-clamp-2">{a.title}</p>{a.doi && <p className="truncate text-xs text-stone-400">{a.doi}</p>}</td>
                  <td className="py-2 text-stone-600">{a.year}</td>
                  <td className="truncate py-2 pr-2 text-stone-600">{a.authors.join("; ")}</td>
                  <td className="truncate py-2 pr-2 text-stone-600">{a.journal}</td>
                  <td className="py-2">
                    {s.status === "undecided" ? <span className="text-xs text-stone-400">undecided</span> : s.status === "conflict" ? <Badge tone="violet">conflict</Badge> : <DecisionBadge d={s.status} />}
                  </td>
                  {show === "deleted" && canEdit && (
                    <td className="py-2">
                      <Button size="sm" variant="ghost" title="Restore" onClick={async () => {
                        const r = await sb().from("articles").update({ dup_status: null }).eq("id", a.id);
                        if (r.error) toast(r.error.message, "error");
                        reload(["articles"]);
                      }}><Undo2 size={13} /> Restore</Button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <DecisionImportDialog open={importDecisions} onClose={() => setImportDecisions(false)} />
    </div>
  );
}
