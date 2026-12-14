"use client";
import { FolderPlus, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AppHeader } from "@/components/app-header";
import { RequireAuth, useAuth } from "@/components/auth";
import { CreateReviewWizard } from "@/components/create-review";
import { Badge, Button, Empty, Spinner } from "@/components/ui";
import { sb } from "@/lib/supabase";
import type { Review } from "@/lib/types";

type Row = Review & { review_members: { user_id: string; role: string }[] };

function ReviewList() {
  const { user } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [counts, setCounts] = useState<Record<string, number>>({});

  const load = useCallback(async () => {
    const r = await sb()
      .from("reviews")
      .select("*, review_members(user_id, role)")
      .order("updated_at", { ascending: false });
    // never show a failed load as "No reviews yet": that looks like the data is gone
    setError(r.error ? r.error.message : "");
    const list = (r.data ?? []) as Row[];
    setRows(list);
    // reference counts load separately, so a large review can never hide the list
    for (const rv of list) {
      sb().from("articles").select("id", { count: "exact", head: true }).eq("review_id", rv.id).is("dup_status", null)
        .then(({ count }) => { if (count != null) setCounts((c) => ({ ...c, [rv.id]: count })); });
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Your reviews</h1>
          <Button variant="primary" onClick={() => setOpen(true)}>
            <FolderPlus size={16} /> New review
          </Button>
        </div>
        {error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
            <p className="font-semibold">Couldn&apos;t load your reviews. Your data has not been deleted.</p>
            <p className="mt-1 font-mono text-xs">{error}</p>
            <p className="mt-2">Signed in as {user?.email}. <button className="underline" onClick={load}>Try again</button></p>
          </div>
        ) : rows === null ? (
          <div className="flex justify-center py-20"><Spinner /></div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-white">
            <p className="px-4 pt-4 text-center text-xs text-stone-500">Signed in as {user?.email}</p>
            <Empty title="No reviews yet" action={<Button variant="primary" onClick={() => setOpen(true)}>Create your first review</Button>}>
              A review holds your references, your team, and every screening decision.
            </Empty>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {rows.map((r) => {
              const role = r.review_members.find((m) => m.user_id === user?.id)?.role;
              return (
                <li key={r.id}>
                  <Link href={`/reviews/${r.id}`} className="block rounded-xl border border-stone-200 bg-white p-4 hover:border-brand-500">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-semibold">{r.title}</h2>
                      <Badge tone={role === "owner" ? "brand" : "stone"}>{role}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-stone-500">{r.description || r.review_type}</p>
                    <div className="mt-3 flex gap-4 text-xs text-stone-500">
                      <span>{counts[r.id] == null ? "…" : counts[r.id].toLocaleString()} references</span>
                      <span className="inline-flex items-center gap-1"><Users size={12} /> {r.review_members.length}</span>
                      <span>Updated {new Date(r.updated_at).toLocaleDateString()}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
      <CreateReviewWizard open={open} onClose={() => setOpen(false)} onCreated={(id) => router.push(`/reviews/${id}`)} />
    </>
  );
}

export default function ReviewsPage() {
  return (
    <RequireAuth>
      <ReviewList />
    </RequireAuth>
  );
}
