"use client";
import { BookOpen, MoreHorizontal, Plus, Quote, Search } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { PALETTE, shortCite, tintOf, type ExArticle, type ExHighlight, type ExProject, type ExTemplate, type ExTheme, type ExValue } from "@/lib/extract/model";
import { Charts, CompareTable, RelationMap, ThemeBoard } from "./insights";
import { SynthesisView } from "./synthesis";
import { numberArticles, parseSummary, vancouver } from "@/lib/extract/summary";
import { Popover } from "../popover";
import { Button, Input, clsx } from "../ui";

interface Props {
  project: ExProject;
  articles: ExArticle[];
  templates: ExTemplate[];
  highlights: ExHighlight[];
  values: ExValue[];
  themes: ExTheme[];
  onOpen: (article: ExArticle, h?: ExHighlight) => void;
  onSetTheme: (h: ExHighlight, themeId: string | null) => void;
  onSummary: (text: string) => void;
  onAddTheme: (name: string, color: string) => void;
  onUpdateTheme: (t: ExTheme, patch: Partial<Pick<ExTheme, "name" | "color" | "description">>) => void;
  onDeleteTheme: (t: ExTheme) => void;
}

/** Highlights filed in a "findings" box of their article's template, plus any other highlight given a theme. */
export function findingsOf(articles: ExArticle[], templates: ExTemplate[], highlights: ExHighlight[]) {
  const boxes = new Map<string, Set<string>>();
  for (const a of articles) {
    const t = templates.find((x) => x.id === a.template_id) ?? templates[0];
    boxes.set(a.id, new Set((t?.fields ?? []).filter((f) => f.findings).map((f) => f.id)));
  }
  return highlights.filter((h) => !!h.theme_id || boxes.get(h.article_id)?.has(h.field_id));
}

export function SummaryView(p: Props) {
  const { project, articles, templates, highlights, themes } = p;
  const findings = useMemo(() => findingsOf(articles, templates, highlights), [articles, templates, highlights]);
  const [text, setText] = useState(project.summary);
  const [editing, setEditing] = useState(!project.summary);
  const [filter, setFilter] = useState<string>("all");
  const [sub, setSub] = useState<"summary" | "synthesis" | "board" | "map" | "compare" | "charts">("summary");
  const [newTheme, setNewTheme] = useState("");
  const area = useRef<HTMLTextAreaElement>(null);
  const saved = useRef(project.summary);

  // save what was typed if the tab is left before the autosave fires
  const latest = useRef({ text, onSummary: p.onSummary });
  useEffect(() => {
    latest.current = { text, onSummary: p.onSummary };
  });
  useEffect(() => () => {
    if (latest.current.text !== saved.current) latest.current.onSummary(latest.current.text);
  }, []);

  useEffect(() => {
    if (text === saved.current) return;
    const t = setTimeout(() => {
      saved.current = text;
      p.onSummary(text);
    }, 800);
    return () => clearTimeout(t);
  }, [text, p]);

  const artById = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const hlById = useMemo(() => new Map(highlights.map((h) => [h.id, h])), [highlights]);
  const { num, order, cited } = useMemo(() => numberArticles(text, highlights, articles), [text, highlights, articles]);

  function insertCite(token: string) {
    const el = area.current;
    const at = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const next = text.slice(0, at) + token + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  }

  function open(ref: "h" | "a", id: string) {
    if (ref === "h") {
      const h = hlById.get(id);
      const a = h && artById.get(h.article_id);
      if (a && h) p.onOpen(a, h);
    } else {
      const a = artById.get(id);
      if (a) p.onOpen(a);
    }
  }

  const completed = articles.filter((a) => a.status === "completed").length;
  const grouped = findings.filter((f) => f.theme_id).length;
  const groups = [...themes.map((t) => ({ theme: t as ExTheme | null, id: t.id, name: t.name, color: t.color })), { theme: null, id: "none", name: "Not grouped yet", color: "#52606d" }];
  const shownGroups = groups.filter((g) => (filter === "all" || filter === g.id) && (g.theme || findings.some((f) => !f.theme_id)));

  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-auto">
      <div className="mx-auto max-w-6xl space-y-5 px-5 py-6">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            [articles.length, "articles"],
            [completed, "completed"],
            [findings.length, "findings highlighted"],
            [`${grouped}/${findings.length}`, "findings in a theme"],
          ].map(([n, l]) => (
            <div key={l as string} className="rounded-xl border border-stone-200 bg-white px-4 py-3">
              <div className="text-2xl font-semibold">{n}</div>
              <div className="text-xs text-stone-500">{l}</div>
            </div>
          ))}
        </div>

        <div role="tablist" aria-label="Views" className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1 text-[13px] font-medium">
          {([["summary", "Summary & themes"], ["synthesis", "Synthesis by theme"], ["board", "Theme board"], ["map", "Relationship map"], ["compare", "Compare studies"], ["charts", "Charts"]] as const).map(([v, l]) => (
            <button key={v} role="tab" aria-selected={sub === v} onClick={() => setSub(v)} className={clsx("rounded-lg px-3 py-1.5", sub === v ? "bg-white shadow-sm" : "text-stone-500 hover:text-ink")}>{l}</button>
          ))}
        </div>

        {sub === "synthesis" && (
          <SynthesisView project={project} articles={articles} templates={templates} themes={themes} findings={findings} num={num} onOpen={p.onOpen} onUpdateTheme={p.onUpdateTheme} />
        )}

        {sub !== "summary" && sub !== "synthesis" && (() => {
          const ip = { articles, templates, highlights, values: p.values, themes, findings, num, onOpen: p.onOpen, onSetTheme: p.onSetTheme };
          return sub === "board" ? <ThemeBoard {...ip} /> : sub === "map" ? <RelationMap {...ip} /> : sub === "compare" ? <CompareTable {...ip} /> : <Charts {...ip} />;
        })()}

        {sub === "summary" && <>
        {/* summary */}
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Summary</h2>
            <span className="text-xs text-stone-500">Vancouver citations: click a number to open its source.</span>
            <div className="ml-auto flex items-center gap-2">
              {editing && <CitePicker findings={findings} articles={articles} artById={artById} onPick={insertCite} />}
              <div className="flex rounded-lg bg-stone-100 p-0.5 text-xs font-medium">
                <button onClick={() => setEditing(true)} className={clsx("rounded-md px-2.5 py-1", editing ? "bg-white shadow-sm" : "text-stone-500")}>Write</button>
                <button onClick={() => setEditing(false)} className={clsx("rounded-md px-2.5 py-1", !editing ? "bg-white shadow-sm" : "text-stone-500")}>Preview</button>
              </div>
            </div>
          </div>
          {editing ? (
            <>
              <textarea
                ref={area}
                aria-label="Summary"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={10}
                placeholder="Write your summary here. Put the cursor where a source belongs and press “Insert citation”: it becomes a number like [1] in the preview."
                className="w-full resize-y rounded-lg border border-stone-300 px-3 py-2 font-serif text-[15px] leading-relaxed outline-none focus:border-brand-500"
              />
              <p className="mt-1 text-[11px] text-stone-500">Citations look like [[h:…]] while you write; leave them as they are. Saved automatically.</p>
            </>
          ) : !text.trim() ? (
            <p className="text-stone-500">Nothing written yet. Switch to Write to start your summary.</p>
          ) : (
            <div className="whitespace-pre-wrap font-serif text-[15px] leading-relaxed">
              {parseSummary(text).map((piece, i) => {
                if (piece.kind === "text") return <Fragment key={i}>{piece.text}</Fragment>;
                const a = piece.ref === "a" ? artById.get(piece.id) : artById.get(hlById.get(piece.id)?.article_id ?? "");
                if (!a) return <span key={i} className="text-stone-400" title="This source was deleted">[?]</span>;
                const h = piece.ref === "h" ? hlById.get(piece.id) : undefined;
                return (
                  <button
                    key={i}
                    onClick={() => open(piece.ref, piece.id)}
                    title={`${shortCite(a)}${h ? ` · page ${h.page}: “${h.note || h.text}”` : ""}`}
                    className="mx-px align-super font-sans text-[11px] font-semibold text-blue-700 underline decoration-blue-300 hover:text-blue-900"
                  >
                    [{num.get(a.id)}]
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-5 border-t border-stone-100 pt-3">
            <h3 className="mb-2 text-xs font-semibold text-stone-600">References</h3>
            {cited === 0 && <p className="mb-2 text-xs text-stone-500">No citations in the summary yet. Numbers follow the order of first citation.</p>}
            <ol className="space-y-1">
              {order.map((id, i) => {
                const a = artById.get(id)!;
                return (
                  <li key={id} className={clsx("flex gap-2 text-[13px] leading-snug", i >= cited && "text-stone-400")}>
                    <button onClick={() => p.onOpen(a)} className="shrink-0 font-semibold text-blue-700 hover:underline">[{i + 1}]</button>
                    <span>{vancouver(a)}{i >= cited && <em className="ml-1 not-italic">(not cited yet)</em>}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* themes */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="mr-2 text-base font-semibold">Findings by theme</h2>
            {[{ id: "all", name: "All", color: "#1d2528" }, ...groups].map((g) => (
              <button
                key={g.id}
                onClick={() => setFilter(g.id)}
                className="rounded-full border px-3 py-1 text-xs font-semibold"
                style={filter === g.id ? { background: g.color, borderColor: g.color, color: "#fff" } : { borderColor: "#d6d3d1", color: g.color }}
              >
                {g.name}
              </button>
            ))}
            <form
              className="ml-auto flex gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newTheme.trim()) return;
                p.onAddTheme(newTheme.trim(), PALETTE[themes.length % PALETTE.length].c);
                setNewTheme("");
              }}
            >
              <Input value={newTheme} onChange={(e) => setNewTheme(e.target.value)} placeholder="New theme, e.g. Barriers" className="w-52 py-1.5" />
              <Button type="submit" variant="primary" disabled={!newTheme.trim()}><Plus size={14} /> Add</Button>
            </form>
          </div>
          {!findings.length ? (
            <div className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-stone-500">
              Findings appear here once you highlight text into a “Main findings” box, or give a highlight from any other box a theme in the form.
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {shownGroups.map((g) => {
                const items = findings.filter((f) => (g.theme ? f.theme_id === g.theme.id : !f.theme_id));
                const nArt = new Set(items.map((f) => f.article_id)).size;
                return (
                  <div key={g.id} className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                    <div className="h-1.5" style={{ background: g.color }} />
                    <div className="flex items-center gap-2 px-4 pb-1 pt-3">
                      <h3 className="font-semibold" style={{ color: g.color }}>{g.name}</h3>
                      <span className="ml-auto text-xs text-stone-500">{items.length} finding{items.length === 1 ? "" : "s"} · {nArt} article{nArt === 1 ? "" : "s"}</span>
                      {g.theme && <ThemeMenu theme={g.theme} onUpdate={p.onUpdateTheme} onDelete={p.onDeleteTheme} />}
                    </div>
                    {g.theme && <ThemeDescription theme={g.theme} onSave={(d) => p.onUpdateTheme(g.theme!, { description: d })} />}
                    <ul className="space-y-2 px-4 pb-4 pt-1">
                      {items.map((f) => {
                        const a = artById.get(f.article_id)!;
                        return (
                          <li key={f.id} className="border-t border-stone-100 pt-2">
                            <p className="text-[13px] leading-relaxed">
                              {f.note || `“${f.text}”`}
                              <button onClick={() => p.onOpen(a, f)} title={`${shortCite(a)} · page ${f.page}`} className="ml-1 align-super text-[11px] font-semibold text-blue-700 underline decoration-blue-300">
                                [{num.get(a.id)}]
                              </button>
                            </p>
                            <select
                              aria-label="Theme"
                              value={f.theme_id ?? ""}
                              onChange={(e) => p.onSetTheme(f, e.target.value || null)}
                              className="mt-1 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-[11.5px] text-stone-600"
                            >
                              <option value="">Not grouped yet</option>
                              {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                            {(() => {
                              const box = (templates.find((x) => x.id === a.template_id) ?? templates[0])?.fields.find((x) => x.id === f.field_id);
                              return box && !box.findings ? <span className="ml-2 rounded px-1.5 py-0.5 text-[11px]" style={{ background: tintOf(box.color), color: "#3e4751" }}>from {box.label}</span> : null;
                            })()}
                          </li>
                        );
                      })}
                      {!items.length && <li className="text-xs text-stone-400">No findings yet. Pick this theme on a finding.</li>}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* source map */}
        {themes.length > 0 && articles.length > 0 && (
          <section className="rounded-xl border border-stone-200 bg-white p-5">
            <h2 className="text-base font-semibold">Source map</h2>
            <p className="mb-3 text-xs text-stone-500">Which article supports which theme (number of findings).</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse text-[13px]">
                <thead>
                  <tr>
                    <th className="border-b border-stone-200 px-2 py-2 text-left font-semibold text-stone-500">Article</th>
                    {themes.map((t) => <th key={t.id} className="border-b border-stone-200 px-2 py-2 text-center font-semibold" style={{ color: t.color }}>{t.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {order.map((id) => {
                    const a = artById.get(id)!;
                    return (
                      <tr key={id}>
                        <td className="border-b border-stone-100 px-2 py-2">
                          <button onClick={() => p.onOpen(a)} className="text-left text-blue-700 hover:underline">[{num.get(id)}] {shortCite(a)}</button>
                        </td>
                        {themes.map((t) => {
                          const n = findings.filter((f) => f.article_id === id && f.theme_id === t.id).length;
                          return (
                            <td key={t.id} className="border-b border-stone-100 px-2 py-2 text-center">
                              <span className="inline-block min-w-7 rounded-md py-0.5 font-semibold" style={n ? { background: t.color, color: "#fff" } : { color: "#9aa5b1" }}>{n || "–"}</span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        </>}
      </div>
    </div>
  );
}

function CitePicker({ findings, articles, artById, onPick }: {
  findings: ExHighlight[]; articles: ExArticle[]; artById: Map<string, ExArticle>; onPick: (token: string) => void;
}) {
  const [q, setQ] = useState("");
  const ql = q.toLowerCase();
  const fs = findings.filter((f) => !ql || `${f.note} ${f.text} ${shortCite(artById.get(f.article_id)!)}`.toLowerCase().includes(ql));
  const as = articles.filter((a) => !ql || `${a.title} ${shortCite(a)}`.toLowerCase().includes(ql));
  return (
    <Popover
      align="right"
      trigger={(_, toggle) => (
        // keep the textarea's cursor: don't take focus on mouse down
        <Button size="sm" onMouseDown={(e) => e.preventDefault()} onClick={toggle}><Quote size={13} /> Insert citation</Button>
      )}
    >
      {(close) => (
        <div className="w-96 max-w-[80vw]">
          <div className="relative mb-2">
            <Search size={13} className="absolute left-2.5 top-2.5 text-stone-400" />
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search findings or articles" className="py-1.5 pl-8" />
          </div>
          <div className="scroll-thin max-h-80 space-y-1 overflow-auto">
            {fs.length > 0 && <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500">Findings (cites the passage)</p>}
            {fs.map((f) => (
              <button key={f.id} onClick={() => { onPick(`[[h:${f.id}]]`); close(); }} className="block w-full rounded-lg px-2 py-1.5 text-left hover:bg-stone-100">
                <span className="block text-[11px] font-semibold text-stone-500">{shortCite(artById.get(f.article_id)!)} · page {f.page}</span>
                <span className="line-clamp-2 text-[13px]">{f.note || `“${f.text}”`}</span>
              </button>
            ))}
            {as.length > 0 && <p className="px-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-stone-500">Whole article</p>}
            {as.map((a) => (
              <button key={a.id} onClick={() => { onPick(`[[a:${a.id}]]`); close(); }} className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-stone-100">
                <BookOpen size={13} className="mt-0.5 shrink-0 text-stone-400" />
                <span className="text-[13px]"><b>{shortCite(a)}</b> <span className="text-stone-500">{a.title}</span></span>
              </button>
            ))}
            {!fs.length && !as.length && <p className="px-2 py-3 text-stone-500">Nothing matches.</p>}
          </div>
        </div>
      )}
    </Popover>
  );
}

function ThemeMenu({ theme, onUpdate, onDelete }: { theme: ExTheme; onUpdate: Props["onUpdateTheme"]; onDelete: Props["onDeleteTheme"] }) {
  const [name, setName] = useState(theme.name);
  return (
    <Popover align="right" trigger={(_, toggle) => <button onClick={toggle} aria-label={`Options for ${theme.name}`} className="rounded p-1 text-stone-500 hover:bg-stone-100"><MoreHorizontal size={15} /></button>}>
      {(close) => (
        <div className="w-60 space-y-2 p-1">
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onUpdate(theme, { name: name.trim() }); close(); }}>
            <Input aria-label="Theme name" value={name} onChange={(e) => setName(e.target.value)} className="py-1" />
            <Button size="sm" type="submit">Rename</Button>
          </form>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Colour">
            {PALETTE.map((c) => (
              <button key={c.c} aria-label={`Colour ${c.c}`} onClick={() => onUpdate(theme, { color: c.c })} className={clsx("h-6 w-6 rounded-full", theme.color === c.c && "ring-2 ring-stone-900 ring-offset-1")} style={{ background: c.c }} />
            ))}
          </div>
          <button
            className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-rose-700 hover:bg-rose-50"
            onClick={() => { close(); if (window.confirm(`Delete the theme “${theme.name}”? Its findings move to “Not grouped yet”.`)) onDelete(theme); }}
          >
            Delete theme
          </button>
        </div>
      )}
    </Popover>
  );
}

function ThemeDescription({ theme, onSave }: { theme: ExTheme; onSave: (d: string) => void }) {
  const [d, setD] = useState(theme.description);
  useEffect(() => setD(theme.description), [theme.description]);
  return (
    <textarea
      aria-label={`Summary of “${theme.name}”`}
      value={d}
      onChange={(e) => setD(e.target.value)}
      onBlur={() => d !== theme.description && onSave(d)}
      rows={Math.min(4, Math.max(1, d.split("\n").length, Math.ceil(d.length / 60)))}
      placeholder="Describe or summarise this theme (optional)"
      className="mx-4 mb-1 block w-[calc(100%-2rem)] resize-none rounded border border-transparent px-1 py-0.5 text-[12.5px] text-stone-600 outline-none hover:border-stone-200 focus:border-brand-500"
    />
  );
}
