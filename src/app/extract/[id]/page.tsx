"use client";
import { CheckSquare, FileUp, Minus, PanelLeftClose, PanelLeftOpen, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { RequireAuth } from "@/components/auth";
import { PdfDropZone } from "@/components/pdf-drop-zone";
import { FormPanel } from "@/components/extract/form-panel";
import { SummaryView } from "@/components/extract/summary-view";
import { PdfReader, type Mark, type PinMark, type ReaderHandle } from "@/components/extract/pdf-reader";
import { Button, Empty, Input, Label, Modal, Spinner, Textarea, clsx, toast } from "@/components/ui";
import * as api from "@/lib/extract/api";
import { STATUS_LABEL, nextColor, shortCite, type ExArticle, type ExField, type ExHighlight, type ExProject, type ExStatus, type ExTemplate, type ExTheme, type ExValue, type Pin, type Rect } from "@/lib/extract/model";

const STATUS_DOT: Record<ExStatus, string> = { not_started: "bg-stone-400", in_progress: "bg-amber-500", completed: "bg-emerald-600" };
const ZOOMS = [0.8, 1, 1.25, 1.5, 1.75, 2];

function Workspace() {
  const projectId = useParams<{ id: string }>().id;
  const [project, setProject] = useState<ExProject | null>(null);
  const [templates, setTemplates] = useState<ExTemplate[]>([]);
  const [articles, setArticles] = useState<ExArticle[]>([]);
  const [highlights, setHighlights] = useState<ExHighlight[]>([]);
  const [values, setValues] = useState<ExValue[]>([]);
  const [themes, setThemes] = useState<ExTheme[]>([]);
  const [tab, setTab] = useState<"read" | "summary">("read");
  const [jump, setJump] = useState<{ page: number; y: number; key: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selId, setSelId] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [pinFor, setPinFor] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1.25);
  const [view, setView] = useState<"pdf" | "clean">("pdf");
  const [areaMode, setAreaMode] = useState(false);
  const [pdf, setPdf] = useState<{ path: string; data: Uint8Array } | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [editing, setEditing] = useState<ExArticle | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [listOpen, setListOpenState] = useState(true);
  useEffect(() => {
    // remember the choice between visits
    if (window.localStorage.getItem("extract.listOpen") === "0") setListOpenState(false);
  }, []);
  const setListOpen = (open: boolean) => {
    setListOpenState(open);
    window.localStorage.setItem("extract.listOpen", open ? "1" : "0");
  };
  const [deleting, setDeleting] = useState(false);
  const reader = useRef<ReaderHandle>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const attachInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const w = await api.loadWorkspace(projectId);
      setProject(w.project);
      setTemplates(w.templates);
      setArticles(w.articles);
      setHighlights(w.highlights);
      setValues(w.values);
      setThemes(w.themes);
      setSelId((cur) => cur ?? w.articles[0]?.id ?? null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [projectId]);
  useEffect(() => {
    load();
  }, [load]);

  const art = articles.find((a) => a.id === selId) ?? null;
  const template = art ? templates.find((t) => t.id === art.template_id) ?? templates[0] ?? null : null;
  const fields = useMemo(() => template?.fields ?? [], [template]);
  const fieldById = useMemo(() => new Map(fields.map((f) => [f.id, f])), [fields]);
  const artHls = useMemo(() => highlights.filter((h) => h.article_id === selId), [highlights, selId]);
  const artVals = useMemo(() => values.filter((v) => v.article_id === selId), [values, selId]);
  const activeField = (active && fieldById.get(active)) || fields[0] || null;

  // load the selected article's PDF
  useEffect(() => {
    if (!art?.pdf_path) {
      setPdf(null);
      return;
    }
    if (pdf?.path === art.pdf_path) return;
    let live = true;
    setPdf(null);
    setPdfError(null);
    api.pdfData(art.pdf_path).then((data) => live && setPdf({ path: art.pdf_path!, data })).catch((e) => live && setPdfError(e.message));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [art?.pdf_path]);

  useEffect(() => {
    if (!flashId) return;
    const t = setTimeout(() => setFlashId(null), 2200);
    return () => clearTimeout(t);
  }, [flashId]);

  const marks: Mark[] = useMemo(() => artHls.map((h) => {
    const f = fieldById.get(h.field_id);
    return { id: h.id, color: f?.color ?? "#475569", label: f?.label ?? "Other", kind: h.kind, rects: h.rects };
  }), [artHls, fieldById]);
  const pins: PinMark[] = useMemo(() => artVals.filter((v) => v.pin && fieldById.has(v.field_id)).map((v) => {
    const f = fieldById.get(v.field_id)!;
    return { key: v.field_id, color: f.color, label: f.label, pin: v.pin! };
  }), [artVals, fieldById]);

  async function upload(files: File[]) {
    if (!files.length) return;
    setUploading({ done: 0, total: files.length });
    try {
      const added = await api.addPdfs(projectId, templates[0]?.id ?? null, files, (done) => setUploading({ done, total: files.length }));
      setArticles((xs) => [...xs, ...added]);
      setSelId(added[0]?.id ?? selId);
      toast(`${added.length} PDF${added.length > 1 ? "s" : ""} added`);
    } catch (e) {
      toast((e as Error).message, "error");
      load();
    } finally {
      setUploading(null);
    }
  }

  async function attach(f: File) {
    if (!art) return;
    try {
      const saved = await api.attachPdf(art, f);
      setArticles((xs) => xs.map((a) => (a.id === saved.id ? saved : a)));
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  async function patchArticle(id: string, patch: Partial<ExArticle>) {
    setArticles((xs) => xs.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    try {
      await api.updateArticle(id, patch);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function deletePicked() {
    if (!picked?.size) return;
    const list = articles.filter((a) => picked.has(a.id));
    if (!window.confirm(`Delete ${list.length} article${list.length === 1 ? "" : "s"} with their PDFs and highlights? This cannot be undone.`)) return;
    setDeleting(true);
    const gone = new Set<string>();
    for (const a of list) {
      try {
        await api.deleteArticle(a);
        gone.add(a.id);
      } catch (e) {
        toast(`${shortCite(a)}: ${(e as Error).message}`, "error");
      }
    }
    setArticles((xs) => xs.filter((x) => !gone.has(x.id)));
    setHighlights((xs) => xs.filter((x) => !gone.has(x.article_id)));
    setValues((xs) => xs.filter((x) => !gone.has(x.article_id)));
    setSelId((cur) => (cur && gone.has(cur) ? null : cur));
    setPicked(null);
    setDeleting(false);
    if (gone.size) toast(`${gone.size} article${gone.size === 1 ? "" : "s"} deleted`);
  }

  async function onSelectText(sel: { text: string; rects: Rect[]; page: number }) {
    if (!art || !activeField) return;
    try {
      const h = await api.addHighlight({ project_id: projectId, article_id: art.id, field_id: activeField.id, kind: "text", page: sel.page, rects: sel.rects, text: sel.text });
      setHighlights((xs) => [...xs, h]);
      setFlashId(h.id);
      if (art.status === "not_started") patchArticle(art.id, { status: "in_progress" });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function onPin(pin: Pin) {
    if (!art || !pinFor) return;
    const field = pinFor;
    setPinFor(null);
    const prev = artVals.find((v) => v.field_id === field);
    const next: ExValue = { project_id: projectId, article_id: art.id, field_id: field, manual: prev?.manual ?? "", pin };
    setValues((xs) => [...xs.filter((v) => !(v.article_id === art.id && v.field_id === field)), next]);
    try {
      await api.saveValue({ project_id: projectId, article_id: art.id, field_id: field, pin });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function deleteHl(h: ExHighlight) {
    setHighlights((xs) => xs.filter((x) => x.id !== h.id));
    try {
      await api.deleteHighlight(h);
    } catch (e) {
      toast((e as Error).message, "error");
      load();
    }
  }

  async function addThemeTo(h: ExHighlight, name: string) {
    try {
      const t = await api.createTheme({ project_id: projectId, name, color: nextColor(themes), position: themes.length });
      setThemes((ts) => [...ts, t]);
      await setTheme(h, t.id);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function setTheme(h: ExHighlight, themeId: string | null) {
    setHighlights((xs) => xs.map((x) => (x.id === h.id ? { ...x, theme_id: themeId } : x)));
    try {
      await api.updateHighlight(h.id, { theme_id: themeId });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function onArea(area: { rect: Rect; image: Blob }) {
    if (!art || !activeField) return;
    try {
      const h = await api.addAreaHighlight({ project_id: projectId, article_id: art.id, field_id: activeField.id, page: area.rect.p, rects: [area.rect] }, area.image);
      setHighlights((xs) => [...xs, h]);
      if (art.status === "not_started") patchArticle(art.id, { status: "in_progress" });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const onManual = useCallback(async (fieldId: string, manual: string) => {
    if (!selId) return;
    setValues((xs) => {
      const prev = xs.find((v) => v.article_id === selId && v.field_id === fieldId);
      return [...xs.filter((v) => v !== prev), { project_id: projectId, article_id: selId, field_id: fieldId, manual, pin: prev?.pin ?? null }];
    });
    try {
      await api.saveValue({ project_id: projectId, article_id: selId, field_id: fieldId, manual });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }, [projectId, selId]);

  async function saveFields(next: ExField[]) {
    if (!template) return;
    setTemplates((ts) => ts.map((t) => (t.id === template.id ? { ...t, fields: next } : t)));
    try {
      await api.saveTemplateFields(template.id, next);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function saveAsTemplate(name: string) {
    if (!art) return;
    try {
      const t = await api.createTemplate(projectId, name, fields, templates.length);
      setTemplates((ts) => [...ts, t]);
      patchArticle(art.id, { template_id: t.id });
      toast(`Saved as “${name}”`);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  if (error) return <><AppHeader /><Empty title="This project could not be opened">{error}</Empty></>;
  if (!project) return <><AppHeader /><div className="flex flex-1 items-center justify-center"><Spinner /></div></>;

  const banner = pinFor
    ? { text: `Click the spot in the PDF where “${fieldById.get(pinFor)?.label}” comes from.`, color: "#1d4ed8" }
    : !activeField
      ? null
      : areaMode && view === "pdf"
        ? { text: `Area box into “${activeField.label}”: drag a box around a table or figure.`, color: activeField.color }
        : { text: `Highlighting into “${activeField.label}”: select text ${view === "clean" ? "below" : "in the PDF"}.`, color: activeField.color };

  return (
    <div className="flex h-screen flex-col">
      <AppHeader>
        <span className="text-stone-300">/</span>
        <Link href="/extract" className="text-stone-500 hover:text-ink">Extraction</Link>
        <span className="text-stone-300">/</span>
        <span className="truncate font-medium">{project.title}</span>
        <div role="tablist" className="ml-2 flex shrink-0 rounded-lg bg-stone-100 p-0.5 text-xs font-medium">
          {([["read", "Read & extract"], ["summary", "Summary & themes"]] as const).map(([v, l]) => (
            <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={clsx("rounded-md px-2.5 py-1", tab === v ? "bg-white shadow-sm" : "text-stone-500")}>{l}</button>
          ))}
        </div>
      </AppHeader>
      <input ref={fileInput} type="file" accept="application/pdf,.pdf" multiple hidden onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <input
        ref={attachInput}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) attach(f);
        }}
      />

      {tab === "summary" && (
        <SummaryView
          project={project}
          articles={articles}
          templates={templates}
          highlights={highlights}
          values={values}
          themes={themes}
          onOpen={(a, h) => {
            setTab("read");
            setSelId(a.id);
            setPinFor(null);
            if (h) {
              setJump({ page: h.page, y: h.rects[0]?.y ?? 0, key: Date.now() });
              setFlashId(h.id);
            } else {
              setJump({ page: 1, y: 0, key: Date.now() });
            }
          }}
          onSetTheme={setTheme}
          onSummary={async (summary) => {
            setProject((p) => (p ? { ...p, summary } : p));
            try { await api.updateProject(projectId, { summary }); } catch (e) { toast((e as Error).message, "error"); }
          }}
          onAddTheme={async (name, color) => {
            try {
              const t = await api.createTheme({ project_id: projectId, name, color, position: themes.length });
              setThemes((ts) => [...ts, t]);
            } catch (e) { toast((e as Error).message, "error"); }
          }}
          onUpdateTheme={async (t, patch) => {
            setThemes((ts) => ts.map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
            try { await api.updateTheme(t.id, patch); } catch (e) { toast((e as Error).message, "error"); }
          }}
          onDeleteTheme={async (t) => {
            setThemes((ts) => ts.filter((x) => x.id !== t.id));
            setHighlights((xs) => xs.map((h) => (h.theme_id === t.id ? { ...h, theme_id: null } : h)));
            try { await api.deleteTheme(t.id); } catch (e) { toast((e as Error).message, "error"); }
          }}
        />
      )}

      <PdfDropZone
        multiple
        disabled={!!uploading}
        label="Drop PDFs to add them to this project"
        onFiles={upload}
        className={clsx("min-h-0 flex-1", tab === "read" ? "flex" : "hidden")}
      >
        {/* article list (collapsible) */}
        {!listOpen && (
          <aside className="flex w-11 shrink-0 flex-col items-center gap-2 border-r border-stone-200 bg-white py-2.5">
            <button onClick={() => setListOpen(true)} aria-label="Show article list" title="Show article list" className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100">
              <PanelLeftOpen size={17} />
            </button>
            <span className="text-[11px] font-semibold text-stone-500" title={`${articles.length} articles`}>{articles.length}</span>
          </aside>
        )}
        <aside className={clsx("w-64 shrink-0 flex-col border-r border-stone-200 bg-white", listOpen ? "flex" : "hidden")}>
          <div className="flex items-center gap-2 border-b border-stone-200 px-3 py-2.5">
            <button onClick={() => setListOpen(false)} aria-label="Hide article list" title="Hide article list" className="-ml-1 rounded-md p-1 text-stone-500 hover:bg-stone-100">
              <PanelLeftClose size={16} />
            </button>
            <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">Articles ({articles.length})</span>
            {articles.length > 0 && !picked && (
              <Button size="sm" variant="ghost" className="ml-auto px-1.5" onClick={() => setPicked(new Set())} title="Select several articles"><CheckSquare size={13} /> Select</Button>
            )}
            <Button size="sm" variant="primary" className={picked || !articles.length ? "ml-auto" : ""} disabled={!!uploading} onClick={() => fileInput.current?.click()}>
              {uploading ? <><Spinner /> {uploading.done}/{uploading.total}</> : <><FileUp size={13} /> Add PDFs</>}
            </Button>
          </div>
          {picked && (
            <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50 px-3 py-2 text-xs">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={picked.size === articles.length && articles.length > 0}
                  ref={(el) => { if (el) el.indeterminate = picked.size > 0 && picked.size < articles.length; }}
                  onChange={(e) => setPicked(e.target.checked ? new Set(articles.map((a) => a.id)) : new Set())}
                />
                All
              </label>
              <span className="text-stone-500">{picked.size} selected</span>
              <Button size="sm" variant="danger" className="ml-auto" disabled={!picked.size || deleting} onClick={deletePicked}>
                {deleting ? <Spinner /> : <Trash2 size={12} />} Delete
              </Button>
              <Button size="sm" variant="ghost" disabled={deleting} onClick={() => setPicked(null)}>Cancel</Button>
            </div>
          )}
          <ul className="scroll-thin min-h-0 flex-1 space-y-1 overflow-auto p-2">
            {articles.map((a) => {
              const n = highlights.filter((h) => h.article_id === a.id).length;
              return (
                <li key={a.id} className="flex items-start gap-1.5">
                  {picked && (
                    <input
                      type="checkbox"
                      aria-label={`Select ${shortCite(a)}`}
                      className="mt-3 ml-1 shrink-0"
                      checked={picked.has(a.id)}
                      onChange={(e) => setPicked((cur) => { const n = new Set(cur ?? []); if (e.target.checked) n.add(a.id); else n.delete(a.id); return n; })}
                    />
                  )}
                  <button
                    onClick={() => {
                      if (picked) {
                        setPicked((cur) => { const n = new Set(cur ?? []); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; });
                        return;
                      }
                      setSelId(a.id);
                      setPinFor(null);
                    }}
                    className={clsx("min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-left", picked ? (picked.has(a.id) ? "border-rose-300 bg-rose-50" : "border-transparent hover:bg-stone-50") : a.id === selId ? "border-brand-500 bg-brand-50" : "border-transparent hover:bg-stone-50")}
                  >
                    <span className="block text-[13px] font-semibold">{shortCite(a)}</span>
                    <span className="line-clamp-2 text-xs text-stone-500">{a.title}</span>
                    <span className="mt-1 flex items-center gap-1.5 text-[11px] text-stone-600">
                      <span className={clsx("h-1.5 w-1.5 rounded-full", STATUS_DOT[a.status])} /> {STATUS_LABEL[a.status]} · {n} highlight{n === 1 ? "" : "s"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {!art ? (
          <div className="flex-1">
            <Empty title="Add your first PDFs" action={<Button variant="primary" onClick={() => fileInput.current?.click()}><FileUp size={14} /> Add PDFs</Button>}>
              Upload or drag in the articles you want to read. Title, authors and year are read from each PDF; you can fix them afterwards.
            </Empty>
          </div>
        ) : (
          <>
            {/* reader */}
            <section className="flex min-w-0 flex-1 flex-col">
              <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold" title={art.title}>{art.title}</p>
                  <p className="truncate text-xs text-stone-500">{[art.authors.slice(0, 4).join(", ") + (art.authors.length > 4 ? " et al." : ""), art.journal, art.year].filter(Boolean).join(" · ")}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setEditing(art)} aria-label="Edit article details"><Pencil size={13} /> Details</Button>
                <select
                  aria-label="Status"
                  value={art.status}
                  onChange={(e) => patchArticle(art.id, { status: e.target.value as ExStatus })}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs"
                >
                  {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <div role="group" aria-label="View" className="flex rounded-lg bg-stone-100 p-0.5 text-xs font-medium">
                  {([["pdf", "Original PDF"], ["clean", "Clean text"]] as const).map(([v, l]) => (
                    <button key={v} onClick={() => { setView(v); if (v === "clean") setAreaMode(false); }} className={clsx("rounded-md px-2.5 py-1", view === v ? "bg-white shadow-sm" : "text-stone-500")}>{l}</button>
                  ))}
                </div>
                <div role="group" aria-label="Highlight with" className="flex rounded-lg bg-stone-100 p-0.5 text-xs font-medium">
                  <button onClick={() => setAreaMode(false)} className={clsx("rounded-md px-2.5 py-1", !areaMode ? "bg-white shadow-sm" : "text-stone-500")}>Select text</button>
                  <button onClick={() => { setAreaMode(true); setView("pdf"); setPinFor(null); }} className={clsx("rounded-md px-2.5 py-1", areaMode ? "bg-white shadow-sm" : "text-stone-500")}>Area box</button>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" aria-label="Zoom out" onClick={() => setZoom(ZOOMS[Math.max(0, ZOOMS.indexOf(zoom) - 1)])}><Minus size={13} /></Button>
                  <span className="w-11 text-center text-xs">{Math.round(zoom * 100)}%</span>
                  <Button size="sm" aria-label="Zoom in" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + 1)])}><Plus size={13} /></Button>
                </div>
                {banner && (
                  <div className="flex w-full items-center gap-2 rounded-lg bg-stone-50 px-2.5 py-1.5 text-xs text-stone-700">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: banner.color }} />
                    {banner.text}
                    {pinFor && <button className="ml-auto underline" onClick={() => setPinFor(null)}>Cancel</button>}
                  </div>
                )}
              </div>
              <div className="min-h-0 flex-1">
                {!art.pdf_path ? (
                  <PdfDropZone className="h-full" label="Drop PDF to attach it to this article" onFiles={([f]) => attach(f)}>
                    <Empty title="No PDF for this article" action={<Button variant="primary" onClick={() => attachInput.current?.click()}>Attach PDF</Button>}>
                      Or drag a PDF here.
                    </Empty>
                  </PdfDropZone>
                ) : pdfError ? (
                  <Empty title="The PDF could not be loaded">{pdfError}</Empty>
                ) : !pdf ? (
                  <div className="flex h-full items-center justify-center"><Spinner /></div>
                ) : (
                  <PdfReader
                    ref={reader}
                    data={pdf.data}
                    scale={zoom}
                    view={view}
                    marks={marks}
                    pins={pins}
                    flashId={flashId}
                    mode={pinFor ? "pin" : areaMode ? "area" : "text"}
                    activeColor={activeField?.color ?? "#1d4ed8"}
                    onSelectText={onSelectText}
                    onPin={onPin}
                    onArea={onArea}
                    jump={jump}
                    onDeleteMark={(id) => { const h = highlights.find((x) => x.id === id); if (h) deleteHl(h); }}
                  />
                )}
              </div>
            </section>

            {/* form */}
            <aside className="w-[400px] shrink-0 border-l border-stone-200 bg-stone-50">
              <FormPanel
                article={art}
                templates={templates}
                template={template}
                highlights={artHls}
                values={artVals}
                active={activeField?.id ?? null}
                pinFor={pinFor}
                nextColor={nextColor(fields)}
                themes={themes}
                onSetTheme={setTheme}
                onNewTheme={addThemeTo}
                onActivate={(id) => { setActive(id); setPinFor(null); }}
                onPickTemplate={(id) => patchArticle(art.id, { template_id: id })}
                onSaveFields={saveFields}
                onSaveAsTemplate={saveAsTemplate}
                onJump={(h) => { reader.current?.goTo(h.page, h.rects[0]?.y ?? 0); setFlashId(h.id); }}
                onJumpPin={(fid) => { const v = artVals.find((x) => x.field_id === fid); if (v?.pin) reader.current?.goTo(v.pin.p, v.pin.y); }}
                onNote={async (h, note) => {
                  setHighlights((xs) => xs.map((x) => (x.id === h.id ? { ...x, note } : x)));
                  try { await api.updateHighlight(h.id, { note }); } catch (e) { toast((e as Error).message, "error"); }
                }}
                onDeleteHighlight={deleteHl}
                onManual={onManual}
                onPinMode={(f) => { setPinFor(f); if (f) { setView("pdf"); setAreaMode(false); } }}
                onClearPin={async (fid) => {
                  setValues((xs) => xs.map((v) => (v.article_id === art.id && v.field_id === fid ? { ...v, pin: null } : v)));
                  try { await api.saveValue({ project_id: projectId, article_id: art.id, field_id: fid, pin: null }); } catch (e) { toast((e as Error).message, "error"); }
                }}
              />
            </aside>
          </>
        )}
      </PdfDropZone>

      <ArticleDetails
        article={editing}
        onClose={() => setEditing(null)}
        onSave={(patch) => { if (editing) patchArticle(editing.id, patch); setEditing(null); }}
        onDelete={async () => {
          if (!editing) return;
          const a = editing;
          setEditing(null);
          try {
            await api.deleteArticle(a);
            setArticles((xs) => xs.filter((x) => x.id !== a.id));
            setHighlights((xs) => xs.filter((x) => x.article_id !== a.id));
            setSelId((cur) => (cur === a.id ? null : cur));
          } catch (e) {
            toast((e as Error).message, "error");
          }
        }}
        onReplacePdf={() => attachInput.current?.click()}
      />
    </div>
  );
}

function ArticleDetails({ article, onClose, onSave, onDelete, onReplacePdf }: {
  article: ExArticle | null; onClose: () => void; onSave: (p: Partial<ExArticle>) => void; onDelete: () => void; onReplacePdf: () => void;
}) {
  const [title, setTitle] = useState("");
  const [authors, setAuthors] = useState("");
  const [journal, setJournal] = useState("");
  const [year, setYear] = useState("");
  const [doi, setDoi] = useState("");
  useEffect(() => {
    if (!article) return;
    setTitle(article.title);
    setAuthors(article.authors.join("\n"));
    setJournal(article.journal);
    setYear(article.year ? String(article.year) : "");
    setDoi(article.doi);
  }, [article]);
  return (
    <Modal
      open={!!article}
      onClose={onClose}
      title="Article details"
      footer={
        <>
          <Button variant="danger" className="mr-auto" onClick={() => window.confirm("Delete this article, its PDF and all its highlights?") && onDelete()}><Trash2 size={13} /> Delete article</Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => onSave({ title: title.trim(), authors: authors.split("\n").map((s) => s.trim()).filter(Boolean), journal: journal.trim(), year: Number(year) || null, doi: doi.trim() })}>Save</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div><Label>Title</Label><Textarea rows={2} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><Label>Authors (one per line, e.g. Pratiwi D)</Label><Textarea rows={4} value={authors} onChange={(e) => setAuthors(e.target.value)} /></div>
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2"><Label>Journal</Label><Input value={journal} onChange={(e) => setJournal(e.target.value)} /></div>
          <div><Label>Year</Label><Input inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} /></div>
        </div>
        <div><Label>DOI</Label><Input value={doi} onChange={(e) => setDoi(e.target.value)} /></div>
        <div className="flex items-center gap-2 text-xs text-stone-500">
          <span className="truncate">{article?.pdf_name ?? "No PDF"}</span>
          <Button size="sm" onClick={() => { onClose(); onReplacePdf(); }}>{article?.pdf_path ? "Replace PDF" : "Attach PDF"}</Button>
        </div>
      </div>
    </Modal>
  );
}

export default function ExtractWorkspacePage() {
  return (
    <RequireAuth>
      <Workspace />
    </RequireAuth>
  );
}
