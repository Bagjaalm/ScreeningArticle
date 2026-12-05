"use client";
import { ExternalLink, FileSearch, Paperclip, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { pdfUrl, removePdf, uploadPdf } from "@/lib/actions";
import { sb } from "@/lib/supabase";
import type { Article } from "@/lib/types";
import { PdfDropZone } from "./pdf-drop-zone";
import { Button, Spinner, toast } from "./ui";

export async function autoRetrieve(article: Article): Promise<{ found: boolean; url?: string; message?: string }> {
  const { data } = await sb().auth.getSession();
  const res = await fetch("/api/fulltext", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ articleId: article.id }),
  });
  return res.json();
}

/** Attach a PDF to an article, replacing the one it has. */
export async function attachPdfFile(article: Article, f: File) {
  if (article.pdf_path) await removePdf(article);
  await uploadPdf(article.review_id, article.id, f, f.name, "upload");
}

/** Lets a PDF be dropped onto an area to attach it to the article. */
export function ArticlePdfDrop({ article, onChange, disabled, className, children }: { article: Article; onChange: () => void; disabled?: boolean; className?: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <PdfDropZone
      className={className}
      shield={!!article.pdf_path}
      disabled={disabled || busy}
      label={article.pdf_path ? "Drop PDF to replace the attached one" : "Drop PDF to attach it"}
      onFiles={async ([f]) => {
        setBusy(true);
        try {
          await attachPdfFile(article, f);
          toast("PDF attached.");
          onChange();
        } catch (err) {
          toast((err as Error).message, "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {children}
    </PdfDropZone>
  );
}

export function AttachPdfButton({ article, onChange, size = "sm", label = "Attach PDF" }: { article: Article; onChange: () => void; size?: "sm" | "md"; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button size={size} disabled={busy} onClick={(e) => { e.stopPropagation(); input.current?.click(); }}>
        {busy ? <Spinner /> : <Paperclip size={13} />} {label}
      </Button>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        setBusy(true);
        try {
          await attachPdfFile(article, f);
          onChange();
        } catch (err) {
          toast((err as Error).message, "error");
        } finally {
          setBusy(false);
          e.target.value = "";
        }
      }} />
    </>
  );
}

export function PdfViewer({ path, height = "100%" }: { path: string; height?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    pdfUrl(path).then((u) => live && setUrl(u)).catch((e) => toast(e.message, "error"));
    return () => { live = false; };
  }, [path]);
  if (!url) return <div className="flex h-full items-center justify-center"><Spinner /></div>;
  return <iframe src={url} className="w-full rounded-lg border border-stone-200 bg-stone-100" style={{ height }} title="PDF" />;
}

export function FullTextPanel({ article, canEdit, onChange }: { article: Article; canEdit: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [landing, setLanding] = useState<string | null>(null);
  return (
    <ArticlePdfDrop article={article} onChange={onChange} disabled={!canEdit} className="h-full">
    <div className="flex h-full min-h-[420px] flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {article.pdf_path ? (
          <>
            <span className="truncate text-xs text-stone-500">{article.pdf_name} · {article.pdf_source === "upload" ? "uploaded" : article.pdf_source}</span>
            <Button size="sm" variant="ghost" onClick={async () => window.open(await pdfUrl(article.pdf_path!), "_blank")}><ExternalLink size={13} /> Open</Button>
            {canEdit && <AttachPdfButton article={article} onChange={onChange} label="Replace" />}
            {canEdit && <Button size="sm" variant="danger" onClick={async () => { if (confirm("Remove this PDF?")) { await removePdf(article); onChange(); } }}><Trash2 size={13} /></Button>}
          </>
        ) : (
          canEdit && (
            <>
              <AttachPdfButton article={article} onChange={onChange} />
              <Button size="sm" disabled={busy || (!article.doi && !article.pmid)} title={!article.doi && !article.pmid ? "Needs a DOI or PMID" : "Search Unpaywall and Europe PMC for a free copy"}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await autoRetrieve(article);
                    if (r.found) { toast("Open-access PDF attached."); onChange(); }
                    else { setLanding(r.url ?? null); toast(r.message ?? "No open-access PDF found."); }
                  } finally { setBusy(false); }
                }}>
                {busy ? <Spinner /> : <FileSearch size={13} />} Find open-access PDF
              </Button>
            </>
          )
        )}
      </div>
      {landing && !article.pdf_path && (
        <p className="text-xs text-stone-500">Not downloadable automatically. <a className="text-brand-700 underline" href={landing} target="_blank" rel="noreferrer">Open the publisher page</a> and attach the PDF manually.</p>
      )}
      <div className="min-h-0 flex-1">
        {article.pdf_path ? <PdfViewer path={article.pdf_path} /> : (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-stone-300 text-stone-400">{canEdit ? "No full text attached. Drag a PDF here to attach it." : "No full text attached"}</div>
        )}
      </div>
    </div>
    </ArticlePdfDrop>
  );
}
