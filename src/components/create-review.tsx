"use client";
import { Check } from "lucide-react";
import { useState } from "react";
import { createReview } from "@/lib/actions";
import { ImportPanel } from "./import-panel";
import { InviteForm } from "./invite-form";
import { Button, Input, Label, Modal, Select, Textarea, clsx, toast } from "./ui";

export const REVIEW_TYPES = [
  "Systematic review", "Systematic review with meta-analysis", "Scoping review", "Rapid review",
  "Umbrella review", "Literature review", "Meta-synthesis", "Other",
];
export const DOMAINS = [
  "Medicine", "Nursing", "Public health", "Pharmacy", "Dentistry", "Psychology", "Education",
  "Social sciences", "Engineering", "Computer science", "Economics", "Other",
];

const STEPS = ["Review info", "Upload references", "Invite members"];

export function CreateReviewWizard({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState(REVIEW_TYPES[0]);
  const [domain, setDomain] = useState("Medicine");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function finish() {
    const id = reviewId;
    setStep(0); setTitle(""); setDescription(""); setReviewId(null);
    onClose();
    if (id) onCreated(id);
  }

  async function create() {
    setBusy(true);
    try {
      const r = await createReview({ title: title.trim(), description, review_type: type, domain });
      setReviewId(r.id);
      setStep(1);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={reviewId ? finish : onClose} title="Create a new review" wide={step === 1}>
      <ol className="mb-5 flex items-center gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span
              className={clsx(
                "flex h-6 w-6 items-center justify-center rounded-full font-semibold",
                i < step ? "bg-brand-600 text-white" : i === step ? "bg-brand-100 text-brand-700 ring-2 ring-brand-500" : "bg-stone-100 text-stone-500",
              )}
            >
              {i < step ? <Check size={13} /> : i + 1}
            </span>
            <span className={i === step ? "font-semibold" : "text-stone-500"}>{s}</span>
            {i < STEPS.length - 1 && <span className="h-px flex-1 bg-stone-200" />}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <div className="space-y-4">
          <div>
            <Label required>Title</Label>
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. mHealth for hypertension self-management" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Review type</Label>
              <Select className="w-full" value={type} onChange={setType} options={REVIEW_TYPES} />
            </div>
            <div>
              <Label required>Domain</Label>
              <Select className="w-full" value={domain} onChange={setDomain} options={DOMAINS} />
            </div>
          </div>
          <div>
            <Label>Description</Label>
            <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Research question, PICO, notes for your team" />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={!title.trim() || busy} onClick={create}>Next</Button>
          </div>
        </div>
      )}
      {step === 1 && (
        <ImportPanel reviewId={reviewId} onDone={() => setStep(2)} onCancel={() => setStep(2)} submitLabel="Import" />
      )}
      {step === 2 && reviewId && <InviteForm reviewId={reviewId} onDone={finish} onSkip={finish} />}
    </Modal>
  );
}
