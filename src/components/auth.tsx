"use client";
import type { Session, User } from "@supabase/supabase-js";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { sb, supabaseConfigured } from "@/lib/supabase";
import { setToastHandler, clsx } from "./ui";

interface AuthState {
  user: User | null;
  session: Session | null;
  loading: boolean;
}

const Ctx = createContext<AuthState>({ user: null, session: null, loading: true });
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, session: null, loading: true });
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: "ok" | "error" }[]>([]);

  useEffect(() => {
    setToastHandler((msg, tone = "ok") => {
      const id = Date.now() + Math.random();
      setToasts((t) => [...t, { id, msg, tone }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3000);
    });
    if (!supabaseConfigured) {
      setState({ user: null, session: null, loading: false });
      return;
    }
    const client = sb();
    client.auth.getSession().then(({ data }) => {
      setState({ user: data.session?.user ?? null, session: data.session, loading: false });
      if (data.session) client.rpc("accept_invites").then(() => {});
    });
    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      setState({ user: session?.user ?? null, session, loading: false });
      if (event === "SIGNED_IN") client.rpc("accept_invites").then(() => {});
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  return (
    <Ctx.Provider value={state}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={clsx(
              "pointer-events-auto max-w-sm rounded-lg px-4 py-2.5 text-sm text-white shadow-lg",
              t.tone === "error" ? "bg-rose-700" : "bg-stone-900",
            )}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

/** Redirects to /login when signed out. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);
  if (!supabaseConfigured) return <SetupNotice />;
  if (loading || !user) return <div className="flex flex-1 items-center justify-center text-stone-500">Loading…</div>;
  return <>{children}</>;
}

export function SetupNotice() {
  return (
    <div className="mx-auto max-w-lg p-10">
      <h1 className="mb-2 text-xl font-semibold">Supabase is not configured yet</h1>
      <p className="text-stone-600">
        Set <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in your environment
        (Vercel → Project → Settings → Environment Variables, or <code>.env.local</code>), then reload.
      </p>
    </div>
  );
}
