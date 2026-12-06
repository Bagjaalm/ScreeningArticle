"use client";
import { Check, FileSpreadsheet, FileText, Loader2, Quote } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { download, toCSV } from "@/lib/export";
import { shortCite, tintOf, type ExArticle, type ExHighlight, type ExProject, type ExTemplate, type ExTheme } from "@/lib/extract/model";
import { boxOf, buildSynthesis, safeFileName, supportLabel, synthesisRows, type SynthGroup } from "@/lib/extract/synthesis";
import { Button, clsx } from "../ui";

interface Props {
  project: ExProject;
  articles: ExArticle[];
  templates: ExTemplate[];
  themes: ExTheme[];
  findings: ExHighlight[];
  num: Map<string, number>;
  onOpen: (article: ExArticle, h?: ExHighlight) => void;
  onUpdateTheme: (t: ExTheme, patch: Partial<Pick<ExTheme, "description">>) => void;
}

/** Every theme on one page: its findings grouped by study, how many studies support it, and your own summary paragraph. */
export function SynthesisView(p: Props) {
  const { articles, templates, themes, findings, num } = p;
  const [sort, setSort] = useState<"order" | "support">("order");
  const [busy, setBusy] = useState(false);
  const groups = useMemo(() => buildSynthesis(themes, findings, articles, num), [themes, findings, articles, num]);
  const shown = useMemo(() => {
    const gs = [...groups];
    if (sort === "support") gs.sort((a, b) => Number(!a.theme) - Number(!b.theme) || b.studies.length - a.studies.length || b.findings - a.findings);
    return gs;
  }, [groups, sort]);
  const total = articles.length;
  const file = safeFileName(p.project.title);

  async function exportWord() {
    setBusy(true);
    try {
      const { synthesisDocx } = await import("@/lib/extract/synthesis-docx");
      download(`${file}_synthesis.docx`, await synthesisDocx(p.project.title, shown, num, total));
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    download(`${file}_synthesis.csv`, toCSV(synthesisRows(shown, templates, num, total)), "text/csv;charset=utf-8");
  }

  if (!themes.length && !findings.length) {
    return (
      <p className="rounded-xl border border-dashed border-stone-300 bg-white p-6 text-center text-stone-500">
        Nothing to synthesise yet. Highlight findings while reading, then give them themes in “Summary &amp; themes” or on the Theme board.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-3">
        <p className="mr-auto text-[13px] text-stone-600">
          All findings per theme, grouped by study. Write your own summary for each theme (saved automatically).
        </p>
        <div className="flex rounded-lg bg-stone-100 p-0.5 text-xs font-medium" role="group" aria-label="Sort themes">
          <button onClick={() => setSort("order")} className={clsx("rounded-md px-2.5 py-1", sort === "order" ? "bg-white shadow-sm" : "text-stone-500")}>Theme order</button>
          <button onClick={() => setSort("support")} className={clsx("rounded-md px-2.5 py-1", sort === "support" ? "bg-white shadow-sm" : "text-stone-500")}>Most studies first</button>
        </div>
        <Button size="sm" onClick={exportWord} disabled={busy}>{busy ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />} Export Word</Button>
        <Button size="sm" onClick={exportCsv}><FileSpreadsheet size={13} /> Export Excel (CSV)</Button>
      </div>

      {shown.map((g) => (
        <ThemeSynthesis key={g.theme?.id ?? "none"} group={g} total={total} num={num} templates={templates} onOpen={p.onOpen} onUpdateTheme={p.onUpdateTheme} />
      ))}
    </div>
  );
}

function ThemeSynthesis({ group: g, total, num, templates, onOpen, onUpdateTheme }: {
  group: SynthGroup; total: number; num: Map<string, number>; templates: ExTemplate[];
  onOpen: Props["onOpen"]; onUpdateTheme: Props["onUpdateTheme"];
}) {
  const share = total ? g.studies.length / total : 0;
  return (
    <section className="overflow-hidden rounded-xl border border-stone-200 bg-white">
      <div className="h-1.5" style={{ background: g.color }} />
      <div className="px-5 pb-5 pt-4">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-lg font-semibold" style={{ color: g.color }}>{g.name}</h3>
          <span className="text-[13px] font-medium text-stone-700">
            {g.theme ? "Supported by" : "Found in"} {supportLabel(g.studies.length, total)}
          </span>
          <span className="text-xs text-stone-500">· {g.findings} finding{g.findings === 1 ? "" : "s"}</span>
        </div>
        <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-stone-100" aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${Math.round(share * 100)}%`, background: g.color }} />
        </div>

        {g.theme ? (
          <ThemeSummary theme={g.theme} group={g} num={num} onSave={(d) => onUpdateTheme(g.theme!, { description: d })} />
        ) : (
          <p className="mt-3 text-[13px] text-stone-500">These findings have no theme yet. Give them one in “Summary &amp; themes” or on the Theme board.</p>
        )}

        {g.studies.length > 0 && (
          <div className="mt-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Evidence</h4>
            {g.studies.map((s) => (
              <div key={s.article.id} className="rounded-lg border border-stone-100 bg-stone-50/60 px-3 py-2.5">
                <button onClick={() => onOpen(s.article)} className="text-left text-[13px] hover:underline">
                  <b className="text-blue-700">[{num.get(s.article.id)}] {shortCite(s.article)}</b>
                  <span className="text-stone-500"> — {s.article.title}</span>
                </button>
                <ul className="mt-1.5 space-y-1.5">
                  {s.items.map((h) => {
                    const box = boxOf(h, s.article, templates);
                    return (
                      <li key={h.id} className="flex gap-2 text-[13px] leading-relaxed">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: g.color }} />
                        <div>
                          {h.note.trim() && <span className="font-medium">{h.note.trim()} </span>}
                          {h.kind === "area" ? <em className="text-stone-500">(picture of an area)</em> : h.text && <span className="font-serif text-stone-600">“{h.text}”</span>}
                          <button onClick={() => onOpen(s.article, h)} className="ml-1 text-[11.5px] font-semibold text-blue-700 underline decoration-blue-300">p. {h.page}</button>
                          {box && !box.findings && <span className="ml-2 rounded px-1.5 py-0.5 text-[11px]" style={{ background: tintOf(box.color), color: "#3e4751" }}>from {box.label}</span>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
        {g.theme && !g.studies.length && <p className="mt-3 text-xs text-stone-400">No findings in this theme yet.</p>}
      </div>
    </section>
  );
}

function ThemeSummary({ theme, group, num, onSave }: { theme: ExTheme; group: SynthGroup; num: Map<string, number>; onSave: (d: string) => void }) {
  const [text, setText] = useState(theme.description);
  const [state, setState] = useState<"idle" | "typing" | "saved">("idle");
  const saved = useRef(theme.description);
  const area = useRef<HTMLTextAreaElement>(null);
  const latest = useRef({ text, onSave });
  useEffect(() => {
    latest.current = { text, onSave };
  });

  // the description can also be changed from the "Findings by theme" card: follow it when not typing here
  useEffect(() => {
    if (theme.description !== saved.current && document.activeElement !== area.current) {
      saved.current = theme.description;
      setText(theme.description);
    }
  }, [theme.description]);

  useEffect(() => {
    if (text === saved.current) return;
    setState("typing");
    const t = setTimeout(() => {
      saved.current = text;
      latest.current.onSave(text);
      setState("saved");
    }, 800);
    return () => clearTimeout(t);
  }, [text]);

  // save what was typed if the view is left before the autosave fires
  useEffect(() => () => {
    if (latest.current.text !== saved.current) latest.current.onSave(latest.current.text);
  }, []);

  function insert(token: string) {
    const el = area.current;
    const at = el ? el.selectionStart : text.length;
    const end = el ? el.selectionEnd : text.length;
    const before = text.slice(0, at);
    const pad = before && !/\s$/.test(before) ? " " : "";
    const next = before + pad + token + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = at + pad.length + token.length;
      el?.setSelectionRange(pos, pos);
    });
  }

  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center gap-2">
        <label htmlFor={`syn-${theme.id}`} className="text-xs font-semibold uppercase tracking-wide text-stone-500">My summary of this theme</label>
        <span className="ml-auto text-[11px] text-stone-400" aria-live="polite">
          {state === "typing" ? "Saving…" : state === "saved" ? <span className="inline-flex items-center gap-1 text-emerald-700"><Check size={11} /> Saved</span> : ""}
        </span>
      </div>
      <textarea
        id={`syn-${theme.id}`}
        ref={area}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={Math.max(3, Math.min(10, text.split("\n").length + 1))}
        placeholder={`E.g. ${group.studies.length || "Several"} studies reported that … Write it in your own words, using the evidence below.`}
        className="w-full resize-y rounded-lg border border-stone-300 px-3 py-2 font-serif text-[15px] leading-relaxed outline-none focus:border-brand-500"
      />
      {group.studies.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-stone-500"><Quote size={11} /> Insert a citation:</span>
          {group.studies.map((s) => (
            <button
              key={s.article.id}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(`(${shortCite(s.article)})`)}
              title={`Insert “(${shortCite(s.article)})” where the cursor is`}
              className="rounded-full border border-stone-200 px-2 py-0.5 text-[11px] text-stone-600 hover:border-stone-400 hover:text-ink"
            >
              [{num.get(s.article.id)}] {shortCite(s.article)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
