"use client";
import { ChevronLeft, ChevronRight, Download, ExternalLink, Highlighter, MoreVertical, Plus, Search, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AddArticlesDialog } from "@/components/add-articles";
import { SendToExtraction } from "@/components/extract/send-to-extraction";
import { ArticlePdfDrop, AttachPdfButton, PdfViewer } from "@/components/fulltext-panel";
import { Popover } from "@/components/popover";
import { useReview } from "@/components/review-context";
import { Badge, Button, Empty, Input, Label, Select, Textarea, Toggle, clsx, toast } from "@/components/ui";
import { articleRow, download, toCSV } from "@/lib/export";
import { fetchAll, sb } from "@/lib/supabase";
import type { Answer, AnswerType, Article, Question } from "@/lib/types";

const TYPES: { value: AnswerType; label: string }[] = [
  { value: "text", label: "Short text" },
  { value: "long_text", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "single_choice", label: "Single choice" },
  { value: "multi_choice", label: "Multiple choice" },
  { value: "yes_no", label: "Yes / No" },
  { value: "date", label: "Date" },
];
const STATUS = { not_started: "Not started", in_progress: "In progress", completed: "Completed" } as const;

export default function ExtractionPage() {
  const { articles, review, reviewId, canEdit, reload } = useReview();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [filter, setFilter] = useState("");
  const [q, setQ] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [qPanel, setQPanel] = useState<Question | "new" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [sendOpen, setSendOpen] = useState(false);

  const load = useCallback(async () => {
    const qs = await sb().from("extraction_questions").select("*").eq("review_id", reviewId).order("position").order("created_at");
    setQuestions((qs.data ?? []) as Question[]);
    setAnswers(await fetchAll<Answer>((a, b) => sb().from("extraction_answers").select("*").eq("review_id", reviewId).range(a, b)));
  }, [reviewId]);
  useEffect(() => { load(); }, [load]);

  const pool = useMemo(() => articles.filter((a) => a.in_extraction), [articles]);
  const list = pool.filter((a) => (!filter || a.extraction_status === filter) && (!q || a.title.toLowerCase().includes(q.toLowerCase())));
  const ans = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const x of answers) m.set(`${x.article_id}|${x.question_id}`, x.answers);
    return m;
  }, [answers]);
  const groups = [...new Set(questions.map((x) => x.group_name))];

  function exportCsv() {
    const rows = list.map((a) => articleRow(a, {
      extraction_status: STATUS[a.extraction_status],
      ...Object.fromEntries(questions.map((x) => [x.column_title, (ans.get(`${a.id}|${x.id}`) ?? []).join(" | ")])),
    }));
    download("data_extraction.csv", toCSV(rows), "text/csv;charset=utf-8");
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-3 py-2">
        <span className="font-semibold">Showing {list.length} {filter ? STATUS[filter as keyof typeof STATUS].toLowerCase() : ""} articles</span>
        <span className="text-xs text-stone-500">{pool.filter((a) => a.extraction_status === "completed").length} of {pool.length} completed</span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative"><Search size={14} className="absolute left-2.5 top-2.5 text-stone-400" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles" className="w-52 py-1.5 pl-8" /></div>
          <Select value={filter} onChange={setFilter} placeholder="All statuses" className="py-1.5" options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} />
          {canEdit && <Button onClick={() => setAddOpen(true)}><Plus size={14} /> Add articles</Button>}
          {canEdit && <Button onClick={() => setQPanel("new")}><Plus size={14} /> Add question</Button>}
          <Button onClick={exportCsv} disabled={!list.length}><Download size={14} /> Export</Button>
          <Button onClick={() => setSendOpen(true)} disabled={!pool.length} title="Read and highlight these PDFs in the Extraction workspace"><Highlighter size={14} /> Send to Extraction</Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="scroll-thin min-w-0 flex-1 overflow-auto bg-white">
          {!pool.length ? (
            <Empty title="No articles in data extraction yet" action={canEdit && <Button variant="primary" onClick={() => setAddOpen(true)}>Add articles</Button>}>
              Add the articles you included at screening, then create the questions (columns) you want to extract.
            </Empty>
          ) : (
            <table className="w-max min-w-full text-left">
              <thead className="sticky top-0 z-10 bg-stone-50 text-xs text-stone-500">
                <tr>
                  <th className="sticky left-0 z-10 w-80 bg-stone-50 px-3 py-2">Title</th>
                  <th className="w-36 px-2">Full text</th>
                  <th className="w-28 px-2">Status</th>
                  {questions.map((x) => (
                    <th key={x.id} className="w-48 px-2">
                      <div className="flex items-center gap-1">
                        <span className="truncate" title={x.question}>{x.column_title}{x.required && <span className="text-rose-500">*</span>}</span>
                        {canEdit && (
                          <Popover align="right" trigger={(o, t) => <button onClick={t} className="rounded p-0.5 hover:bg-stone-200"><MoreVertical size={12} /></button>}>
                            {(close) => (
                              <div className="flex flex-col text-sm font-normal text-ink">
                                <button className="rounded px-2 py-1 text-left hover:bg-stone-50" onClick={() => { setQPanel(x); close(); }}>Edit question</button>
                                <button className="rounded px-2 py-1 text-left text-rose-700 hover:bg-rose-50" onClick={async () => {
                                  close();
                                  if (!confirm(`Delete "${x.column_title}" and all its answers?`)) return;
                                  await sb().from("extraction_questions").delete().eq("id", x.id);
                                  load();
                                }}>Delete</button>
                              </div>
                            )}
                          </Popover>
                        )}
                      </div>
                      <span className="font-normal text-stone-400">{x.group_name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((a) => (
                  <tr key={a.id} className="border-t border-stone-100 hover:bg-stone-50">
                    <td className="sticky left-0 w-80 max-w-80 bg-white px-3 py-2">
                      <button onClick={() => setOpenId(a.id)} className="line-clamp-2 text-left hover:text-brand-700" title="Open extraction form">
                        <span className="text-stone-400">{a.seq} </span>{a.title}
                      </button>
                    </td>
                    <td className="px-2">{a.pdf_path ? <Badge tone="brand">Attached</Badge> : canEdit ? <AttachPdfButton article={a} onChange={() => reload(["articles"])} /> : "—"}</td>
                    <td className="px-2"><Badge tone={a.extraction_status === "completed" ? "green" : a.extraction_status === "in_progress" ? "amber" : "stone"}>{STATUS[a.extraction_status]}</Badge></td>
                    {questions.map((x) => (
                      <td key={x.id} className="max-w-48 truncate px-2 cursor-pointer" onClick={() => setOpenId(a.id)} title={(ans.get(`${a.id}|${x.id}`) ?? []).join(" | ")}>
                        {(ans.get(`${a.id}|${x.id}`) ?? []).join(" | ")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {qPanel && (
          <QuestionPanel key={typeof qPanel === "string" ? "new" : qPanel.id} reviewId={reviewId} question={qPanel === "new" ? null : qPanel} groups={groups}
            position={questions.length} onClose={() => setQPanel(null)} onSaved={() => { load(); setQPanel(null); }} />
        )}
      </div>

      <AddArticlesDialog open={addOpen} onClose={() => setAddOpen(false)} target="in_extraction" />
      <SendToExtraction open={sendOpen} onClose={() => setSendOpen(false)} reviewId={reviewId} reviewTitle={review?.title ?? "Extraction"} articles={pool} />
      {openId && (
        <ExtractionForm articleId={openId} list={list} questions={questions} answers={ans} onNavigate={setOpenId}
          onClose={() => { setOpenId(null); load(); }} onSaved={load} />
      )}
    </div>
  );
}

function QuestionPanel({ reviewId, question, groups, position, onClose, onSaved }: {
  reviewId: string; question: Question | null; groups: string[]; position: number; onClose: () => void; onSaved: () => void;
}) {
  const [f, setF] = useState({
    column_title: question?.column_title ?? "",
    question: question?.question ?? "",
    required: question?.required ?? false,
    answer_type: question?.answer_type ?? ("" as AnswerType | ""),
    options: (question?.options ?? []).join("\n"),
    group_name: question?.group_name ?? groups[0] ?? "",
  });
  const choice = f.answer_type === "single_choice" || f.answer_type === "multi_choice";
  const valid = f.column_title.trim() && f.question.trim() && f.answer_type && f.group_name.trim() && (!choice || f.options.trim());
  async function save() {
    const row = {
      review_id: reviewId, column_title: f.column_title.trim(), question: f.question.trim(), required: f.required,
      answer_type: f.answer_type, group_name: f.group_name.trim(),
      options: choice ? f.options.split("\n").map((x) => x.trim()).filter(Boolean) : [],
    };
    const r = question
      ? await sb().from("extraction_questions").update(row).eq("id", question.id)
      : await sb().from("extraction_questions").insert({ ...row, position });
    if (r.error) return toast(r.error.message, "error");
    onSaved();
  }
  return (
    <aside className="scroll-thin w-96 shrink-0 space-y-3 overflow-y-auto border-l border-stone-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{question ? "Edit question" : "Add new question"}</h3>
        <button onClick={onClose} className="rounded p-1 text-stone-500 hover:bg-stone-100"><X size={16} /></button>
      </div>
      <p className="text-xs text-stone-500">Required fields are marked with an asterisk.</p>
      <div><Label required>Column title</Label><Input value={f.column_title} onChange={(e) => setF({ ...f, column_title: e.target.value })} placeholder="e.g. Study design" /></div>
      <div><Label required>Question</Label><Textarea rows={3} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} placeholder="e.g. What interventions did participants receive?" /></div>
      <Toggle checked={f.required} onChange={(v) => setF({ ...f, required: v })} label={<span className="text-sm">Required question</span>} />
      <div><Label required>Answer type</Label><Select className="w-full" value={f.answer_type} onChange={(v) => setF({ ...f, answer_type: v as AnswerType })} placeholder="Select answer type" options={TYPES} /></div>
      {choice && <div><Label required>Options (one per line)</Label><Textarea rows={4} value={f.options} onChange={(e) => setF({ ...f, options: e.target.value })} placeholder={"RCT\nCohort\nCross-sectional"} /></div>}
      <div>
        <Label required>Group under</Label>
        <Input list="groups" value={f.group_name} onChange={(e) => setF({ ...f, group_name: e.target.value })} placeholder="e.g. Method, Population, Result" />
        <datalist id="groups">{[...new Set([...groups, "General", "Method", "Population", "Intervention", "Outcome", "Result"])].map((g) => <option key={g} value={g} />)}</datalist>
      </div>
      <Button variant="primary" className="w-full" disabled={!valid} onClick={save}>{question ? "Save question" : "Add question"}</Button>
    </aside>
  );
}

function AnswerInput({ q, values, onChange, disabled }: { q: Question; values: string[]; onChange: (v: string[]) => void; disabled: boolean }) {
  const vals = values.length ? values : [""];
  if (q.answer_type === "single_choice" || q.answer_type === "yes_no") {
    const opts = q.answer_type === "yes_no" ? ["Yes", "No", "Unclear"] : q.options;
    return (
      <div className="flex flex-wrap gap-1.5">
        {opts.map((o) => (
          <button key={o} type="button" disabled={disabled} onClick={() => onChange(values[0] === o ? [] : [o])}
            className={clsx("rounded-lg border px-2.5 py-1", values[0] === o ? "border-brand-500 bg-brand-50 text-brand-700" : "border-stone-300 hover:bg-stone-50")}>{o}</button>
        ))}
      </div>
    );
  }
  if (q.answer_type === "multi_choice") {
    return (
      <div className="space-y-1">
        {q.options.map((o) => (
          <label key={o} className="flex items-center gap-2">
            <input type="checkbox" disabled={disabled} checked={values.includes(o)} onChange={(e) => onChange(e.target.checked ? [...values, o] : values.filter((x) => x !== o))} />{o}
          </label>
        ))}
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      {vals.map((v, i) => (
        <div key={i} className="flex gap-1">
          {q.answer_type === "long_text" ? (
            <Textarea rows={3} disabled={disabled} value={v} placeholder="Enter your answer here" onChange={(e) => onChange(vals.map((x, j) => (j === i ? e.target.value : x)))} />
          ) : (
            <Input disabled={disabled} type={q.answer_type === "number" ? "number" : q.answer_type === "date" ? "date" : "text"} value={v} placeholder="Enter your answer here"
              onChange={(e) => onChange(vals.map((x, j) => (j === i ? e.target.value : x)))} />
          )}
          {vals.length > 1 && <button type="button" className="text-stone-400 hover:text-rose-600" onClick={() => onChange(vals.filter((_, j) => j !== i))}><X size={14} /></button>}
        </div>
      ))}
      {!disabled && <button type="button" className="inline-flex items-center gap-1 text-xs text-stone-600 hover:text-ink" onClick={() => onChange([...vals, ""])}><Plus size={12} /> Add answer</button>}
    </div>
  );
}

function ExtractionForm({ articleId, list, questions, answers, onNavigate, onClose, onSaved }: {
  articleId: string; list: Article[]; questions: Question[]; answers: Map<string, string[]>;
  onNavigate: (id: string) => void; onClose: () => void; onSaved: () => void;
}) {
  const { articles, review, reviewId, canEdit, reload } = useReview();
  const a = articles.find((x) => x.id === articleId)!;
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    setDraft(Object.fromEntries(questions.map((q) => [q.id, answers.get(`${articleId}|${q.id}`) ?? []])));
    setDirty(false);
  }, [articleId, questions, answers]);
  const i = list.findIndex((x) => x.id === articleId);
  const groups = [...new Set(questions.map((q) => q.group_name))];

  async function save(complete: boolean) {
    const rows = questions.map((q) => ({ review_id: reviewId, article_id: articleId, question_id: q.id, answers: (draft[q.id] ?? []).map((s) => s.trim()).filter(Boolean) }));
    if (complete) {
      const missing = questions.filter((q) => q.required && !rows.find((r) => r.question_id === q.id)?.answers.length);
      if (missing.length) return toast(`Answer the required questions first: ${missing.map((m) => m.column_title).join(", ")}`, "error");
    }
    const r = await sb().from("extraction_answers").upsert(rows, { onConflict: "article_id,question_id" });
    if (r.error) return toast(r.error.message, "error");
    const status = complete ? "completed" : rows.some((x) => x.answers.length) ? "in_progress" : "not_started";
    await sb().from("articles").update({ extraction_status: status }).eq("id", articleId);
    setDirty(false);
    toast(complete ? "Marked as completed." : "Saved.");
    onSaved();
    reload(["articles"]);
    if (complete && list[i + 1]) onNavigate(list[i + 1].id);
  }

  if (!a) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white">
      <div className="flex items-center gap-2 border-b border-stone-200 px-3 py-2">
        <Button size="sm" variant="ghost" disabled={i <= 0} onClick={() => onNavigate(list[i - 1].id)}><ChevronLeft size={16} /></Button>
        <Button size="sm" variant="ghost" disabled={i >= list.length - 1} onClick={() => onNavigate(list[i + 1].id)}><ChevronRight size={16} /></Button>
        <span className="truncate font-medium">{a.title}</span>
        <span className="text-xs text-stone-500">{i + 1} / {list.length}</span>
        <button className="ml-auto rounded p-1 hover:bg-stone-100" onClick={() => { if (!dirty || confirm("Discard unsaved changes?")) onClose(); }}><X size={18} /></button>
      </div>
      <div className="flex min-h-0 flex-1">
        <ArticlePdfDrop article={a} onChange={() => reload(["articles"])} disabled={!canEdit} className="flex min-w-0 flex-1 flex-col gap-2 bg-stone-50 p-3">
          <div className="flex items-center gap-2">
            {a.pdf_path ? <span className="text-xs text-stone-500">{a.pdf_name}</span> : canEdit && <AttachPdfButton article={a} onChange={() => reload(["articles"])} />}
            {a.doi && <a className="inline-flex items-center gap-1 text-xs text-brand-700" href={`https://doi.org/${a.doi}`} target="_blank" rel="noreferrer">DOI <ExternalLink size={11} /></a>}
            <Button size="sm" className="ml-auto" disabled title="Automatic extraction uses an AI model. It is optional and not set up yet."><Sparkles size={13} /> Auto extraction</Button>
          </div>
          <div className="min-h-0 flex-1">
            {a.pdf_path ? <PdfViewer path={a.pdf_path} /> : (
              <div className="h-full overflow-y-auto rounded-lg border border-stone-200 bg-white p-4">
                <p className="mb-2 text-xs text-stone-500">No PDF attached. Showing the abstract.{canEdit && " Drag a PDF here to attach it."}</p>
                <h2 className="mb-2 font-semibold">{a.title}</h2>
                <p className="whitespace-pre-line leading-relaxed">{a.abstract || "No abstract."}</p>
              </div>
            )}
          </div>
        </ArticlePdfDrop>
        <div className="flex w-[420px] shrink-0 flex-col border-l border-stone-200">
          <div className="scroll-thin flex-1 space-y-4 overflow-y-auto p-4">
            {!questions.length && <p className="text-stone-500">No questions yet. Close this view and use “Add question”.</p>}
            {groups.map((g) => (
              <section key={g}>
                <h3 className="mb-2 font-semibold">{g}</h3>
                <div className="space-y-3">
                  {questions.filter((q) => q.group_name === g).map((q) => (
                    <div key={q.id}>
                      <p className="text-xs font-semibold text-stone-700">{q.column_title}{q.required && <span className="text-rose-500"> *</span>}</p>
                      <p className="mb-1 text-xs text-stone-500">{q.question}</p>
                      <AnswerInput q={q} disabled={!canEdit} values={draft[q.id] ?? []} onChange={(v) => { setDraft({ ...draft, [q.id]: v }); setDirty(true); }} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
          {canEdit && (
            <div className="space-y-2 border-t border-stone-200 p-3">
              <Button className="w-full" disabled={!dirty} onClick={() => save(false)}>Save changes</Button>
              <Button variant="primary" className="w-full" onClick={() => save(true)}>Mark as completed</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
