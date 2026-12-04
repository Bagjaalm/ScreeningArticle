"use client";
import { useParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchAll, sb } from "@/lib/supabase";
import {
  ARTICLE_COLUMNS,
  type Article,
  type Batch,
  type DecisionRow,
  type DupPair,
  type FinalDecision,
  type Invite,
  type LabelRow,
  type Member,
  type Note,
  type Review,
  type Role,
} from "@/lib/types";
import { useAuth } from "./auth";

interface ReviewState {
  reviewId: string;
  review: Review | null;
  me: { id: string; email: string; role: Role | null };
  canEdit: boolean;
  isOwner: boolean;
  members: Member[];
  invites: Invite[];
  articles: Article[]; // active (not deleted as duplicate)
  deleted: Article[];
  batches: Batch[];
  decisions: DecisionRow[];
  finals: FinalDecision[];
  labels: LabelRow[];
  notes: Note[];
  pairs: DupPair[];
  loading: boolean;
  error: string | null;
  memberName: (id: string) => string;
  reload: (what?: Part[]) => Promise<void>;
  patchReview: (patch: Partial<Review>) => Promise<void>;
  setLocal: <K extends keyof Data>(key: K, fn: (prev: Data[K]) => Data[K]) => void;
}

type Part = "review" | "members" | "articles" | "batches" | "decisions" | "labels" | "notes" | "pairs";

interface Data {
  review: Review | null;
  members: Member[];
  invites: Invite[];
  allArticles: Article[];
  batches: Batch[];
  decisions: DecisionRow[];
  finals: FinalDecision[];
  labels: LabelRow[];
  notes: Note[];
  pairs: DupPair[];
}

const Ctx = createContext<ReviewState | null>(null);

export function useReview() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useReview outside provider");
  return v;
}

const ALL: Part[] = ["review", "members", "articles", "batches", "decisions", "labels", "notes", "pairs"];

export function ReviewProvider({ children }: { children: ReactNode }) {
  const params = useParams<{ id: string }>();
  const reviewId = params.id;
  const { user } = useAuth();
  const [data, setData] = useState<Data>({
    review: null, members: [], invites: [], allArticles: [], batches: [], decisions: [], finals: [], labels: [], notes: [], pairs: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    async (what: Part[] = ALL) => {
      const c = sb();
      const next: Partial<Data> = {};
      const jobs: Promise<void>[] = [];
      const want = new Set(what);
      try {
        if (want.has("review"))
          jobs.push(
            (async () => {
              const r = await c.from("reviews").select("*").eq("id", reviewId).single();
              if (r.error) throw new Error(r.error.message);
              next.review = r.data as Review;
            })(),
          );
        if (want.has("members"))
          jobs.push(
            (async () => {
              const m = await c.rpc("review_member_list", { rid: reviewId });
              if (m.error) throw new Error(m.error.message);
              next.members = m.data as Member[];
              const i = await c.from("review_invites").select("*").eq("review_id", reviewId).is("accepted_at", null);
              next.invites = (i.data ?? []) as Invite[];
            })(),
          );
        if (want.has("articles"))
          jobs.push(
            (async () => {
              next.allArticles = await fetchAll<Article>((a, b) =>
                c.from("articles").select(ARTICLE_COLUMNS).eq("review_id", reviewId).order("seq").range(a, b),
              );
            })(),
          );
        if (want.has("batches"))
          jobs.push(
            (async () => {
              const r = await c.from("import_batches").select("*").eq("review_id", reviewId).order("created_at");
              next.batches = (r.data ?? []) as Batch[];
            })(),
          );
        if (want.has("decisions"))
          jobs.push(
            (async () => {
              next.decisions = await fetchAll<DecisionRow>((a, b) =>
                c.from("decisions").select("*").eq("review_id", reviewId).range(a, b),
              );
              next.finals = await fetchAll<FinalDecision>((a, b) =>
                c.from("final_decisions").select("*").eq("review_id", reviewId).range(a, b),
              );
            })(),
          );
        if (want.has("labels"))
          jobs.push(
            (async () => {
              next.labels = await fetchAll<LabelRow>((a, b) =>
                c.from("article_labels").select("*").eq("review_id", reviewId).range(a, b),
              );
            })(),
          );
        if (want.has("notes"))
          jobs.push(
            (async () => {
              next.notes = await fetchAll<Note>((a, b) =>
                c.from("notes").select("*").eq("review_id", reviewId).order("created_at").range(a, b),
              );
            })(),
          );
        if (want.has("pairs"))
          jobs.push(
            (async () => {
              next.pairs = await fetchAll<DupPair>((a, b) =>
                c.from("duplicate_pairs").select("*").eq("review_id", reviewId).order("score", { ascending: false }).range(a, b),
              );
            })(),
          );
        await Promise.all(jobs);
        setData((d) => ({ ...d, ...next }));
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setLoading(false);
      }
    },
    [reviewId],
  );

  useEffect(() => {
    if (user) reload();
  }, [user, reload]);

  const me = useMemo(() => {
    const role = data.members.find((m) => m.user_id === user?.id)?.role ?? null;
    return { id: user?.id ?? "", email: user?.email ?? "", role };
  }, [data.members, user]);

  const patchReview = useCallback(
    async (patch: Partial<Review>) => {
      setData((d) => ({ ...d, review: d.review ? { ...d.review, ...patch } : d.review }));
      const r = await sb().from("reviews").update(patch).eq("id", reviewId);
      if (r.error) {
        await reload(["review"]);
        throw new Error(r.error.message);
      }
      if ("blind_mode" in patch) await reload(["decisions", "labels", "notes"]);
    },
    [reviewId, reload],
  );

  const value: ReviewState = useMemo(() => {
    const names = new Map(data.members.map((m) => [m.user_id, m.full_name || m.email]));
    return {
      reviewId,
      review: data.review,
      me,
      canEdit: me.role === "owner" || me.role === "collaborator",
      isOwner: me.role === "owner",
      members: data.members,
      invites: data.invites,
      articles: data.allArticles.filter((a) => !a.dup_status),
      deleted: data.allArticles.filter((a) => a.dup_status === "deleted"),
      batches: data.batches,
      decisions: data.decisions,
      finals: data.finals,
      labels: data.labels,
      notes: data.notes,
      pairs: data.pairs,
      loading,
      error,
      memberName: (id) => names.get(id) ?? "Former member",
      reload,
      patchReview,
      setLocal: (key, fn) => setData((d) => ({ ...d, [key]: fn(d[key]) })),
    };
  }, [data, me, loading, error, reviewId, reload, patchReview]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
