"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useReview } from "@/components/review-context";
import { Button, Card, Label, Textarea, toast } from "@/components/ui";
import { sb } from "@/lib/supabase";

const lines = (s: string) => [...new Set(s.split(/\n|,/).map((x) => x.trim()).filter(Boolean))];

export default function SettingsPage() {
  const { review, patchReview, canEdit, isOwner, reviewId, me } = useReview();
  const router = useRouter();
  const [f, setF] = useState({ inc: "", exc: "", reasons: "", labels: "", criteria: "" });
  useEffect(() => {
    if (review)
      setF({
        inc: review.include_keywords.join("\n"),
        exc: review.exclude_keywords.join("\n"),
        reasons: review.exclusion_reasons.join("\n"),
        labels: review.labels.join("\n"),
        criteria: review.criteria,
      });
  }, [review]);
  if (!review) return null;

  async function save() {
    try {
      await patchReview({
        include_keywords: lines(f.inc).map((x) => x.toLowerCase()),
        exclude_keywords: lines(f.exc).map((x) => x.toLowerCase()),
        exclusion_reasons: lines(f.reasons),
        labels: lines(f.labels),
        criteria: f.criteria,
      });
      toast("Settings saved.");
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto max-w-4xl space-y-4 p-4">
        <Card title="Screening criteria" actions={canEdit && <Button variant="primary" size="sm" onClick={save}>Save</Button>}>
          <div className="grid gap-4 p-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <Label>Eligibility criteria (shown to every reviewer)</Label>
              <Textarea rows={5} disabled={!canEdit} value={f.criteria} onChange={(e) => setF({ ...f, criteria: e.target.value })}
                placeholder={"Population: adults with hypertension\nIntervention: mHealth apps\nComparator: usual care\nOutcomes: blood pressure\nStudy design: RCT"} />
            </div>
            <div>
              <Label>Keywords for include (one per line)</Label>
              <Textarea rows={8} disabled={!canEdit} value={f.inc} onChange={(e) => setF({ ...f, inc: e.target.value })} placeholder={"randomized\ntrial\ncontrolled"} />
              <p className="mt-1 text-xs text-stone-500">Highlighted in green. Matches the start of words, so “random” also finds “randomised”.</p>
            </div>
            <div>
              <Label>Keywords for exclude (one per line)</Label>
              <Textarea rows={8} disabled={!canEdit} value={f.exc} onChange={(e) => setF({ ...f, exc: e.target.value })} placeholder={"systematic review\nmeta-analysis\nprotocol"} />
              <p className="mt-1 text-xs text-stone-500">Highlighted in red.</p>
            </div>
            <div>
              <Label>Exclusion reasons (one per line)</Label>
              <Textarea rows={8} disabled={!canEdit} value={f.reasons} onChange={(e) => setF({ ...f, reasons: e.target.value })} />
            </div>
            <div>
              <Label>Labels (one per line)</Label>
              <Textarea rows={8} disabled={!canEdit} value={f.labels} onChange={(e) => setF({ ...f, labels: e.target.value })} placeholder={"RCT\nCheck with supervisor"} />
            </div>
          </div>
        </Card>
        <Card title="Danger zone">
          <div className="flex flex-wrap items-center gap-3 p-4">
            {isOwner ? (
              <Button variant="danger" onClick={async () => {
                if (prompt(`Type the review title to delete it permanently:\n${review.title}`) !== review.title) return;
                const r = await sb().from("reviews").delete().eq("id", reviewId);
                if (r.error) return toast(r.error.message, "error");
                router.replace("/reviews");
              }}>Delete review</Button>
            ) : (
              <Button variant="danger" onClick={async () => {
                if (!confirm("Leave this review?")) return;
                await sb().from("review_members").delete().eq("review_id", reviewId).eq("user_id", me.id);
                router.replace("/reviews");
              }}>Leave review</Button>
            )}
            <span className="text-xs text-stone-500">{isOwner ? "Deletes all references, decisions, extraction data and PDFs records." : "You can be invited again later."}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
