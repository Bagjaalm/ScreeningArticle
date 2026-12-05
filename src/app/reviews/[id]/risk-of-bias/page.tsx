"use client";
import { ChevronLeft, ChevronRight, ChevronDown, Download, Plus, Star, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AddArticlesDialog } from "@/components/add-articles";
import { ArticlePdfDrop, AttachPdfButton, PdfViewer } from "@/components/fulltext-panel";
import { Popover } from "@/components/popover";
import { useReview } from "@/components/review-context";
import { Badge, Button, Empty, Select, Textarea, clsx, toast } from "@/components/ui";
import { articleRow, download, toCSV } from "@/lib/export";
import {
  MMAT, MMAT_RESPONSES, MMAT_SCREENING, NOS, ROB2, ROB2_JUDGEMENTS, ROBINS_I, ROBINS_JUDGEMENTS, SIGNAL_RESPONSES, TOOL_LABEL,
  computeOverall, nosScore, riskTone, rob2SuggestD1, variantLabel, type Domain, type ToolId,
} from "@/lib/rob-tools";
import { fetchAll, sb } from "@/lib/supabase";
import type { Article, RobAssessment } from "@/lib/types";

const JUDGE_COLORS: Record<string, string> = {
  Low: "bg-emerald-500", "Some concerns": "bg-amber-400", Moderate: "bg-amber-400", High: "bg-rose-500", Serious: "bg-rose-500",
  Critical: "bg-violet-700", "No information": "bg-stone-300",
};

export default function RobPage() {
  const { articles, reviewId, canEdit, reload } = useReview();
  const [rows, setRows] = useState<RobAssessment[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<"table" | "summary">("table");
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    setRows(await fetchAll<RobAssessment>((a, b) => sb().from("rob_assessments").select("*").eq("review_id", reviewId).range(a, b)));
  }, [reviewId]);
  useEffect(() => { load(); }, [load]);

  const byArticle = useMemo(() => new Map(rows.map((r) => [r.article_id, r])), [rows]);
  const pool = useMemo(() => articles.filter((a) => a.in_rob), [articles]);
  const list = pool.filter((a) => {
    const r = byArticle.get(a.id);
    if (filter === "not_started") return !r;
    if (filter === "in_progress") return r?.status === "in_progress";
    if (filter === "completed") return r?.status === "completed";
    return true;
  });

  async function setTool(a: Article, tool: ToolId, variant = "") {
    const existing = byArticle.get(a.id);
    if (existing && (existing.tool !== tool || existing.variant !== variant) && Object.keys(existing.answers).length + Object.keys(existing.judgements).length > 0) {
      if (!confirm("Changing the tool clears this article's current assessment. Continue?")) return;
    }
    const r = await sb().from("rob_assessments").upsert(
      { review_id: reviewId, article_id: a.id, tool, variant, answers: {}, judgements: {}, overall: "", status: "in_progress" },
      { onConflict: "article_id" },
    );
    if (r.error) return toast(r.error.message, "error");
    await load();
    setOpenId(a.id);
  }

  function exportCsv() {
    const out = list.map((a) => {
      const r = byArticle.get(a.id);
      const base = articleRow(a, { tool: r ? TOOL_LABEL[r.tool as ToolId] : "", variant: r ? variantLabel(r.tool, r.variant) : "", overall: r?.overall ?? "", status: r?.status ?? "not started" });
      const extra: Record<string, string> = {};
      if (r) {
        for (const [k, v] of Object.entries(r.judgements)) extra[`judgement ${k}`] = v;
        for (const [k, v] of Object.entries(r.answers)) extra[`answer ${k}`] = v;
      }
      return { ...base, ...extra };
    });
    download("risk_of_bias.csv", toCSV(out), "text/csv;charset=utf-8");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
        <span className="font-semibold">Showing {list.length} articles</span>
        <span className="text-xs text-stone-500">{rows.filter((r) => r.status === "completed").length} of {pool.length} assessed</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-stone-100 p-0.5 text-xs">
            {(["table", "summary"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} className={clsx("rounded-md px-2.5 py-1", view === v && "bg-white font-semibold shadow-sm")}>{v === "summary" ? "Traffic-light summary" : "Articles"}</button>
            ))}
          </div>
          <Select value={filter} onChange={setFilter} placeholder="All articles" className="py-1.5" options={[
            { value: "not_started", label: "Not started" }, { value: "in_progress", label: "In progress" }, { value: "completed", label: "Completed" },
          ]} />
          {canEdit && <Button onClick={() => setAddOpen(true)}><Plus size={14} /> Add articles</Button>}
          {canEdit && <Button onClick={() => { const next = list.find((a) => byArticle.get(a.id) && byArticle.get(a.id)!.status !== "completed"); if (next) setOpenId(next.id); else toast("Choose a tool for an article first."); }}>Start assessment</Button>}
          <Button onClick={exportCsv} disabled={!list.length}><Download size={14} /> Export</Button>
        </div>
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-auto bg-white">
        {!pool.length ? (
          <Empty title="No articles in risk of bias yet" action={canEdit && <Button variant="primary" onClick={() => setAddOpen(true)}>Add articles</Button>}>
            Add included articles, pick a tool for each one (RoB 2, ROBINS-I, MMAT or Newcastle–Ottawa), then assess.
          </Empty>
        ) : view === "summary" ? (
          <Summary list={list} byArticle={byArticle} />
        ) : (
          <table className="w-full text-left">
            <thead className="sticky top-0 z-10 bg-stone-50 text-xs text-stone-500">
              <tr><th className="px-3 py-2">Title</th><th className="w-36">Full text</th><th className="w-72">Tool</th><th className="w-48">Overall risk / quality</th><th className="w-28">Status</th><th className="w-24" /></tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const r = byArticle.get(a.id);
                return (
                  <tr key={a.id} className="border-t border-stone-100 hover:bg-stone-50">
                    <td className="px-3 py-2"><p className="line-clamp-2"><span className="text-stone-400">{a.seq} </span>{a.title}</p></td>
                    <td>{a.pdf_path ? <Badge tone="brand">Attached</Badge> : canEdit ? <AttachPdfButton article={a} onChange={() => reload(["articles"])} /> : "—"}</td>
                    <td>
                      <ToolPicker disabled={!canEdit} current={r ? `${TOOL_LABEL[r.tool as ToolId]}${r.variant ? ` · ${variantLabel(r.tool, r.variant)}` : ""}` : ""} onPick={(t, v) => setTool(a, t, v)} />
                    </td>
                    <td>{r?.overall ? <Badge tone={riskTone(r.overall)}>{r.overall}</Badge> : <span className="text-xs text-stone-400">—</span>}</td>
                    <td><Badge tone={r?.status === "completed" ? "green" : r ? "amber" : "stone"}>{r?.status === "completed" ? "Completed" : r ? "In progress" : "Not started"}</Badge></td>
                    <td>{r && <Button size="sm" onClick={() => setOpenId(a.id)}>{r.status === "completed" ? "View" : "Assess"}</Button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <AddArticlesDialog open={addOpen} onClose={() => setAddOpen(false)} target="in_rob" />
      {openId && byArticle.get(openId) && (
        <RobForm key={openId} article={articles.find((x) => x.id === openId)!} assessment={byArticle.get(openId)!}
          list={list.filter((a) => byArticle.has(a.id))} onNavigate={setOpenId} onClose={() => setOpenId(null)} onSaved={load} />
      )}
    </div>
  );
}

function ToolPicker({ current, onPick, disabled }: { current: string; onPick: (t: ToolId, v?: string) => void; disabled?: boolean }) {
  const [sub, setSub] = useState<"" | "mmat" | "nos">("");
  return (
    <Popover trigger={(o, t) => (
      <Button size="sm" onClick={t} disabled={disabled} className="max-w-72 justify-between">
        <span className="truncate">{current || "Select tool"}</span> <ChevronDown size={13} />
      </Button>
    )}>
      {(close) => (
        <div className="flex gap-1">
          <div className="flex w-56 flex-col">
            <button className="rounded px-2 py-1.5 text-left hover:bg-stone-50" onClick={() => { onPick("rob2"); close(); }}>{TOOL_LABEL.rob2}</button>
            <button className={clsx("flex items-center justify-between rounded px-2 py-1.5 text-left hover:bg-stone-50", sub === "mmat" && "bg-stone-100")} onMouseEnter={() => setSub("mmat")} onClick={() => setSub("mmat")}>MMAT (2018) <ChevronRight size={13} /></button>
            <button className={clsx("flex items-center justify-between rounded px-2 py-1.5 text-left hover:bg-stone-50", sub === "nos" && "bg-stone-100")} onMouseEnter={() => setSub("nos")} onClick={() => setSub("nos")}>Newcastle–Ottawa <ChevronRight size={13} /></button>
            <button className="rounded px-2 py-1.5 text-left hover:bg-stone-50" onClick={() => { onPick("robins_i"); close(); }}>{TOOL_LABEL.robins_i}</button>
          </div>
          {sub && (
            <div className="flex w-60 flex-col border-l border-stone-100 pl-1">
              {(sub === "mmat" ? MMAT : NOS).map((v) => (
                <button key={v.id} className="rounded px-2 py-1.5 text-left hover:bg-stone-50" onClick={() => { onPick(sub, v.id); close(); }}>{v.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}

function Summary({ list, byArticle }: { list: Article[]; byArticle: Map<string, RobAssessment> }) {
  const sections = [
    { tool: "rob2", domains: ROB2, title: TOOL_LABEL.rob2 },
    { tool: "robins_i", domains: ROBINS_I, title: TOOL_LABEL.robins_i },
  ];
  const others = list.filter((a) => ["mmat", "nos"].includes(byArticle.get(a.id)?.tool ?? ""));
  return (
    <div className="space-y-6 p-4">
      {sections.map(({ tool, domains, title }) => {
        const rows = list.filter((a) => byArticle.get(a.id)?.tool === tool);
        if (!rows.length) return null;
        return (
          <section key={tool}>
            <h3 className="mb-2 font-semibold">{title}</h3>
            <table className="text-left">
              <thead className="text-xs text-stone-500">
                <tr><th className="w-80 py-1">Study</th>{domains.map((d, i) => <th key={d.id} className="w-12 text-center" title={d.name}>D{i + 1}</th>)}<th className="w-20 text-center">Overall</th></tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const r = byArticle.get(a.id)!;
                  return (
                    <tr key={a.id}>
                      <td className="max-w-80 truncate py-1 pr-2">{a.authors[0]?.split(/[ ,]/)[0] ?? `#${a.seq}`} {a.year} · <span className="text-stone-500">{a.title}</span></td>
                      {domains.map((d) => <td key={d.id} className="text-center"><Dot j={r.judgements[d.id]} /></td>)}
                      <td className="text-center"><Dot j={r.overall} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-stone-500">{domains.map((d, i) => `D${i + 1}: ${d.name}`).join(" · ")}</p>
          </section>
        );
      })}
      {others.length > 0 && (
        <section>
          <h3 className="mb-2 font-semibold">MMAT and Newcastle–Ottawa</h3>
          <table className="text-left">
            <tbody>
              {others.map((a) => {
                const r = byArticle.get(a.id)!;
                return (
                  <tr key={a.id}><td className="max-w-96 truncate py-1 pr-4">{a.authors[0]?.split(/[ ,]/)[0] ?? `#${a.seq}`} {a.year} · <span className="text-stone-500">{a.title}</span></td>
                    <td className="pr-4 text-xs text-stone-500">{TOOL_LABEL[r.tool as ToolId]} · {variantLabel(r.tool, r.variant)}</td>
                    <td>{r.overall ? <Badge tone={riskTone(r.overall)}>{r.overall}</Badge> : "—"}</td></tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
      <div className="flex flex-wrap gap-3 text-xs">
        {Object.entries(JUDGE_COLORS).map(([k, c]) => <span key={k} className="inline-flex items-center gap-1"><i className={clsx("h-3 w-3 rounded-full", c)} /> {k}</span>)}
      </div>
    </div>
  );
}

function Dot({ j }: { j?: string }) {
  if (!j) return <span className="inline-block h-5 w-5 rounded-full border border-dashed border-stone-300" />;
  const sym = j === "Low" ? "+" : j === "High" || j === "Serious" || j === "Critical" ? "−" : j === "No information" ? "?" : "!";
  return <span title={j} className={clsx("inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold text-white", JUDGE_COLORS[j] ?? "bg-stone-300")}>{sym}</span>;
}

function RobForm({ article: a, assessment, list, onNavigate, onClose, onSaved }: {
  article: Article; assessment: RobAssessment; list: Article[]; onNavigate: (id: string) => void; onClose: () => void; onSaved: () => void;
}) {
  const { canEdit, reload } = useReview();
  const [answers, setAnswers] = useState<Record<string, string>>(assessment.answers ?? {});
  const [judgements, setJudgements] = useState<Record<string, string>>(assessment.judgements ?? {});
  const [dirty, setDirty] = useState(false);
  const tool = assessment.tool as ToolId;
  const auto = computeOverall(tool, assessment.variant, answers, judgements);
  const overall = judgements.__override || auto;
  const i = list.findIndex((x) => x.id === a.id);

  const setA = (k: string, v: string) => { setAnswers((p) => ({ ...p, [k]: v })); setDirty(true); };
  const setJ = (k: string, v: string) => { setJudgements((p) => ({ ...p, [k]: v })); setDirty(true); };

  async function save(complete: boolean) {
    if (complete && !overall) return toast("Finish every domain or item before completing.", "error");
    const r = await sb().from("rob_assessments").update({ answers, judgements, overall, status: complete ? "completed" : "in_progress" }).eq("article_id", a.id);
    if (r.error) return toast(r.error.message, "error");
    setDirty(false);
    toast(complete ? "Assessment completed." : "Saved.");
    onSaved();
    if (complete && list[i + 1]) onNavigate(list[i + 1].id);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-stone-200 px-3 py-2">
        <Button size="sm" variant="ghost" disabled={i <= 0} onClick={() => onNavigate(list[i - 1].id)}><ChevronLeft size={16} /></Button>
        <Button size="sm" variant="ghost" disabled={i >= list.length - 1} onClick={() => onNavigate(list[i + 1].id)}><ChevronRight size={16} /></Button>
        <span className="truncate font-medium">{a.title}</span>
        <Badge tone="brand">{TOOL_LABEL[tool]}{assessment.variant && ` · ${variantLabel(tool, assessment.variant)}`}</Badge>
        <button className="ml-auto rounded p-1 hover:bg-stone-100" onClick={() => { if (!dirty || confirm("Discard unsaved changes?")) onClose(); }}><X size={18} /></button>
      </div>
      <div className="flex min-h-0 flex-1">
        <ArticlePdfDrop article={a} onChange={() => reload(["articles"])} disabled={!canEdit} className="flex min-w-0 flex-1 flex-col gap-2 bg-stone-50 p-3">
          {!a.pdf_path && canEdit && <div><AttachPdfButton article={a} onChange={() => reload(["articles"])} /></div>}
          <div className="min-h-0 flex-1">
            {a.pdf_path ? <PdfViewer path={a.pdf_path} /> : (
              <div className="h-full overflow-y-auto rounded-lg border border-stone-200 bg-white p-4">
                <h2 className="mb-2 font-semibold">{a.title}</h2>
                <p className="whitespace-pre-line leading-relaxed">{a.abstract || "No abstract."}</p>
              </div>
            )}
          </div>
        </ArticlePdfDrop>
        <div className="flex w-[480px] shrink-0 flex-col border-l border-stone-200">
          <div className="scroll-thin flex-1 space-y-5 overflow-y-auto p-4">
            {(tool === "rob2" || tool === "robins_i") && (
              <DomainForm domains={tool === "rob2" ? ROB2 : ROBINS_I} levels={tool === "rob2" ? ROB2_JUDGEMENTS : ROBINS_JUDGEMENTS}
                answers={answers} judgements={judgements} setA={setA} setJ={setJ} disabled={!canEdit}
                suggest={tool === "rob2" ? (d) => (d === "d1" ? rob2SuggestD1(answers) : "") : undefined} />
            )}
            {tool === "mmat" && <MmatForm variant={assessment.variant} answers={answers} setA={setA} disabled={!canEdit} />}
            {tool === "nos" && <NosForm variant={assessment.variant} answers={answers} setA={setA} disabled={!canEdit} />}
          </div>
          <div className="space-y-2 border-t border-stone-200 p-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-stone-600">Overall</span>
              {overall ? <Badge tone={riskTone(overall)}>{overall}</Badge> : <span className="text-xs text-stone-400">complete all items</span>}
              {(tool === "rob2" || tool === "robins_i") && canEdit && (
                <Select className="ml-auto py-1 text-xs" value={judgements.__override ?? ""} onChange={(v) => setJ("__override", v)} placeholder={`Use suggested${auto ? ` (${auto})` : ""}`}
                  options={tool === "rob2" ? ROB2_JUDGEMENTS : ROBINS_JUDGEMENTS} />
              )}
            </div>
            {canEdit && (
              <div className="grid grid-cols-2 gap-2">
                <Button disabled={!dirty} onClick={() => save(false)}>Save changes</Button>
                <Button variant="primary" onClick={() => save(true)}>Mark as completed</Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Choice({ value, options, onChange, disabled }: { value?: string; options: { value: string; label: string }[]; onChange: (v: string) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button key={o.value} type="button" disabled={disabled} onClick={() => onChange(value === o.value ? "" : o.value)} title={o.label}
          className={clsx("rounded-md border px-2 py-0.5 text-xs", value === o.value ? "border-brand-500 bg-brand-50 font-semibold text-brand-700" : "border-stone-300 hover:bg-stone-50")}>
          {o.value === o.label ? o.label : o.value}
        </button>
      ))}
    </div>
  );
}

function DomainForm({ domains, levels, answers, judgements, setA, setJ, disabled, suggest }: {
  domains: Domain[]; levels: string[]; answers: Record<string, string>; judgements: Record<string, string>;
  setA: (k: string, v: string) => void; setJ: (k: string, v: string) => void; disabled: boolean; suggest?: (d: string) => string;
}) {
  return (
    <>
      <p className="text-xs text-stone-500">Y = yes, PY = probably yes, PN = probably no, N = no, NI = no information, NA = not applicable. Answer the signalling questions, then judge each domain.</p>
      {domains.map((d, idx) => {
        const s = suggest?.(d.id);
        return (
          <section key={d.id} className="rounded-xl border border-stone-200 p-3">
            <h3 className="mb-2 font-semibold">D{idx + 1}. {d.name}</h3>
            <div className="space-y-2.5">
              {d.questions.map((q) => (
                <div key={q.id}>
                  <p className="mb-1 text-xs"><b>{q.id}</b> {q.text}</p>
                  <Choice value={answers[q.id]} options={SIGNAL_RESPONSES} onChange={(v) => setA(q.id, v)} disabled={disabled} />
                </div>
              ))}
            </div>
            <div className="mt-3 border-t border-stone-100 pt-2">
              <p className="mb-1 text-xs font-semibold">Risk-of-bias judgement {s && <span className="font-normal text-stone-500">· suggested: {s}</span>}</p>
              <Choice value={judgements[d.id]} options={levels.map((l) => ({ value: l, label: l }))} onChange={(v) => setJ(d.id, v)} disabled={disabled} />
              <Textarea rows={2} className="mt-2 text-xs" disabled={disabled} placeholder="Support for judgement (quotes, page numbers)" value={answers[`${d.id}_note`] ?? ""} onChange={(e) => setA(`${d.id}_note`, e.target.value)} />
            </div>
          </section>
        );
      })}
    </>
  );
}

function MmatForm({ variant, answers, setA, disabled }: { variant: string; answers: Record<string, string>; setA: (k: string, v: string) => void; disabled: boolean }) {
  const cat = MMAT.find((m) => m.id === variant);
  const opts = MMAT_RESPONSES.map((r) => ({ value: r, label: r }));
  const block = (q: { id: string; text: string }) => (
    <div key={q.id}>
      <p className="mb-1 text-xs"><b>{q.id}</b> {q.text}</p>
      <Choice value={answers[q.id]} options={opts} onChange={(v) => setA(q.id, v)} disabled={disabled} />
      <Textarea rows={1} className="mt-1 text-xs" disabled={disabled} placeholder="Comment" value={answers[`${q.id}_note`] ?? ""} onChange={(e) => setA(`${q.id}_note`, e.target.value)} />
    </div>
  );
  return (
    <>
      <section className="space-y-3 rounded-xl border border-stone-200 p-3">
        <h3 className="font-semibold">Screening questions (all study types)</h3>
        {MMAT_SCREENING.map(block)}
        {(answers.S1 === "No" || answers.S2 === "No") && <p className="text-xs text-amber-700">“No” or “Can't tell” to either screening question may mean this is not an empirical study, and further appraisal may not be feasible.</p>}
      </section>
      <section className="space-y-3 rounded-xl border border-stone-200 p-3">
        <h3 className="font-semibold">{cat?.label}</h3>
        {cat?.questions.map(block)}
      </section>
      <p className="text-xs text-stone-500">MMAT discourages a single overall score; the summary shows how many of the 5 criteria were met. Report each criterion too.</p>
    </>
  );
}

function NosForm({ variant, answers, setA, disabled }: { variant: string; answers: Record<string, string>; setA: (k: string, v: string) => void; disabled: boolean }) {
  const tool = NOS.find((n) => n.id === variant);
  const { sums, total } = nosScore(variant, answers);
  const sections = [...new Set(tool?.items.map((i) => i.section))];
  return (
    <>
      <div className="flex flex-wrap gap-2 text-xs">
        {sections.map((s) => <Badge key={s} tone="brand">{s}: {sums[s]}★</Badge>)}
        <Badge tone="violet">Total: {total}★</Badge>
      </div>
      {sections.map((s) => (
        <section key={s} className="space-y-3 rounded-xl border border-stone-200 p-3">
          <h3 className="font-semibold">{s}</h3>
          {tool?.items.filter((i) => i.section === s).map((it) => (
            <div key={it.id}>
              <p className="mb-1 text-xs font-semibold">{it.text}</p>
              <div className="space-y-0.5">
                {it.options.map((o) => (
                  <label key={o.label} className="flex items-start gap-2 text-xs">
                    <input type="radio" name={it.id} disabled={disabled} checked={answers[it.id] === o.label} onChange={() => setA(it.id, o.label)} className="mt-0.5" />
                    <span className="flex-1">{o.label}</span>
                    {o.stars > 0 && <span className="inline-flex text-amber-500">{Array.from({ length: o.stars }, (_, k) => <Star key={k} size={11} fill="currentColor" />)}</span>}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
