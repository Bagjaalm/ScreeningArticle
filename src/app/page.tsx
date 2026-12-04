"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/components/auth";
import { Logo } from "@/components/ui";

const features = [
  ["Import anything", "EndNote, RIS, CSV, BibTeX, PubMed XML / NBIB, Web of Science and PDFs."],
  ["Clean duplicates", "Side-by-side resolver with highlighted differences and a similarity score."],
  ["Screen together", "Blind mode, conflict detection, reasons, labels, notes and keyword highlights."],
  ["Full text & PDFs", "Attach PDFs or fetch open-access copies automatically."],
  ["Extract & appraise", "Custom extraction forms, RoB 2, ROBINS-I, MMAT and Newcastle–Ottawa."],
  ["Report", "PRISMA 2020 flow diagram and exports to CSV, RIS and BibTeX."],
];

export default function Home() {
  const { user, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && user) router.replace("/reviews");
    else if (!loading && window.location.hash.includes("error_description")) router.replace("/login" + window.location.hash);
  }, [loading, user, router]);
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-6 py-10">
      <header className="flex items-center justify-between">
        <Logo className="text-lg" />
        <Link href="/login" className="rounded-lg bg-brand-600 px-4 py-2 font-medium text-white hover:bg-brand-700">
          Sign in
        </Link>
      </header>
      <section className="py-16">
        <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight">
          Screen studies for your systematic review, from import to PRISMA.
        </h1>
        <p className="mt-4 max-w-xl text-base text-stone-600">
          Saring brings your search results into one place, removes duplicates, and lets your team screen, extract
          data and assess risk of bias side by side.
        </p>
        <Link href="/login" className="mt-8 inline-block rounded-lg bg-brand-600 px-5 py-3 font-medium text-white hover:bg-brand-700">
          Get started
        </Link>
      </section>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(([t, d]) => (
          <div key={t} className="rounded-xl border border-stone-200 bg-white p-5">
            <h3 className="font-semibold">{t}</h3>
            <p className="mt-1 text-stone-600">{d}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
