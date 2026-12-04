"use client";
import { LogOut } from "lucide-react";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { sb } from "@/lib/supabase";
import { useAuth } from "./auth";
import { Avatar, Button, Input, Label, Logo, Modal, toast } from "./ui";

export function AppHeader({ children }: { children?: ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  const name = (user?.user_metadata?.full_name as string) || user?.email || "";
  const [open, setOpen] = useState(false);
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 border-b border-stone-200 bg-white px-4">
      <Link href="/reviews"><Logo /></Link>
      <div className="flex min-w-0 flex-1 items-center gap-3">{children}</div>
      {user && (
        <div className="flex items-center gap-2">
          <button onClick={() => setOpen(true)} title="Account"><Avatar name={name} id={user.id} size={28} /></button>
          <button
            title="Sign out"
            className="rounded p-1.5 text-stone-500 hover:bg-stone-100"
            onClick={async () => {
              await sb().auth.signOut();
              router.replace("/login");
            }}
          >
            <LogOut size={16} />
          </button>
        </div>
      )}
      {user && <AccountModal open={open} onClose={() => setOpen(false)} initialName={(user.user_metadata?.full_name as string) ?? ""} email={user.email ?? ""} />}
    </header>
  );
}

function AccountModal({ open, onClose, initialName, email }: { open: boolean; onClose: () => void; initialName: string; email: string }) {
  const [name, setName] = useState(initialName);
  const [pw, setPw] = useState("");
  async function save() {
    const c = sb();
    const { error } = await c.auth.updateUser({ data: { full_name: name }, ...(pw ? { password: pw } : {}) });
    if (error) return toast(error.message, "error");
    const { data } = await c.auth.getUser();
    if (data.user) await c.from("profiles").update({ full_name: name }).eq("id", data.user.id);
    toast("Account updated.");
    setPw("");
    onClose();
  }
  return (
    <Modal open={open} onClose={onClose} title="Your account" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>
      <div className="space-y-3">
        <p className="text-stone-500">{email}</p>
        <div><Label>Full name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><Label>New password</Label><Input type="password" minLength={6} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Leave empty to keep your current password" /></div>
        <p className="text-xs text-stone-500">Joined through an invitation link? Set a password here so you can sign in again later.</p>
      </div>
    </Modal>
  );
}
