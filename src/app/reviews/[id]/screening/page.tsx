"use client";
import { useReview } from "@/components/review-context";
import { ScreeningWorkspace } from "@/components/screening";
import { Empty } from "@/components/ui";

export default function ScreeningPage() {
  const { articles } = useReview();
  if (!articles.length) return <Empty title="No references yet">Import references from the Overview tab to start screening.</Empty>;
  return <ScreeningWorkspace stage="title_abstract" pool={articles} />;
}
