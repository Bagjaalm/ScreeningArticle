"use client";
import {
  ArrowDownUp, Check, ChevronDown, ChevronUp, ExternalLink, FileText, Filter, HelpCircle, MessageSquare, Plus, Search, Send, Tag, X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { addNote, addScreeningTime, setDecision, setFinalDecision, toggleLabel } from "@/lib/actions";
import { indexDecisions, statusOf, type ArticleStatus } from "@/lib/status";
import type { Article, Decision, DecisionRow, Stage } from "@/lib/types";
import { FullTextPanel } from "./fulltext-panel";
import { countKeywords, Highlight } from "./highlight";
import { Popover } from "./popover";
import { useReview } from "./review-context";
import { Avatar, Badge, Button, Empty, Input, Select, clsx, toast } from "./ui";

type View = "mine_undecided" | "mine_include" | "mine_maybe" | "mine_exclude" | "all" | "conflict" | "final_include" | "final_exclude" | "final_maybe";
type Sort = "seq" | "title" | "year_desc" | "year_asc" | "relevance";

const DECISION_STYLE: Record<Decision, { tone: "green" | "amber" | "red"; label: string; icon: string }> = {
  include: { tone: "green", label: "Included", icon: "✓" },
  maybe: { tone: "amber", label: "Maybe", icon: "?" },
  exclude: { tone: "red", label: "Excluded", icon: "✕" },
};

export function DecisionBadge({ d, name }: { d: Decision; name?: string }) {
  const s = DECISION_STYLE[d];
  return <Badge tone={s.tone}>{s.icon} {name ?? s.label}</Badge>;
}

/**
 * Screening workspace shared by title/abstract and full-text screening.
 * `pool` limits which articles are screened at this stage.
 */
export function ScreeningWorkspace({ stage, pool }: { stage: Stage; pool: Article[] }) {
  const rv = useReview();
  const { review, me, decisions, finals, labels, notes, reviewId, canEdit, isOwner, batches, memberName, setLocal, reload, patchReview } = rv;
  const blind = review?.blind_mode ?? true;
  const [view, setView] = useState<View>("mine_undecided");
  const [sort, setSort] = useState<Sort>("seq");
  const [query, setQuery] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [showFilters, setShowFilters] = useState(true);
  const [incSel, setIncSel] = useState<Set<string>>(new Set());
  const [excSel, setExcSel] = useState<Set<string>>(new Set());
  const [labelSel, setLabelSel] = useState<Set<string>>(new Set());
  const [batchSel, setBatchSel] = useState<string>("");
  const [pdfFilter, setPdfFilter] = useState<"" | "yes" | "no">("");
  const [renderCount, setRenderCount] = useState(200);
  const [frozen, setFrozen] = useState<Set<string>>(new Set()); // keep just-decided items visible until selection moves on

  const idx = useMemo(() => indexDecisions(decisions, finals, stage), [decisions, finals, stage]);
  const statuses = useMemo(() => {
    const m = new Map<string, ArticleStatus>();
    for (const a of pool) m.set(a.id, statusOf(idx, a.id, me.id));
    return m;
  }, [pool, idx, me.id]);

  const inc = useMemo(() => review?.include_keywords ?? [], [review]);
  const exc = useMemo(() => review?.exclude_keywords ?? [], [review]);
  const labelsByArticle = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const l of labels) {
      if (!m.has(l.article_id)) m.set(l.article_id, new Set());
      m.get(l.article_id)!.add(l.label);
    }
    return m;
  }, [labels]);

  const textOf = useCallback((a: Article) => `${a.title} ${a.abstract}`, []);

  const matchesView = useCallback(
    (a: Article) => {
      const s = statuses.get(a.id)!;
      switch (view) {
        case "all": return true;
        case "mine_undecided": return !s.mine || frozen.has(a.id);
        case "mine_include": return s.mine?.decision === "include";
        case "mine_maybe": return s.mine?.decision === "maybe";
        case "mine_exclude": return s.mine?.decision === "exclude";
        case "conflict": return s.status === "conflict" || frozen.has(a.id);
        case "final_include": return s.status === "include";
        case "final_exclude": return s.status === "exclude";
        case "final_maybe": return s.status === "maybe";
      }
    },
    [statuses, view, frozen],
  );

  const kwRe = (w: string) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const incRes = [...incSel].map(kwRe);
    const excRes = [...excSel].map(kwRe);
    let list = pool.filter((a) => {
      if (!matchesView(a)) return false;
      if (q && !`${a.title} ${a.abstract} ${a.authors.join(" ")} ${a.journal} ${a.doi} ${a.seq}`.toLowerCase().includes(q)) return false;
      if (incRes.length && !incRes.some((re) => re.test(textOf(a)))) return false;
      if (excRes.length && !excRes.some((re) => re.test(textOf(a)))) return false;
      if (labelSel.size && ![...labelSel].some((l) => labelsByArticle.get(a.id)?.has(l))) return false;
      if (batchSel && a.batch_id !== batchSel) return false;
      if (pdfFilter === "yes" && !a.pdf_path) return false;
      if (pdfFilter === "no" && a.pdf_path) return false;
      return true;
    });
    if (sort !== "seq") {
      const score = (a: Article) => {
        const t = textOf(a);
        return inc.filter((w) => kwRe(w).test(t)).length - exc.filter((w) => kwRe(w).test(t)).length;
      };
      list = [...list].sort((x, y) => {
        if (sort === "title") return x.title.localeCompare(y.title);
        if (sort === "year_desc") return (y.year ?? 0) - (x.year ?? 0);
        if (sort === "year_asc") return (x.year ?? 9999) - (y.year ?? 9999);
        return score(y) - score(x);
      });
    }
    return list;
  }, [pool, matchesView, query, incSel, excSel, labelSel, labelsByArticle, batchSel, pdfFilter, sort, inc, exc, textOf]);

  const current = filtered.find((a) => a.id === selId) ?? filtered[0] ?? null;
  useEffect(() => {
    if (current && current.id !== selId) setSelId(current.id);
  }, [current, selId]);
  // once the selection moves, drop frozen items that no longer match
  useEffect(() => {
    setFrozen((f) => (f.size && current && !f.has(current.id) ? new Set() : f));
  }, [current]);

  // time tracking: count visible, active seconds
  useEffect(() => {
    let secs = 0;
    const tick = setInterval(() => { if (document.visibilityState === "visible") secs++; }, 1000);
    const flush = () => { const s = secs; secs = 0; addScreeningTime(reviewId, s); };
    const every = setInterval(flush, 60000);
    return () => { clearInterval(tick); clearInterval(every); flush(); };
  }, [reviewId]);

  const move = useCallback(
    (delta: number) => {
      if (!current) return;
      const i = filtered.findIndex((a) => a.id === current.id);
      const next = filtered[Math.min(Math.max(i + delta, 0), filtered.length - 1)];
      if (next) setSelId(next.id);
    },
    [current, filtered],
  );

  const decide = useCallback(
    async (ids: string[], d: Decision | null, reasons: string[] = [], advance = true) => {
      if (!canEdit) return toast("Viewers can't screen.", "error");
      const prev = decisions;
      const now = new Date().toISOString();
      setLocal("decisions", (ds) => {
        const rest = ds.filter((x) => !(x.user_id === me.id && x.stage === stage && ids.includes(x.article_id)));
        if (d === null) return rest;
        return [...rest, ...ids.map((id): DecisionRow => ({ review_id: reviewId, article_id: id, user_id: me.id, stage, decision: d, reasons, updated_at: now }))];
      });
      if (ids.length === 1 && advance) {
        setFrozen((f) => new Set(f).add(ids[0]));
        const i = filtered.findIndex((a) => a.id === ids[0]);
        const next = filtered.slice(i + 1).find((a) => !statuses.get(a.id)?.mine) ?? filtered[i + 1];
        if (next && d) setTimeout(() => setSelId(next.id), 150);
      }
      try {
        await setDecision(reviewId, ids, stage, d, reasons);
      } catch (e) {
        setLocal("decisions", () => prev);
        toast((e as Error).message, "error");
      }
    },
    [canEdit, decisions, setLocal, me.id, stage, reviewId, filtered, statuses],
  );

  // keyboard shortcuts
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!current) return;
      const k = e.key.toLowerCase();
      if (k === "i") decide([current.id], "include");
      else if (k === "m") decide([current.id], "maybe");
      else if (k === "e") decide([current.id], "exclude");
      else if (k === "u") decide([current.id], null);
      else if (k === "arrowdown" || k === "j") { e.preventDefault(); move(1); }
      else if (k === "arrowup" || k === "k") { e.preventDefault(); move(-1); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [current, decide, move]);

  const myDone = pool.filter((a) => statuses.get(a.id)?.mine).length;
  const viewOptions: { value: View; label: string }[] = [
    { value: "mine_undecided", label: `Undecided (${pool.length - myDone})` },
    { value: "mine_include", label: "My includes" },
    { value: "mine_maybe", label: "My maybes" },
    { value: "mine_exclude", label: "My excludes" },
    { value: "all", label: `All (${pool.length})` },
    ...(!blind
      ? ([
          { value: "conflict", label: `Conflicts (${[...statuses.values()].filter((s) => s.status === "conflict").length})` },
          { value: "final_include", label: "Agreed: included" },
          { value: "final_maybe", label: "Agreed: maybe" },
          { value: "final_exclude", label: "Agreed: excluded" },
        ] as { value: View; label: string }[])
      : []),
  ];

  const kwCounts = useMemo(() => {
    const texts = pool.map(textOf);
    return { inc: countKeywords(texts, inc), exc: countKeywords(texts, exc) };
  }, [pool, inc, exc, textOf]);

  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector(`[data-id="${current?.id}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);

  if (!review) return null;
  const s = current ? statuses.get(current.id)! : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
        <span className="font-semibold">Showing {filtered.length} {viewOptions.find((v) => v.value === view)?.label.replace(/\s*\(.*\)/, "").toLowerCase()} articles</span>
        <span className="text-xs text-stone-500">· you screened {myDone} of {pool.length} ({pool.length ? Math.round((myDone / pool.length) * 100) : 0}%)</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-2.5 text-stone-400" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, abstract, author…" className="w-64 py-1.5 pl-8" />
          </div>
          <Select value={view} onChange={(v) => { setView(v as View); setFrozen(new Set()); }} options={viewOptions} className="py-1.5" />
          <span className="inline-flex items-center gap-1"><ArrowDownUp size={14} className="text-stone-400" />
            <Select value={sort} onChange={(v) => setSort(v as Sort)} className="py-1.5" options={[
              { value: "seq", label: "Import order" }, { value: "relevance", label: "Keyword relevance" }, { value: "title", label: "Title A–Z" },
              { value: "year_desc", label: "Newest first" }, { value: "year_asc", label: "Oldest first" },
            ]} />
          </span>
          <Button size="sm" onClick={() => setShowFilters((x) => !x)} active={showFilters}><Filter size={13} /> Filters</Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* list */}
        <div className="flex w-[34%] min-w-72 flex-col border-r border-stone-200 bg-white">
          <div className="flex items-center gap-2 border-b border-stone-100 px-3 py-1.5 text-xs">
            <input type="checkbox" checked={checked.size > 0 && checked.size === filtered.length} onChange={(e) => setChecked(e.target.checked ? new Set(filtered.map((a) => a.id)) : new Set())} />
            {checked.size ? (
              <>
                <span>{checked.size} selected</span>
                <div className="ml-auto flex gap-1">
                  <Button size="sm" variant="include" onClick={() => { decide([...checked], "include"); setChecked(new Set()); }}>Include</Button>
                  <Button size="sm" variant="maybe" onClick={() => { decide([...checked], "maybe"); setChecked(new Set()); }}>Maybe</Button>
                  <Button size="sm" variant="exclude" onClick={() => { decide([...checked], "exclude"); setChecked(new Set()); }}>Exclude</Button>
                </div>
              </>
            ) : <span className="text-stone-500">Select all</span>}
          </div>
          <ul ref={listRef} className="scroll-thin flex-1 overflow-y-auto" onScroll={(e) => {
            const el = e.currentTarget;
            if (el.scrollTop + el.clientHeight > el.scrollHeight - 400 && renderCount < filtered.length) setRenderCount((n) => n + 200);
          }}>
            {filtered.slice(0, renderCount).map((a) => {
              const st = statuses.get(a.id)!;
              return (
                <li key={a.id} data-id={a.id} onClick={() => setSelId(a.id)}
                  className={clsx("flex cursor-pointer gap-2 border-b border-stone-100 px-3 py-2.5 hover:bg-stone-50", current?.id === a.id && "border-l-4 border-l-brand-600 bg-brand-50/60")}>
                  <input type="checkbox" className="mt-1" checked={checked.has(a.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => {
                    const n = new Set(checked);
                    if (e.target.checked) n.add(a.id); else n.delete(a.id);
                    setChecked(n);
                  }} />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] font-medium leading-snug">{a.title || <i className="text-stone-400">Untitled</i>}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-stone-500">
                      <span>#{a.seq}</span>
                      {a.year && <span>{a.pub_date || a.year}</span>}
                      {a.pdf_path && <FileText size={12} className="text-brand-600" />}
                      {st.all.map((d) => <DecisionBadge key={d.user_id} d={d.decision} name={d.user_id === me.id ? "You" : memberName(d.user_id).split(/[\s@]/)[0]} />)}
                      {st.final && <Badge tone="violet">Final: {st.final.decision}</Badge>}
                      {!st.final && st.status === "conflict" && <Badge tone="violet">Conflict</Badge>}
                      {[...(labelsByArticle.get(a.id) ?? [])].map((l) => <Badge key={l} tone="blue">{l}</Badge>)}
                    </div>
                  </div>
                </li>
              );
            })}
            {!filtered.length && <li><Empty title={view === "mine_undecided" ? "Nothing left to screen here 🎉" : "No articles match"}>Change the view or filters to see more.</Empty></li>}
          </ul>
        </div>

        {/* detail */}
        <div className="flex min-w-0 flex-1 flex-col">
          {current && s ? (
            <>
              <div className="scroll-thin flex-1 overflow-y-auto p-4">
                <ArticleDetail article={current} stage={stage} include={inc} exclude={exc} search={query} onChange={() => reload(["articles"])} />
                {(s.all.some((d) => d.user_id !== me.id) || s.final) && (
                  <div className="mt-4 rounded-xl border border-stone-200 bg-white p-4">
                    <h3 className="mb-2 font-semibold">Reviewer decisions</h3>
                    <ul className="space-y-1.5">
                      {s.all.map((d) => (
                        <li key={d.user_id} className="flex items-center gap-2">
                          <Avatar name={memberName(d.user_id)} id={d.user_id} />
                          <span className="w-40 truncate">{d.user_id === me.id ? "You" : memberName(d.user_id)}</span>
                          <DecisionBadge d={d.decision} />
                          {d.reasons.length > 0 && <span className="text-xs text-stone-500">{d.reasons.join(", ")}</span>}
                        </li>
                      ))}
                    </ul>
                    {isOwner && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3">
                        <span className="text-xs font-semibold text-stone-600">{s.status === "conflict" ? "Resolve conflict:" : "Final decision:"}</span>
                        {(["include", "maybe", "exclude"] as Decision[]).map((d) => (
                          <Button key={d} size="sm" variant={d} active={s.final?.decision === d} onClick={async () => {
                            await setFinalDecision(reviewId, current.id, stage, s.final?.decision === d ? null : d,
                              d === "exclude" ? [...new Set(s.all.flatMap((x) => x.reasons))] : []);
                            reload(["decisions"]);
                          }}>{DECISION_STYLE[d].label}</Button>
                        ))}
                        {s.final && <span className="text-xs text-stone-500">Click again to clear</span>}
                      </div>
                    )}
                  </div>
                )}
                <NotesList articleId={current.id} />
              </div>
              <DecisionBar article={current} status={s} stage={stage} decide={decide} labels={labelsByArticle.get(current.id) ?? new Set()} />
            </>
          ) : (
            <Empty title="No article selected" />
          )}
        </div>

        {/* filters */}
        {showFilters && (
          <aside className="scroll-thin w-72 shrink-0 space-y-3 overflow-y-auto border-l border-stone-200 bg-white p-3">
            {review.criteria && (
              <FilterSection title="Eligibility criteria">
                <p className="whitespace-pre-wrap text-xs text-stone-700">{review.criteria}</p>
              </FilterSection>
            )}
            <KeywordBox title="Keywords for include" tone="inc" words={inc} counts={kwCounts.inc} selected={incSel} setSelected={setIncSel}
              onChange={canEdit ? (w) => patchReview({ include_keywords: w }) : undefined} />
            <KeywordBox title="Keywords for exclude" tone="exc" words={exc} counts={kwCounts.exc} selected={excSel} setSelected={setExcSel}
              onChange={canEdit ? (w) => patchReview({ exclude_keywords: w }) : undefined} />
            <FilterSection title="Labels">
              {review.labels.length === 0 && <p className="text-xs text-stone-500">No labels yet. Add one from the Label button.</p>}
              {review.labels.map((l) => (
                <label key={l} className="flex items-center gap-2 py-0.5">
                  <input type="checkbox" checked={labelSel.has(l)} onChange={(e) => { const n = new Set(labelSel); if (e.target.checked) n.add(l); else n.delete(l); setLabelSel(n); }} />
                  <span className="flex-1">{l}</span>
                  <span className="text-xs text-stone-400">{labels.filter((x) => x.label === l).length}</span>
                </label>
              ))}
            </FilterSection>
            <FilterSection title="Import">
              <Select className="w-full" value={batchSel} onChange={setBatchSel} placeholder="All imports"
                options={batches.map((b) => ({ value: b.id, label: `${b.source ? b.source + " · " : ""}${b.filename}` }))} />
            </FilterSection>
            <FilterSection title="Full text PDF">
              <Select className="w-full" value={pdfFilter} onChange={(v) => setPdfFilter(v as "" | "yes" | "no")} placeholder="Any"
                options={[{ value: "yes", label: "Has PDF" }, { value: "no", label: "No PDF" }]} />
            </FilterSection>
            <p className="px-1 text-xs text-stone-400">Shortcuts: I include · M maybe · E exclude · U undo · J/K or ↑/↓ move</p>
          </aside>
        )}
      </div>
    </div>
  );
}

function FilterSection({ title, children, actions }: { title: React.ReactNode; children: React.ReactNode; actions?: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="rounded-lg border border-stone-200">
      <header className="flex items-center gap-1 px-2.5 py-2">
        <span className="flex-1 font-semibold">{title}</span>
        {actions}
        <button onClick={() => setOpen(!open)} className="text-stone-400">{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
      </header>
      {open && <div className="border-t border-stone-100 px-2.5 py-2">{children}</div>}
    </section>
  );
}

function KeywordBox({ title, tone, words, counts, selected, setSelected, onChange }: {
  title: string; tone: "inc" | "exc"; words: string[]; counts: Map<string, number>; selected: Set<string>;
  setSelected: (s: Set<string>) => void; onChange?: (w: string[]) => Promise<void>;
}) {
  const [adding, setAdding] = useState("");
  const [more, setMore] = useState(false);
  const shown = more ? words : words.slice(0, 6);
  return (
    <FilterSection title={<span className="inline-flex items-center gap-1.5"><i className={clsx("h-2.5 w-2.5 rounded-full", tone === "inc" ? "bg-emerald-500" : "bg-rose-500")} />{title}</span>}>
      {onChange && (
        <form className="mb-2 flex gap-1" onSubmit={(e) => {
          e.preventDefault();
          const add = adding.split(",").map((x) => x.trim().toLowerCase()).filter((x) => x && !words.includes(x));
          if (add.length) onChange([...words, ...add]).catch((err) => toast(err.message, "error"));
          setAdding("");
        }}>
          <Input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add keyword…" className="py-1 text-xs" />
          <Button size="sm" type="submit"><Plus size={12} /></Button>
        </form>
      )}
      {words.length === 0 && <p className="text-xs text-stone-500">No keywords yet.</p>}
      {shown.map((w) => (
        <div key={w} className="group flex items-center gap-2 py-0.5">
          <input type="checkbox" checked={selected.has(w)} onChange={(e) => { const n = new Set(selected); if (e.target.checked) n.add(w); else n.delete(w); setSelected(n); }} />
          <span className={clsx("flex-1 truncate", tone === "inc" ? "text-emerald-800" : "text-rose-800")}>{w}</span>
          <span className="text-xs text-stone-400">{counts.get(w) ?? 0}</span>
          {onChange && <button className="hidden text-stone-400 hover:text-rose-600 group-hover:block" onClick={() => onChange(words.filter((x) => x !== w))}><X size={12} /></button>}
        </div>
      ))}
      {words.length > 6 && <button className="mt-1 text-xs text-brand-700" onClick={() => setMore(!more)}>{more ? "Show less" : `Show ${words.length - 6} more`}</button>}
    </FilterSection>
  );
}

export function ArticleDetail({ article: a, stage, include, exclude, search, onChange }: {
  article: Article; stage: Stage; include: string[]; exclude: string[]; search?: string; onChange: () => void;
}) {
  const { canEdit } = useReview();
  const [showAbs, setShowAbs] = useState(true);
  const links = [
    a.doi && { href: `https://doi.org/${a.doi}`, label: `DOI ${a.doi}` },
    a.pmid && { href: `https://pubmed.ncbi.nlm.nih.gov/${a.pmid}/`, label: `PubMed ${a.pmid}` },
    a.url && !a.url.includes(a.doi || "@@") && !a.url.includes("pubmed") && { href: a.url, label: "Link" },
    { href: `https://scholar.google.com/scholar?q=${encodeURIComponent(a.title)}`, label: "Google Scholar" },
  ].filter(Boolean) as { href: string; label: string }[];
  return (
    <div className={clsx("grid gap-4", stage === "full_text" && "xl:grid-cols-2")}>
      <article className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-stone-500">
          <span>#{a.seq}</span>
          {a.publication_type && <Badge>{a.publication_type}</Badge>}
          {a.language && <span>{a.language}</span>}
          <span className="ml-auto flex flex-wrap gap-2">
            {links.map((l) => (
              <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                {l.label} <ExternalLink size={11} />
              </a>
            ))}
          </span>
        </div>
        <h2 className="text-lg font-semibold leading-snug"><Highlight text={a.title} include={include} exclude={exclude} search={search} /></h2>
        <p className="mt-1 text-stone-600">{a.authors.slice(0, 12).join(", ")}{a.authors.length > 12 && ` +${a.authors.length - 12} more`}</p>
        <p className="text-stone-500">
          <i>{a.journal}</i>{a.journal && (a.year || a.volume) ? ". " : ""}{a.pub_date || a.year}{a.volume && `; ${a.volume}`}{a.issue && `(${a.issue})`}{a.pages && `: ${a.pages}`}
        </p>
        <div className="mt-4">
          <button className="mb-1 inline-flex items-center gap-1 font-semibold" onClick={() => setShowAbs(!showAbs)}>
            Abstract {showAbs ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showAbs && (
            <p className="whitespace-pre-line leading-relaxed text-stone-800">
              {a.abstract ? <Highlight text={a.abstract} include={include} exclude={exclude} search={search} /> : <i className="text-stone-400">No abstract available</i>}
            </p>
          )}
        </div>
        {a.keywords.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {a.keywords.slice(0, 30).map((k) => <Badge key={k}>{k}</Badge>)}
          </div>
        )}
      </article>
      {stage === "full_text" && (
        <div className="rounded-xl border border-stone-200 bg-white p-3">
          <FullTextPanel article={a} canEdit={canEdit} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function NotesList({ articleId }: { articleId: string }) {
  const { notes, memberName, me } = useReview();
  const mine = notes.filter((n) => n.article_id === articleId);
  if (!mine.length) return null;
  return (
    <div className="mt-4 rounded-xl border border-stone-200 bg-white p-4">
      <h3 className="mb-2 inline-flex items-center gap-1.5 font-semibold"><MessageSquare size={14} /> Notes</h3>
      <ul className="space-y-2">
        {mine.map((n) => (
          <li key={n.id} className="flex gap-2">
            <Avatar name={memberName(n.user_id)} id={n.user_id} />
            <div>
              <p className="text-xs text-stone-500">{n.user_id === me.id ? "You" : memberName(n.user_id)} · {new Date(n.created_at).toLocaleString()} · {n.stage === "full_text" ? "full text" : "title/abstract"}</p>
              <p className="whitespace-pre-wrap">{n.body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DecisionBar({ article, status, stage, decide, labels }: {
  article: Article; status: ArticleStatus; stage: Stage; decide: (ids: string[], d: Decision | null, reasons?: string[], advance?: boolean) => Promise<void>; labels: Set<string>;
}) {
  const { review, reviewId, canEdit, patchReview, reload, me } = useReview();
  const [note, setNote] = useState("");
  const [newReason, setNewReason] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const mine = status.mine;
  const reasons = mine?.reasons ?? [];
  if (!review) return null;
  return (
    <div className="border-t border-stone-200 bg-white p-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
        {(["include", "maybe", "exclude"] as Decision[]).map((d) => (
          <Button key={d} variant={d} size="lg" disabled={!canEdit}
            className={clsx(mine?.decision === d && "ring-2 ring-current ring-offset-1")}
            onClick={() => decide([article.id], mine?.decision === d ? null : d, d === "exclude" ? reasons : [])}>
            {d === "include" ? <Check size={15} /> : d === "maybe" ? <HelpCircle size={15} /> : <X size={15} />}
            {d[0].toUpperCase() + d.slice(1)}
          </Button>
        ))}
        <Popover up trigger={(open, toggle) => (
          <Button size="lg" className="w-full" onClick={toggle} disabled={!canEdit}>
            <MessageSquare size={15} /> Reason{reasons.length ? ` (${reasons.length})` : ""}
          </Button>
        )}>
          {() => (
            <div className="w-72">
              <p className="mb-1 px-1 text-xs text-stone-500">Exclusion reasons (choosing one marks the article excluded)</p>
              <div className="max-h-64 overflow-y-auto">
                {review.exclusion_reasons.map((r) => (
                  <label key={r} className="flex items-center gap-2 rounded px-1 py-1 hover:bg-stone-50">
                    <input type="checkbox" checked={reasons.includes(r)} onChange={(e) => {
                      const next = e.target.checked ? [...reasons, r] : reasons.filter((x) => x !== r);
                      decide([article.id], next.length || mine?.decision === "exclude" ? "exclude" : mine?.decision ?? null, next, false);
                    }} />
                    {r}
                  </label>
                ))}
              </div>
              <form className="mt-1 flex gap-1 border-t border-stone-100 pt-2" onSubmit={async (e) => {
                e.preventDefault();
                const r = newReason.trim();
                if (!r) return;
                if (!review.exclusion_reasons.includes(r)) await patchReview({ exclusion_reasons: [...review.exclusion_reasons, r] });
                await decide([article.id], "exclude", [...reasons, r], false);
                setNewReason("");
              }}>
                <Input value={newReason} onChange={(e) => setNewReason(e.target.value)} placeholder="New reason" className="py-1 text-xs" />
                <Button size="sm" type="submit"><Plus size={12} /></Button>
              </form>
            </div>
          )}
        </Popover>
        <Popover up align="right" trigger={(open, toggle) => (
          <Button size="lg" className="w-full" onClick={toggle} disabled={!canEdit}><Tag size={15} /> Label{labels.size ? ` (${labels.size})` : ""}</Button>
        )}>
          {() => (
            <div className="w-64">
              {review.labels.length === 0 && <p className="px-1 py-1 text-xs text-stone-500">Create a label to group articles (e.g. “RCT”, “check later”).</p>}
              {review.labels.map((l) => (
                <label key={l} className="flex items-center gap-2 rounded px-1 py-1 hover:bg-stone-50">
                  <input type="checkbox" checked={labels.has(l)} onChange={async (e) => {
                    await toggleLabel(reviewId, [article.id], l, e.target.checked);
                    reload(["labels"]);
                  }} />
                  {l}
                </label>
              ))}
              <form className="mt-1 flex gap-1 border-t border-stone-100 pt-2" onSubmit={async (e) => {
                e.preventDefault();
                const l = newLabel.trim();
                if (!l) return;
                if (!review.labels.includes(l)) await patchReview({ labels: [...review.labels, l] });
                await toggleLabel(reviewId, [article.id], l, true);
                reload(["labels"]);
                setNewLabel("");
              }}>
                <Input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder="New label" className="py-1 text-xs" />
                <Button size="sm" type="submit"><Plus size={12} /></Button>
              </form>
            </div>
          )}
        </Popover>
      </div>
      <form className="mt-2 flex items-center gap-2" onSubmit={async (e) => {
        e.preventDefault();
        if (!note.trim()) return;
        await addNote(reviewId, article.id, stage, note.trim());
        setNote("");
        reload(["notes"]);
      }}>
        <Avatar name={me.email} id={me.id} />
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" disabled={!canEdit} />
        <Button type="submit" variant="ghost" disabled={!note.trim()}><Send size={15} /></Button>
      </form>
    </div>
  );
}
