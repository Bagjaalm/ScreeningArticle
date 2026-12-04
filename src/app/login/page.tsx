"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth";
import { Button, Input, Label, Logo } from "@/components/ui";
import { sb, supabaseConfigured } from "@/lib/supabase";

export default function LoginPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (user) router.replace("/reviews");
  }, [user, router]);
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1));
    const err = h.get("error_description");
    if (err) setMsg({ tone: "err", text: `${err}. Ask for a new link or sign in with your password.` });
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const client = sb();
    const redirect = `${window.location.origin}/reviews`;
    try {
      if (mode === "signin") {
        const { error } = await client.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "signup") {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: { data: { full_name: name }, emailRedirectTo: redirect },
        });
        if (error) throw error;
        if (!data.session) setMsg({ tone: "ok", text: "Check your email to confirm your account, then sign in." });
      } else {
        const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setMsg({ tone: "ok", text: "We sent you a sign-in link. Open it on this device." });
      }
    } catch (err) {
      setMsg({ tone: "err", text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo className="text-xl" />
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold">
            {mode === "signin" ? "Sign in" : mode === "signup" ? "Create your account" : "Email me a sign-in link"}
          </h1>
          {!supabaseConfigured && (
            <p className="rounded-lg bg-amber-50 p-3 text-amber-800">Supabase environment variables are missing.</p>
          )}
          {mode === "signup" && (
            <div>
              <Label>Full name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
            </div>
          )}
          <div>
            <Label required>Email</Label>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@university.ac.id" />
          </div>
          {mode !== "magic" && (
            <div>
              <Label required>Password</Label>
              <Input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          )}
          {msg && (
            <p className={msg.tone === "err" ? "rounded-lg bg-rose-50 p-3 text-rose-700" : "rounded-lg bg-emerald-50 p-3 text-emerald-800"}>
              {msg.text}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={busy || !supabaseConfigured}>
            {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send link"}
          </Button>
          <div className="flex justify-between text-xs text-brand-700">
            {mode !== "signin" && <button type="button" onClick={() => setMode("signin")}>Sign in with password</button>}
            {mode !== "signup" && <button type="button" onClick={() => setMode("signup")}>Create an account</button>}
            {mode !== "magic" && <button type="button" onClick={() => setMode("magic")}>Use a magic link</button>}
          </div>
        </form>
        <p className="mt-4 text-center text-xs text-stone-500">
          Invited to a review? Sign up with the email address the invitation was sent to and the review appears automatically.
        </p>
      </div>
    </main>
  );
}
