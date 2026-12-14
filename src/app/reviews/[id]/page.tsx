"use client";
import { Pencil, Trash2, UserPlus, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DOMAINS, REVIEW_TYPES } from "@/components/create-review";
import { DecisionImportDialog } from "@/components/decision-import";
import { ImportPanel } from "@/components/import-panel";
import { InviteForm } from "@/components/invite-form";
import { useReview } from "@/components/review-context";
import { Avatar, Badge, Button, Card, Input, Label, Modal, Select, Textarea, toast } from "@/components/ui";
import { detectDuplicates } from "@/lib/actions";
import { indexDecisions, statusOf } from "@/lib/status";
import { sb } from "@/lib/supabase";

const COLORS = { include: "#10b981", maybe: "#f59e0b", exclude: "#f43f5e", conflict: "#7c3aed", undecided: "#e7e5e4" };

function Donut({ parts, size = 120 }: { parts: [string, number][]; size?: number }) {
  const total = parts.reduce((a, [, n]) => a + n, 0) || 1;
  let acc = 0;
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#e7e5e4" strokeWidth={14} />
      {parts.map(([color, n]) => {
        const len = (n / total) * c;
        const el = (
          <circle key={color} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={14}
            strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        );
        acc += len;
        return el;
      })}
    </svg>
  );
}

export default function Overview() {
  const rv = useReview();
  const { review, articles, deleted, pairs, members, invites, batches, decisions, finals, me, canEdit, isOwner, reviewId, reload } = rv;
  const [importOpen, setImportOpen] = useState(false);
  const [decisionFile, setDecisionFile] = useState<File | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [seconds, setSeconds] = useState<Record<string, number>>({});

  useEffect(() => {
    sb().from("screening_sessions").select("user_id,seconds").eq("review_id", reviewId).then(({ data }) => {
      const m: Record<string, number> = {};
      for (const r of data ?? []) m[r.user_id] = (m[r.user_id] ?? 0) + r.seconds;
      setSeconds(m);
    });
  }, [reviewId]);

  const stats = useMemo(() => {
    const idx = indexDecisions(decisions, finals, "title_abstract");
    const team = { include: 0, maybe: 0, exclude: 0, conflict: 0, undecided: 0 };
    const per: Record<string, { include: number; maybe: number; exclude: number }> = {};
    for (const a of articles) {
      const s = statusOf(idx, a.id, me.id);
      team[s.status]++;
      for (const d of s.all) {
        per[d.user_id] ??= { include: 0, maybe: 0, exclude: 0 };
        per[d.user_id][d.decision]++;
      }
    }
    return { team, per };
  }, [articles, decisions, finals, me.id]);

  const unresolved = pairs.filter((p) => p.status === "unresolved").length;
  const mine = stats.per[me.id] ?? { include: 0, maybe: 0, exclude: 0 };
  const myDone = mine.include + mine.maybe + mine.exclude;
  const fmt = (s = 0) => `${String(Math.floor(s / 3600)).padStart(2, "0")} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;

  async function detect() {
    setDetecting(true);
    try {
      const n = await detectDuplicates(reviewId);
      await reload(["pairs"]);
      toast(n ? `${n} new possible duplicates found.` : "No new duplicates found.");
    } finally {
      setDetecting(false);
    }
  }

  async function deleteBatch(id: string, name: string) {
    if (!confirm(`Delete "${name}" and all its references (and their screening decisions)?`)) return;
    const r = await sb().from("import_batches").delete().eq("id", id);
    if (r.error) toast(r.error.message, "error");
    await reload(["articles", "batches", "pairs", "decisions"]);
  }

  if (!review) return null;
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        <Card
          title="Review info"
          actions={canEdit && <Button size="sm" onClick={() => setEditOpen(true)}><Pencil size={13} /> Edit</Button>}
        >
          <div className="grid gap-4 p-4 sm:grid-cols-3">
            <div><p className="text-xs text-stone-500">Review type</p><p className="font-medium">{review.review_type}</p></div>
            <div><p className="text-xs text-stone-500">Domain</p><p className="font-medium">{review.domain}</p></div>
            <div><p className="text-xs text-stone-500">Created</p><p className="font-medium">{new Date(review.created_at).toLocaleDateString()}</p></div>
            <div className="sm:col-span-3"><p className="text-xs text-stone-500">Description</p><p className="whitespace-pre-wrap">{review.description || <span className="text-stone-400">No description yet</span>}</p></div>
          </div>
        </Card>

        <Card title="Data summary">
          <div className="grid gap-3 p-4 md:grid-cols-4">
            <div className="flex flex-col rounded-lg border border-stone-200 p-3">
              <p className="text-xs text-stone-500">Imported references</p>
              <p className="my-2 text-3xl font-semibold">{articles.length + deleted.length}</p>
              {canEdit && <Button size="sm" onClick={() => setImportOpen(true)} className="mt-auto"><Upload size={13} /> Add references</Button>}
            </div>
            <div className="flex flex-col rounded-lg border border-stone-200 p-3">
              <p className="text-xs text-stone-500">Possible duplicates detected</p>
              <p className="my-2 text-3xl font-semibold">{pairs.length}</p>
              {canEdit && <Button size="sm" className="mt-auto" onClick={detect} disabled={detecting}>{detecting ? "Checking…" : "Detect duplicates"}</Button>}
            </div>
            <div className="flex flex-col rounded-lg border border-stone-200 p-3">
              <p className="text-xs text-stone-500">Unresolved duplicates</p>
              <p className="my-2 text-3xl font-semibold">{unresolved}</p>
              <Link href={`/reviews/${reviewId}/duplicates`} className="mt-auto">
                <Button size="sm" variant={unresolved ? "primary" : "secondary"} className="w-full">Resolve duplicates</Button>
              </Link>
            </div>
            <div className="rounded-lg border border-stone-200 p-3">
              <p className="mb-2 text-xs text-stone-500">Duplicates summary</p>
              {[
                ["Resolved", pairs.filter((p) => p.status === "resolved").length],
                ["Not duplicate", pairs.filter((p) => p.status === "not_duplicate").length],
                ["Deleted references", deleted.length],
              ].map(([l, n]) => (
                <div key={l} className="flex justify-between border-b border-stone-100 py-1 last:border-0"><span>{l}</span><b>{n}</b></div>
              ))}
            </div>
          </div>
          {batches.length > 0 && (
            <div className="border-t border-stone-100 px-4 py-3">
              <p className="mb-2 text-xs font-semibold text-stone-500">Imports</p>
              <ul className="space-y-1">
                {batches.map((b) => (
                  <li key={b.id} className="flex items-center gap-2">
                    <span className="truncate">{b.filename}</span>
                    <Badge>{b.format}</Badge>
                    {b.source && <Badge tone="blue">{b.source}</Badge>}
                    <span className="text-stone-500">{b.record_count} records</span>
                    <span className="text-xs text-stone-400">{new Date(b.created_at).toLocaleString()}</span>
                    {canEdit && (
                      <button className="ml-auto rounded p-1 text-stone-400 hover:text-rose-600" onClick={() => deleteBatch(b.id, b.filename)} title="Delete this import">
                        <Trash2 size={14} />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Review members" actions={canEdit && <Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus size={13} /> Invite members</Button>}>
          <table className="w-full text-left">
            <thead className="text-xs text-stone-500">
              <tr><th className="px-4 py-2">Name</th><th>Email</th><th>Role</th><th>Status</th>{isOwner && <th />}</tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.user_id} className="border-t border-stone-100">
                  <td className="px-4 py-2"><span className="inline-flex items-center gap-2"><Avatar name={m.full_name || m.email} id={m.user_id} />{m.full_name || "—"}</span></td>
                  <td>{m.email}</td>
                  <td>
                    {isOwner && m.user_id !== me.id ? (
                      <Select value={m.role} onChange={async (v) => {
                        const r = await sb().from("review_members").update({ role: v }).eq("review_id", reviewId).eq("user_id", m.user_id);
                        if (r.error) toast(r.error.message, "error");
                        reload(["members"]);
                      }} options={["owner", "collaborator", "viewer"]} className="py-1" />
                    ) : <span className="capitalize">{m.role}</span>}
                  </td>
                  <td><Badge tone="green">Active</Badge></td>
                  {isOwner && (
                    <td className="pr-4 text-right">
                      {m.user_id !== me.id && (
                        <button className="text-stone-400 hover:text-rose-600" title="Remove" onClick={async () => {
                          if (!confirm(`Remove ${m.email} from this review?`)) return;
                          await sb().from("review_members").delete().eq("review_id", reviewId).eq("user_id", m.user_id);
                          reload(["members"]);
                        }}><Trash2 size={14} /></button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {invites.map((i) => (
                <tr key={i.id} className="border-t border-stone-100 text-stone-500">
                  <td className="px-4 py-2">—</td><td>{i.email}</td><td className="capitalize">{i.role}</td><td><Badge tone="amber">Invited</Badge></td>
                  {isOwner && (
                    <td className="pr-4 text-right">
                      <button className="text-stone-400 hover:text-rose-600" title="Cancel invite" onClick={async () => {
                        await sb().from("review_invites").delete().eq("id", i.id);
                        reload(["members"]);
                      }}><Trash2 size={14} /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title={<>Screening progress <span className="text-xs font-normal text-stone-500">(title & abstract)</span></>}>
          <div className="grid gap-4 p-4 lg:grid-cols-2">
            <div className="space-y-4">
              <div className="rounded-lg border border-stone-200 p-3">
                <p className="mb-2 text-xs text-stone-500">{review.blind_mode ? "Your view (blind mode hides others' decisions)" : "Team summary"}</p>
                <div className="flex h-3 overflow-hidden rounded-full bg-stone-100">
                  {(["include", "maybe", "exclude", "conflict"] as const).map((k) => (
                    <div key={k} style={{ width: `${(stats.team[k] / (articles.length || 1)) * 100}%`, background: COLORS[k] }} />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                  {(["include", "maybe", "exclude", "conflict", "undecided"] as const).map((k) => (
                    <span key={k} className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ background: COLORS[k] }} />{k === "include" ? "Included" : k === "exclude" ? "Excluded" : k[0].toUpperCase() + k.slice(1)} {stats.team[k]}</span>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-stone-200 p-3">
                <p className="mb-2 text-xs text-stone-500">Your progress</p>
                <div className="flex items-center gap-6">
                  <div className="relative">
                    <Donut parts={[[COLORS.include, mine.include], [COLORS.maybe, mine.maybe], [COLORS.exclude, mine.exclude], [COLORS.undecided, Math.max(articles.length - myDone, 0)]]} />
                    <div className="absolute inset-0 flex flex-col items-center justify-center"><b className="text-lg">{myDone}</b><span className="text-[10px] text-stone-500">screened</span></div>
                  </div>
                  <div className="flex-1 space-y-1">
                    <div className="flex justify-between"><span className="text-emerald-700">Included</span><b>{mine.include}</b></div>
                    <div className="flex justify-between"><span className="text-amber-700">Maybe</span><b>{mine.maybe}</b></div>
                    <div className="flex justify-between"><span className="text-rose-700">Excluded</span><b>{mine.exclude}</b></div>
                    <div className="flex justify-between border-t border-stone-100 pt-1 text-stone-500"><span>Left to screen</span><b>{Math.max(articles.length - myDone, 0)}</b></div>
                    <div className="flex justify-between text-stone-500"><span>Time spent</span><b>{fmt(seconds[me.id])}</b></div>
                  </div>
                </div>
                <Link href={`/reviews/${reviewId}/screening`}><Button variant="primary" className="mt-3 w-full">{myDone ? "Continue screening" : "Start screening"}</Button></Link>
              </div>
            </div>
            <div className="rounded-lg border border-stone-200 p-3">
              <p className="mb-2 text-xs text-stone-500">Team progress</p>
              {review.blind_mode && <p className="mb-2 text-xs text-stone-500">Turn blind mode off to see everyone&apos;s decisions.</p>}
              <ul className="space-y-3">
                {members.map((m) => {
                  const p = stats.per[m.user_id];
                  const done = p ? p.include + p.maybe + p.exclude : 0;
                  return (
                    <li key={m.user_id}>
                      <div className="mb-1 flex items-center gap-2">
                        <Avatar name={m.full_name || m.email} id={m.user_id} />
                        <span className="flex-1 truncate">{m.full_name || m.email}</span>
                        <span className="text-xs text-stone-500">{p || m.user_id === me.id ? `${done} / ${articles.length}` : "hidden"} · {fmt(seconds[m.user_id])}</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-stone-100">
                        <div className="h-full bg-brand-500" style={{ width: `${(done / (articles.length || 1)) * 100}%` }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </Card>
      </div>

      <Modal open={importOpen} onClose={() => setImportOpen(false)} title="Add references" wide>
        <ImportPanel reviewId={reviewId} onCancel={() => setImportOpen(false)} onDone={() => { setImportOpen(false); reload(); }}
          onDecisionFile={(f) => { setImportOpen(false); setDecisionFile(f); }} />
      </Modal>
      <DecisionImportDialog open={!!decisionFile} initialFile={decisionFile} onClose={() => setDecisionFile(null)} />
      <Modal open={inviteOpen} onClose={() => setInviteOpen(false)} title="Invite members">
        <InviteForm reviewId={reviewId} onDone={() => { setInviteOpen(false); reload(["members"]); }} />
      </Modal>
      <EditInfo open={editOpen} onClose={() => setEditOpen(false)} />
    </div>
  );
}

function EditInfo({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { review, patchReview } = useReview();
  const [f, setF] = useState({ title: "", description: "", review_type: "", domain: "" });
  useEffect(() => {
    if (review && open) setF({ title: review.title, description: review.description, review_type: review.review_type, domain: review.domain });
  }, [review, open]);
  return (
    <Modal open={open} onClose={onClose} title="Edit review info" footer={
      <>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!f.title.trim()} onClick={async () => {
          try { await patchReview(f); onClose(); } catch (e) { toast((e as Error).message, "error"); }
        }}>Save</Button>
      </>
    }>
      <div className="space-y-3">
        <div><Label required>Title</Label><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label>Review type</Label><Select className="w-full" value={f.review_type} onChange={(v) => setF({ ...f, review_type: v })} options={REVIEW_TYPES} /></div>
          <div><Label>Domain</Label><Select className="w-full" value={f.domain} onChange={(v) => setF({ ...f, domain: v })} options={DOMAINS} /></div>
        </div>
        <div><Label>Description</Label><Textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
      </div>
    </Modal>
  );
}
