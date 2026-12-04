"use client";
import { useState } from "react";
import { inviteMembers } from "@/lib/actions";
import type { Role } from "@/lib/types";
import { Button, Input, Label, Select, Textarea, toast } from "./ui";

export const ROLE_HELP: Record<Role, string> = {
  owner: "Full control, including members and deleting the review",
  collaborator: "Can import, screen, extract and assess",
  viewer: "Read only",
};

export function InviteForm({ reviewId, onDone, onSkip }: { reviewId: string; onDone: () => void; onSkip?: () => void }) {
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<Role | "">("collaborator");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const list = emails.split(/[,;\s]+/).map((e) => e.trim()).filter((e) => /^\S+@\S+\.\S+$/.test(e));

  async function send() {
    setBusy(true);
    try {
      const r = await inviteMembers(reviewId, list, role as Role, message);
      toast(
        r.sent?.length
          ? `Invitation email sent to ${r.sent.join(", ")}.`
          : `Invited ${list.length} people. They join automatically when they sign up with that email.`,
      );
      setEmails("");
      onDone();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <Label required>Email addresses</Label>
        <Input value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="Separate several addresses with commas" />
      </div>
      <div>
        <Label required>Role</Label>
        <Select
          className="w-full"
          value={role}
          onChange={(v) => setRole(v as Role)}
          options={(["collaborator", "viewer", "owner"] as Role[]).map((r) => ({ value: r, label: `${r[0].toUpperCase()}${r.slice(1)} · ${ROLE_HELP[r]}` }))}
        />
      </div>
      <div>
        <Label>Message</Label>
        <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Add a note for the invitation email" />
      </div>
      <div className="flex justify-end gap-2">
        {onSkip && <Button variant="ghost" onClick={onSkip}>Skip</Button>}
        <Button variant="primary" disabled={!list.length || !role || busy} onClick={send}>
          Invite {list.length > 0 ? list.length : ""}
        </Button>
      </div>
    </div>
  );
}
