"use client";
import { Download, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { download, toCSV } from "@/lib/export";
import { STATUS_LABEL, shortCite, tintOf, type ExArticle, type ExField, type ExHighlight, type ExTemplate, type ExTheme, type ExValue } from "@/lib/extract/model";
import { cellText, countBy } from "@/lib/extract/table";
import { Button, Input, clsx } from "../ui";

export interface InsightProps {
  articles: ExArticle[];
  templates: ExTemplate[];
  highlights: ExHighlight[];
  values: ExValue[];
  themes: ExTheme[];
  findings: ExHighlight[];
  num: Map<string, number>;
  onOpen: (article: ExArticle, h?: ExHighlight) => void;
  onSetTheme: (h: ExHighlight, themeId: string | null) => void;
}

const NONE = { id: "", name: "Not grouped yet", color: "#52606d" };

function Cite({ a, h, num, onOpen }: { a: ExArticle; h?: ExHighlight; num: Map<string, number>; onOpen: InsightProps["onOpen"] }) {
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onOpen(a, h); }}
      title={`${shortCite(a)}${h ? ` · page ${h.page}` : ""}`}
      className="ml-1 align-super text-[11px] font-semibold text-blue-700 underline decoration-blue-300"
    >
      [{num.get(a.id)}]
    </button>
  );
}

/* ------------------------------------------------------------ theme board */

export function ThemeBoard({ themes, findings, articles, num, onOpen, onSetTheme }: InsightProps) {
  const [over, setOver] = useState<string | null>(null);
  const art = new Map(articles.map((a) => [a.id, a]));
  const cols = [...themes, NONE];
  if (!findings.length) return <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-stone-500">No findings yet. Highlight text into a “Main findings” box, or give any highlight a theme in the form.</p>;
  return (
    <div>
      <p className="mb-3 text-xs text-stone-500">Drag a note to another theme to regroup it. (Or use the menu on the note.)</p>
      <div className="scroll-thin flex gap-3 overflow-x-auto pb-3">
        {cols.map((t) => {
          const items = findings.filter((f) => (f.theme_id ?? "") === t.id);
          return (
            <div
              key={t.id || "none"}
              onDragOver={(e) => { e.preventDefault(); setOver(t.id); }}
              onDragLeave={() => setOver((o) => (o === t.id ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const h = findings.find((f) => f.id === e.dataTransfer.getData("text/plain"));
                if (h && (h.theme_id ?? "") !== t.id) onSetTheme(h, t.id || null);
              }}
              className={clsx("flex w-72 shrink-0 flex-col rounded-xl border-2 bg-stone-100/70 p-2 transition-colors", over === t.id ? "border-dashed" : "border-transparent")}
              style={over === t.id ? { borderColor: t.color } : undefined}
            >
              <div className="mb-2 flex items-center gap-2 px-1">
                <span className="h-3 w-3 rounded-full" style={{ background: t.color }} />
                <h3 className="font-semibold">{t.name}</h3>
                <span className="ml-auto text-xs text-stone-500">{items.length}</span>
              </div>
              <div className="flex min-h-24 flex-col gap-2">
                {items.map((f, i) => {
                  const a = art.get(f.article_id)!;
                  return (
                    <div
                      key={f.id}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", f.id); e.dataTransfer.effectAllowed = "move"; }}
                      className="cursor-grab rounded-md p-2.5 text-[13px] leading-snug shadow-sm active:cursor-grabbing"
                      style={{ background: t.id ? tintOf(t.color) : "#fffbe6", transform: `rotate(${i % 2 ? 0.6 : -0.6}deg)` }}
                    >
                      {f.note ? (
                        <>
                          <span className="font-medium">{f.note}</span>
                          <Cite a={a} h={f} num={num} onOpen={onOpen} />
                          {f.text && <span className="mt-1 line-clamp-3 block font-serif text-[11.5px] text-stone-600">“{f.text}”</span>}
                        </>
                      ) : (
                        <>
                          {`“${f.text}”`}
                          <Cite a={a} h={f} num={num} onOpen={onOpen} />
                        </>
                      )}
                      <select
                        aria-label="Move to theme"
                        value={f.theme_id ?? ""}
                        onChange={(e) => onSetTheme(f, e.target.value || null)}
                        className="mt-1.5 block w-full rounded border border-black/10 bg-white/70 px-1 py-0.5 text-[11px]"
                      >
                        <option value="">Not grouped yet</option>
                        {themes.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                      </select>
                    </div>
                  );
                })}
                {!items.length && <p className="px-1 py-6 text-center text-xs text-stone-400">Drop notes here</p>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ relationship map */

export function RelationMap({ themes, findings, articles, num, onOpen }: InsightProps) {
  const [focus, setFocus] = useState<string | null>(null);
  const W = 900;
  const H = 560;
  const cx = W / 2;
  const cy = H / 2;
  const used = articles.filter((a) => findings.some((f) => f.article_id === a.id && f.theme_id));
  if (!themes.length || !used.length) {
    return <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-stone-500">The map appears once findings have themes.</p>;
  }
  const tPos = new Map(themes.map((t, i) => {
    const ang = (i / themes.length) * Math.PI * 2 - Math.PI / 2;
    const r = themes.length === 1 ? 0 : 95;
    return [t.id, { x: cx + Math.cos(ang) * r * 1.4, y: cy + Math.sin(ang) * r }];
  }));
  const aPos = new Map(used.map((a, i) => {
    const ang = (i / used.length) * Math.PI * 2 - Math.PI / 2 + 0.3;
    return [a.id, { x: cx + Math.cos(ang) * 360, y: cy + Math.sin(ang) * 225 }];
  }));
  const links = themes.flatMap((t) => used.map((a) => ({ t, a, n: findings.filter((f) => f.article_id === a.id && f.theme_id === t.id).length })).filter((l) => l.n));
  const dim = (tid: string, aid: string) => focus !== null && focus !== tid && focus !== aid;
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white p-3">
      <p className="mb-1 text-xs text-stone-500">Themes in the middle, the articles that support them around. Thicker line = more findings. Hover to focus; click an article to open it.</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="min-w-[720px]" role="img" aria-label="Map of themes and the articles that support them">
        {links.map((l) => {
          const p1 = tPos.get(l.t.id)!;
          const p2 = aPos.get(l.a.id)!;
          return <line key={l.t.id + l.a.id} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={l.t.color} strokeWidth={1 + l.n * 1.5} strokeLinecap="round" opacity={dim(l.t.id, l.a.id) ? 0.08 : 0.55} />;
        })}
        {used.map((a) => {
          const p = aPos.get(a.id)!;
          const label = `[${num.get(a.id)}] ${shortCite(a)}`;
          const w = Math.min(220, label.length * 6.6 + 20);
          return (
            <g key={a.id} onMouseEnter={() => setFocus(a.id)} onMouseLeave={() => setFocus(null)} onClick={() => onOpen(a)} className="cursor-pointer" opacity={focus && focus !== a.id && !links.some((l) => l.a.id === a.id && l.t.id === focus) ? 0.3 : 1}>
              <rect x={p.x - w / 2} y={p.y - 14} width={w} height={28} rx={14} fill="#fff" stroke="#d6d3d1" />
              <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={12} fill="#1d2528">{label.length > 32 ? label.slice(0, 31) + "…" : label}</text>
            </g>
          );
        })}
        {themes.map((t) => {
          const p = tPos.get(t.id)!;
          const n = findings.filter((f) => f.theme_id === t.id).length;
          const w = Math.min(200, t.name.length * 7.5 + 40);
          return (
            <g key={t.id} onMouseEnter={() => setFocus(t.id)} onMouseLeave={() => setFocus(null)} opacity={focus && focus !== t.id && !links.some((l) => l.t.id === t.id && l.a.id === focus) ? 0.3 : 1}>
              <rect x={p.x - w / 2} y={p.y - 18} width={w} height={36} rx={18} fill={t.color} stroke="#fff" strokeWidth={2} />
              <text x={p.x} y={p.y + 4} textAnchor="middle" fontSize={13} fontWeight={600} fill="#fff">{t.name.length > 24 ? t.name.slice(0, 23) + "…" : t.name} · {n}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------ comparison table */

/** All boxes used across the project's templates, merged by id, in template order. */
function allFields(templates: ExTemplate[], articles: ExArticle[]) {
  const usedTemplates = new Set(articles.map((a) => a.template_id ?? templates[0]?.id));
  const out: ExField[] = [];
  for (const t of templates) {
    if (!usedTemplates.has(t.id)) continue;
    for (const f of t.fields) if (!out.some((x) => x.id === f.id)) out.push(f);
  }
  return out;
}

export function CompareTable({ articles, templates, highlights, values, num, onOpen }: InsightProps) {
  const fields = useMemo(() => allFields(templates, articles), [templates, articles]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [hidden, setHidden] = useState<Set<string>>(new Set(["notes"]));
  const shown = fields.filter((f) => !hidden.has(f.id));
  const rows = articles
    .map((a) => ({ a, cells: Object.fromEntries(fields.map((f) => [f.id, cellText(a.id, f.id, highlights, values)])) }))
    .filter((r) => (!status || r.a.status === status) && (!q || `${shortCite(r.a)} ${r.a.title} ${Object.values(r.cells).join(" ")}`.toLowerCase().includes(q.toLowerCase())))
    .sort((x, y) => (num.get(x.a.id) ?? 0) - (num.get(y.a.id) ?? 0));

  function exportCsv() {
    download("study_comparison.csv", toCSV(rows.map((r) => ({
      ref: num.get(r.a.id), study: shortCite(r.a), title: r.a.title, year: r.a.year ?? "", status: STATUS_LABEL[r.a.status],
      ...Object.fromEntries(fields.map((f) => [f.label, r.cells[f.id]])),
    }))), "text/csv;charset=utf-8");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-2.5 text-stone-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter: e.g. RCT, China, adherence" className="w-64 py-1.5 pl-8" />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status" className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm">
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <span className="text-xs text-stone-500">{rows.length} of {articles.length} studies</span>
        <Button size="sm" className="ml-auto" onClick={exportCsv} disabled={!rows.length}><Download size={13} /> Export CSV</Button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Columns">
        {fields.map((f) => {
          const on = !hidden.has(f.id);
          return (
            <button
              key={f.id}
              onClick={() => setHidden((h) => { const n = new Set(h); if (on) n.add(f.id); else n.delete(f.id); return n; })}
              className={clsx("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs", on ? "border-stone-300 bg-white" : "border-dashed border-stone-300 text-stone-400")}
              aria-pressed={on}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: on ? f.color : "#d6d3d1" }} /> {f.label}
            </button>
          );
        })}
      </div>
      <div className="scroll-thin overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-max min-w-full border-collapse text-[13px]">
          <thead className="bg-stone-50 text-left text-xs text-stone-500">
            <tr>
              <th className="sticky left-0 z-10 bg-stone-50 px-3 py-2 font-semibold">Study</th>
              {shown.map((f) => (
                <th key={f.id} className="px-3 py-2 font-semibold"><span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: f.color }} />{f.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ a, cells }) => (
              <tr key={a.id} className="border-t border-stone-100 align-top">
                <td className="sticky left-0 bg-white px-3 py-2">
                  <button onClick={() => onOpen(a)} className="text-left font-semibold text-blue-700 hover:underline">[{num.get(a.id)}] {shortCite(a)}</button>
                  <div className="text-[11px] text-stone-500">{STATUS_LABEL[a.status]}</div>
                </td>
                {shown.map((f) => (
                  <td key={f.id} className="max-w-72 px-3 py-2 leading-snug">
                    {cells[f.id] ? <span className="line-clamp-5">{cells[f.id]}</span> : <span className="text-stone-300">–</span>}
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={shown.length + 1} className="px-3 py-6 text-center text-stone-500">No studies match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ charts */

const BAR = "#0e7563";

export function Charts({ articles, highlights, values }: InsightProps) {
  const countries = countBy(articles.map((a) => cellText(a.id, "setting", highlights, values).split(" · ")[0] || null)).sort((a, b) => b.n - a.n);
  const years = countBy(articles.map((a) => (a.year ? String(a.year) : null))).sort((a, b) => a.label.localeCompare(b.label));
  if (!articles.length) return <p className="text-stone-500">Add articles to see charts.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <figure className="rounded-xl border border-stone-200 bg-white p-5">
        <figcaption className="mb-1 font-semibold">Studies per country / setting</figcaption>
        <p className="mb-4 text-xs text-stone-500">From the “Country / setting” box: typed text, else its first highlight.</p>
        <div className="space-y-2">
          {countries.map((c) => {
            const max = Math.max(...countries.map((x) => x.n));
            return (
              <div key={c.label} className="group grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3" title={`${c.label}: ${c.n} stud${c.n === 1 ? "y" : "ies"}`}>
                <span className={clsx("truncate text-right text-[13px]", c.label === "Not recorded" ? "text-stone-400" : "text-stone-700")}>{c.label}</span>
                <span className="flex items-center gap-2">
                  <span className="h-4 rounded-r group-hover:opacity-80" style={{ width: `${(c.n / max) * 100}%`, minWidth: 4, background: c.label === "Not recorded" ? "#c6c3bd" : BAR }} />
                  <span className="text-xs tabular-nums text-stone-600">{c.n}</span>
                </span>
              </div>
            );
          })}
        </div>
      </figure>
      <figure className="rounded-xl border border-stone-200 bg-white p-5">
        <figcaption className="mb-1 font-semibold">Studies per publication year</figcaption>
        <p className="mb-4 text-xs text-stone-500">From each article’s details.</p>
        <div className="pb-6"><YearColumns data={years} /></div>
      </figure>
    </div>
  );
}

function YearColumns({ data }: { data: { label: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  return (
    <div className="flex h-52 items-end gap-1.5 border-b border-stone-200">
      {data.map((d) => (
        <div key={d.label} className="group flex min-w-6 flex-1 flex-col items-center justify-end gap-1" title={`${d.label}: ${d.n} stud${d.n === 1 ? "y" : "ies"}`}>
          <span className="text-xs tabular-nums text-stone-600">{d.n}</span>
          <span className="w-full max-w-10 rounded-t group-hover:opacity-80" style={{ height: `${(d.n / max) * 150}px`, background: d.label === "Not recorded" ? "#c6c3bd" : BAR }} />
          <span className="-mb-6 text-[11px] text-stone-500">{d.label === "Not recorded" ? "n/a" : d.label}</span>
        </div>
      ))}
    </div>
  );
}
