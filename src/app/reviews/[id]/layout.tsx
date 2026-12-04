"use client";
import { EyeOff, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppHeader } from "@/components/app-header";
import { RequireAuth } from "@/components/auth";
import { ReviewProvider, useReview } from "@/components/review-context";
import { Spinner, Toggle, clsx, toast } from "@/components/ui";

const TABS = [
  ["", "Overview"],
  ["/records", "Records"],
  ["/screening", "Screening"],
  ["/full-text", "Full text"],
  ["/extraction", "Data extraction"],
  ["/risk-of-bias", "Risk of bias"],
  ["/prisma", "PRISMA"],
] as const;

function Shell({ children }: { children: ReactNode }) {
  const { review, reviewId, loading, error, isOwner, patchReview } = useReview();
  const path = usePathname();
  const base = `/reviews/${reviewId}`;
  return (
    <>
      <AppHeader>
        <span className="text-stone-300">/</span>
        <span className="truncate font-medium">{review?.title ?? "…"}</span>
      </AppHeader>
      <nav className="flex shrink-0 flex-wrap items-center gap-2 border-b border-stone-200 bg-white px-4 py-2">
        <div className="flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1">
          {TABS.map(([href, label]) => {
            const full = base + href;
            const active = href === "" ? path === base || path === base + "/duplicates" : path.startsWith(full);
            return (
              <Link
                key={href}
                href={full}
                className={clsx(
                  "rounded-lg px-3 py-1.5 font-medium transition-colors",
                  active ? "bg-white text-ink shadow-sm" : "text-stone-600 hover:text-ink",
                )}
              >
                {label}
              </Link>
            );
          })}
        </div>
        <div className="ml-auto flex items-center gap-3">
          {review && (
            <span title={isOwner ? "Reviewers can't see each other's decisions while blind mode is on" : "Only owners can change blind mode"}>
              <Toggle
                checked={review.blind_mode}
                disabled={!isOwner}
                label={<span className="inline-flex items-center gap-1 text-stone-700"><EyeOff size={14} /> Blind mode</span>}
                onChange={(v) => patchReview({ blind_mode: v }).catch((e) => toast(e.message, "error"))}
              />
            </span>
          )}
          <Link
            href={`${base}/settings`}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium",
              path.startsWith(`${base}/settings`) ? "border-brand-500 text-brand-700" : "border-stone-300 hover:bg-stone-50",
            )}
          >
            <Settings size={14} /> Settings & criteria
          </Link>
        </div>
      </nav>
      <div className="flex min-h-0 flex-1 flex-col">
        {loading ? (
          <div className="flex flex-1 items-center justify-center"><Spinner /></div>
        ) : error && !review ? (
          <div className="p-10 text-center text-rose-700">Could not open this review: {error}</div>
        ) : (
          children
        )}
      </div>
    </>
  );
}

export default function ReviewLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <ReviewProvider>
        <div className="flex h-screen flex-col">
          <Shell>{children}</Shell>
        </div>
      </ReviewProvider>
    </RequireAuth>
  );
}
