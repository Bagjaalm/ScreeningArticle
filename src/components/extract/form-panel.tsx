"use client";
import { Check, MapPin, MoreHorizontal, Plus, StickyNote, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { imageUrl } from "@/lib/extract/api";
import { tintOf, type ExArticle, type ExField, type ExHighlight, type ExTemplate, type ExTheme, type ExValue } from "@/lib/extract/model";
import { Popover } from "../popover";
import { Button, Input, clsx } from "../ui";

interface Props {
  article: ExArticle;
  templates: ExTemplate[];
  template: ExTemplate | null;
  highlights: ExHighlight[];
  values: ExValue[];
  active: string | null;
  pinFor: string | null;
  onActivate: (fieldId: string) => void;
  onPickTemplate: (templateId: string) => void;
  onSaveFields: (fields: ExField[]) => void;
  onSaveAsTemplate: (name: string) => void;
  onJump: (h: ExHighlight) => void;
  onJumpPin: (fieldId: string) => void;
  onNote: (h: ExHighlight, note: string) => void | Promise<void>;
  onDeleteHighlight: (h: ExHighlight) => void;
  onManual: (fieldId: string, text: string) => void | Promise<void>;
  onPinMode: (fieldId: string | null) => void;
  onClearPin: (fieldId: string) => void;
  nextColor: string;
  themes: ExTheme[];
  onSetTheme: (h: ExHighlight, themeId: string | null) => void;
  onNewTheme: (h: ExHighlight, name: string) => void | Promise<void>;
}

export function FormPanel(props: Props) {
  const { article, templates, template, highlights, values, active, onActivate, onPickTemplate, onSaveFields, onSaveAsTemplate, nextColor } = props;
  const fields = template?.fields ?? [];
  const known = new Set(fields.map((f) => f.id));
  const orphans = highlights.filter((h) => !known.has(h.field_id));
  const [newName, setNewName] = useState("");
  const [tmplName, setTmplName] = useState("");

  function addField() {
    const label = newName.trim();
    if (!label) return;
    const id = Math.random().toString(36).slice(2, 10);
    onSaveFields([...fields, { id, label, color: nextColor }]);
    setNewName("");
    onActivate(id);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 border-b border-stone-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold">Extraction form</h2>
          <Popover
            align="right"
            trigger={(_, toggle) => <Button size="sm" variant="ghost" className="ml-auto" onClick={toggle}>Save as template</Button>}
          >
            {(close) => (
              <div className="space-y-2 p-1">
                <p className="text-xs text-stone-500">Save these boxes as a new template you can pick for other articles.</p>
                <Input value={tmplName} onChange={(e) => setTmplName(e.target.value)} placeholder="Template name" />
                <Button size="sm" variant="primary" disabled={!tmplName.trim()} onClick={() => { onSaveAsTemplate(tmplName.trim()); setTmplName(""); close(); }}>Save</Button>
              </div>
            )}
          </Popover>
        </div>
        <label className="flex items-center gap-2 text-xs text-stone-600">
          Template
          <select
            value={template?.id ?? ""}
            onChange={(e) => onPickTemplate(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm"
          >
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
        <p className="text-xs leading-relaxed text-stone-500">Click a box name, then select text in the PDF: it is highlighted in that colour and filed in the box. Or just type in the box.</p>
      </div>

      <div className="scroll-thin min-h-0 flex-1 space-y-2.5 overflow-auto px-3 py-3">
        {fields.map((f) => (
          <FieldCard
            key={f.id}
            {...props}
            field={f}
            isActive={active === f.id}
            hls={highlights.filter((h) => h.field_id === f.id)}
            value={values.find((v) => v.field_id === f.id)}
            onActivate={() => onActivate(f.id)}
            onRename={(label) => onSaveFields(fields.map((x) => (x.id === f.id ? { ...x, label } : x)))}
            onRemove={() => onSaveFields(fields.filter((x) => x.id !== f.id))}
            onToggleFindings={() => onSaveFields(fields.map((x) => (x.id === f.id ? { ...x, findings: !x.findings } : x)))}
            templateName={template?.name ?? ""}
          />
        ))}

        <div className="rounded-xl border border-dashed border-stone-300 p-3">
          <label className="mb-1.5 block text-xs font-semibold text-stone-600" htmlFor="new-box">Add your own box</label>
          <div className="flex gap-2">
            <Input id="new-box" value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addField()} placeholder="e.g. Side effects, Cost, Theory" />
            <Button variant="primary" onClick={addField} disabled={!newName.trim()}><Plus size={14} /> Add</Button>
          </div>
          {template && <p className="mt-1.5 text-[11px] text-stone-500">Added to the “{template.name}” template, so every article using it gets the box.</p>}
        </div>

        {orphans.length > 0 && (
          <div className="rounded-xl border border-stone-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold text-stone-600">Highlights from boxes not in this template</p>
            <div className="space-y-2">
              {orphans.map((h) => <HighlightItem key={h.id} h={h} color="#475569" withNote={false} {...props} />)}
            </div>
          </div>
        )}
        <p className="px-1 pb-2 text-[11px] text-stone-400">{article.pdf_name}</p>
      </div>
    </div>
  );
}

function FieldCard(p: Props & {
  field: ExField; isActive: boolean; hls: ExHighlight[]; value?: ExValue; templateName: string;
  onActivate: () => void; onRename: (label: string) => void; onRemove: () => void; onToggleFindings: () => void;
}) {
  const { field: f, isActive, hls, value, pinFor } = p;
  const [renaming, setRenaming] = useState(false);
  const [label, setLabel] = useState(f.label);
  const pinned = value?.pin;
  return (
    <div className={clsx("rounded-xl border bg-white p-3 transition-colors", isActive ? "shadow-sm" : "border-stone-200")} style={isActive ? { borderColor: f.color } : undefined}>
      <div className="flex items-center gap-2">
        {renaming ? (
          <form className="flex flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); if (label.trim()) p.onRename(label.trim()); setRenaming(false); }}>
            <Input autoFocus value={label} onChange={(e) => setLabel(e.target.value)} className="py-1" />
            <Button size="sm" type="submit" aria-label="Save name"><Check size={13} /></Button>
          </form>
        ) : (
          <button onClick={p.onActivate} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <span className="h-3.5 w-3.5 shrink-0 rounded" style={{ background: f.color }} />
            <span className="truncate font-semibold">{f.label}</span>
            <span
              className="ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
              style={isActive ? { background: f.color, color: "#fff" } : { background: "#eef0f3", color: "#3e4751" }}
            >
              {isActive ? "Highlighting" : hls.length ? `${hls.length} highlight${hls.length > 1 ? "s" : ""}` : "Click to highlight"}
            </span>
          </button>
        )}
        <Popover align="right" trigger={(_, toggle) => <button onClick={toggle} aria-label={`Options for ${f.label}`} className="rounded p-1 text-stone-500 hover:bg-stone-100"><MoreHorizontal size={15} /></button>}>
          {(close) => (
            <div className="flex flex-col text-sm">
              <button className="rounded-lg px-2 py-1.5 text-left hover:bg-stone-100" onClick={() => { setLabel(f.label); setRenaming(true); close(); }}>Rename box</button>
              <button className="rounded-lg px-2 py-1.5 text-left hover:bg-stone-100" onClick={() => { p.onToggleFindings(); close(); }}>
                {f.findings ? "Stop counting all as findings" : "Count all highlights as findings"}
              </button>
              <button
                className="rounded-lg px-2 py-1.5 text-left text-rose-700 hover:bg-rose-50"
                onClick={() => {
                  close();
                  if (window.confirm(`Remove “${f.label}” from the “${p.templateName}” template? Its highlights are kept and listed at the bottom.`)) p.onRemove();
                }}
              >
                Remove box from template
              </button>
            </div>
          )}
        </Popover>
      </div>

      {hls.length > 0 && (
        <div className="mt-2 space-y-2">
          {hls.map((h) => <HighlightItem key={h.id} h={h} color={f.color} withNote={!!f.findings} {...p} />)}
        </div>
      )}

      <ManualBox initial={value?.manual ?? ""} label={f.label} onSave={(t) => p.onManual(f.id, t)} />

      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <button
          onClick={() => p.onPinMode(pinFor === f.id ? null : f.id)}
          className={clsx("inline-flex items-center gap-1 rounded-md border border-dashed px-2 py-1 text-[11.5px]", pinFor === f.id ? "border-brand-600 bg-brand-50 text-brand-700" : "border-stone-300 text-stone-600 hover:bg-stone-50")}
        >
          <MapPin size={12} /> {pinFor === f.id ? "Click the spot in the PDF… (cancel)" : pinned ? "Move source pin" : "Mark source of typed text"}
        </button>
        {pinned && (
          <span className="inline-flex items-center gap-1">
            <button onClick={() => p.onJumpPin(f.id)} className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[11.5px] text-indigo-900">Source: page {pinned.p}</button>
            <button onClick={() => p.onClearPin(f.id)} aria-label="Remove source pin" className="rounded p-1 text-stone-400 hover:text-stone-700"><X size={12} /></button>
          </span>
        )}
      </div>
    </div>
  );
}

function HighlightItem({ h, color, withNote, onJump, onNote, onDeleteHighlight, themes, onSetTheme, onNewTheme }: Props & { h: ExHighlight; color: string; withNote: boolean }) {
  const [note, setNote] = useState(h.note);
  useEffect(() => setNote(h.note), [h.note]);
  const isFinding = withNote || !!h.theme_id;
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteState, setNoteState] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveNote = async (text: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (text === h.note) return;
    setNoteState("saving");
    await onNote(h, text);
    setNoteState("saved");
    setTimeout(() => setNoteState("idle"), 2000);
  };
  const showNote = isFinding || h.kind === "area" || noteOpen || !!h.note;
  const [newTheme, setNewTheme] = useState<string | null>(null);
  function createTheme() {
    const name = (newTheme ?? "").trim();
    setNewTheme(null);
    if (name) onNewTheme(h, name);
  }
  return (
    <div className="rounded-lg px-2.5 py-2" style={{ background: tintOf(color) }}>
      {h.kind === "area" && h.image_path ? (
        <AreaThumb path={h.image_path} />
      ) : (
        <p className="line-clamp-4 font-serif text-[12.5px] leading-relaxed text-ink">“{h.text}”</p>
      )}
      {showNote && (
        <div className="relative mt-1.5">
          <textarea
            rows={note.length > 60 ? 3 : 1}
            autoFocus={noteOpen && !h.note}
            aria-label={h.kind === "area" ? "What this area shows" : "Your note"}
            value={note}
            onChange={(e) => {
              const v = e.target.value;
              setNote(v);
              if (timer.current) clearTimeout(timer.current);
              timer.current = setTimeout(() => saveNote(v), 800);
            }}
            onBlur={() => { saveNote(note); if (!note.trim()) setNoteOpen(false); }}
            placeholder={h.kind === "area" ? "What does it show? Type the numbers you need" : isFinding ? "Your note / summary in your own words (optional)" : "Your note about this highlight"}
            className="block w-full resize-y rounded-md border border-stone-300 bg-white px-2 py-1 text-[12.5px] outline-none focus:border-brand-500"
          />
          {noteState !== "idle" && (
            <span className="absolute -top-4 right-0 text-[10.5px] text-stone-500">{noteState === "saving" ? "Saving…" : "✓ Saved"}</span>
          )}
        </div>
      )}
      <div className="mt-1.5 flex items-center gap-2">
        <button onClick={() => onJump(h)} className="rounded border border-indigo-200 bg-white px-1.5 py-0.5 text-[11px] text-indigo-900">Page {h.page}</button>
        {!showNote && (
          <button onClick={() => setNoteOpen(true)} className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-1.5 py-0.5 text-[11px] text-stone-600 hover:bg-stone-50">
            <StickyNote size={11} /> Note
          </button>
        )}
        {newTheme !== null ? (
          <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); createTheme(); }}>
            <input
              autoFocus
              aria-label="New theme name"
              value={newTheme}
              onChange={(e) => setNewTheme(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setNewTheme(null)}
              placeholder="New theme name"
              className="w-32 rounded border border-brand-500 bg-white px-1.5 py-0.5 text-[11px] outline-none"
            />
            <button type="submit" aria-label="Create theme" className="rounded p-0.5 text-brand-700 hover:bg-white/70"><Check size={12} /></button>
            <button type="button" onClick={() => setNewTheme(null)} aria-label="Cancel" className="rounded p-0.5 text-stone-500 hover:bg-white/70"><X size={12} /></button>
          </form>
        ) : (
          <select
            aria-label="Theme"
            title={withNote ? "Theme" : "Pick a theme to add this highlight to Findings by theme"}
            value={h.theme_id ?? ""}
            onChange={(e) => (e.target.value === "__new" ? setNewTheme("") : onSetTheme(h, e.target.value || null))}
            className="max-w-40 rounded border border-stone-300 bg-white px-1 py-0.5 text-[11px] text-stone-700"
          >
            <option value="">{withNote ? "No theme yet" : "Add to a theme…"}</option>
            {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="__new">+ New theme…</option>
          </select>
        )}
        <button onClick={() => onDeleteHighlight(h)} aria-label="Delete highlight" className="ml-auto rounded p-1 text-stone-500 hover:bg-white/70 hover:text-rose-700"><Trash2 size={12} /></button>
      </div>
    </div>
  );
}

function ManualBox({ initial, label, onSave }: { initial: string; label: string; onSave: (t: string) => void | Promise<void> }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<"idle" | "typing" | "saving" | "saved">("idle");
  const saved = useRef(initial);
  useEffect(() => {
    setText(initial);
    saved.current = initial;
  }, [initial]);
  useEffect(() => {
    if (text === saved.current) return;
    setState("typing");
    const t = setTimeout(async () => {
      saved.current = text;
      setState("saving");
      await onSave(text);
      setState("saved");
    }, 800);
    return () => clearTimeout(t);
  }, [text, onSave]);
  useEffect(() => {
    if (state !== "saved") return;
    const t = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(t);
  }, [state]);
  return (
    <div className="mt-2">
      <textarea
        aria-label={`${label}, typed by hand`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={text ? 2 : 1}
        placeholder="Type here if you prefer, or if the PDF text is messy… (saves by itself)"
        className="w-full resize-y rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-[13px] leading-snug outline-none focus:border-brand-500"
      />
      <p aria-live="polite" className={clsx("h-3.5 text-[11px]", state === "saved" ? "text-emerald-700" : "text-stone-400")}>
        {state === "typing" ? "Typing…" : state === "saving" ? "Saving…" : state === "saved" ? "✓ Saved" : ""}
      </p>
    </div>
  );
}

function AreaThumb({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    imageUrl(path).then((u) => live && setUrl(u)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [path]);
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Area cut from the PDF" className="max-h-48 w-full rounded border border-white/60 bg-white object-contain" /></a>
  ) : (
    <div className="h-16 animate-pulse rounded bg-white/60" />
  );
}
