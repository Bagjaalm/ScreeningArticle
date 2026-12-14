"use client";
import { findDuplicates } from "./dedupe";
import type { ParsedFile } from "./import";
import { FORMAT_LABELS, type RawRecord } from "./import/types";
import { fetchAll, inChunks, sb } from "./supabase";
import type { Article, Decision, DupPair, Role, Stage } from "./types";

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export async function createReview(input: { title: string; description: string; review_type: string; domain: string }) {
  const { data: u } = await sb().auth.getUser();
  return check(
    await sb()
      .from("reviews")
      .insert({ ...input, owner_id: u.user!.id })
      .select("*")
      .single(),
  ) as { id: string };
}

export async function uploadPdf(reviewId: string, articleId: string, file: Blob, name: string, source: string) {
  const safe = name.replace(/[^\w.\-]+/g, "_").slice(-80) || "fulltext.pdf";
  const path = `${reviewId}/${articleId}/${Date.now()}_${safe}`;
  const up = await sb().storage.from("pdfs").upload(path, file, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(up.error.message);
  check(
    await sb().from("articles").update({ pdf_path: path, pdf_name: name, pdf_source: source }).eq("id", articleId),
  );
  return path;
}

export async function removePdf(article: Pick<Article, "id" | "pdf_path">) {
  if (article.pdf_path) await sb().storage.from("pdfs").remove([article.pdf_path]);
  check(await sb().from("articles").update({ pdf_path: null, pdf_name: null, pdf_source: null }).eq("id", article.id));
}

export async function pdfUrl(path: string) {
  const r = await sb().storage.from("pdfs").createSignedUrl(path, 60 * 60);
  if (r.error) throw new Error(r.error.message);
  return r.data.signedUrl;
}

let rawSupported = true;

/** Original imported fields (for bibliometric exports), keyed by article id. Empty when the column is missing. */
export async function fetchRaw(ids: string[]): Promise<Map<string, RawRecord>> {
  const out = new Map<string, RawRecord>();
  await inChunks(ids, 200, async (chunk) => {
    const r = await sb().from("articles").select("id,raw").in("id", chunk);
    if (r.error) return;
    for (const row of r.data as { id: string; raw: RawRecord | null }[]) if (row.raw) out.set(row.id, row.raw);
  });
  return out;
}

/** Save parsed files as import batches + articles. PDFs are attached as the article's full text. */
export async function importFiles(
  reviewId: string,
  files: ParsedFile[],
  source: string,
  onProgress?: (done: number, total: number) => void,
) {
  const total = files.reduce((n, f) => n + f.refs.length, 0);
  let done = 0;
  let inserted = 0;
  for (const pf of files) {
    if (!pf.refs.length || !pf.format) continue;
    const batch = check(
      await sb()
        .from("import_batches")
        .insert({
          review_id: reviewId,
          filename: pf.file.name,
          format: FORMAT_LABELS[pf.format],
          source,
          record_count: pf.refs.length,
        })
        .select("id")
        .single(),
    ) as { id: string };
    await inChunks(pf.refs, 400, async (chunk) => {
      const rows = chunk.map((r) => ({ ...r, review_id: reviewId, batch_id: batch.id }));
      const withoutRaw = () => rows.map((r) => { const c = { ...r }; delete c.raw; return c; });
      let res = await sb().from("articles").insert(rawSupported ? rows : withoutRaw()).select("id");
      if (res.error && rawSupported && /raw/.test(res.error.message)) {
        // database without the raw_records migration: import without the original fields
        rawSupported = false;
        res = await sb().from("articles").insert(withoutRaw()).select("id");
      }
      const ins = check(res) as { id: string }[];
      inserted += ins.length;
      if (pf.format === "pdf" && ins[0]) {
        await uploadPdf(reviewId, ins[0].id, pf.file, pf.file.name, "upload");
      }
      done += chunk.length;
      onProgress?.(done, total);
    });
  }
  return inserted;
}

/** Look for new possible duplicates among active articles and store them. */
export async function detectDuplicates(reviewId: string) {
  const articles = await fetchAll<Article>((a, b) =>
    sb()
      .from("articles")
      .select("id,title,authors,year,journal,doi,pmid")
      .eq("review_id", reviewId)
      .is("dup_status", null)
      .order("seq")
      .range(a, b),
  );
  const existing = await fetchAll<DupPair>((a, b) =>
    sb().from("duplicate_pairs").select("a_id,b_id").eq("review_id", reviewId).range(a, b),
  );
  const known = new Set(existing.flatMap((p) => [`${p.a_id}|${p.b_id}`, `${p.b_id}|${p.a_id}`]));
  const pairs = findDuplicates(articles).filter((p) => !known.has(`${p.a}|${p.b}`));
  await inChunks(pairs, 500, async (chunk) => {
    check(
      await sb()
        .from("duplicate_pairs")
        .upsert(
          chunk.map((p) => ({ review_id: reviewId, a_id: p.a, b_id: p.b, score: p.score })),
          { onConflict: "a_id,b_id", ignoreDuplicates: true },
        ),
    );
  });
  return pairs.length;
}

/** Keep one article of a pair; the other is marked deleted (it stays visible under "Deleted"). */
export async function resolvePair(pair: DupPair, keepId: string | null) {
  if (keepId === null) {
    check(await sb().from("duplicate_pairs").update({ status: "not_duplicate", kept_id: null }).eq("id", pair.id));
    return;
  }
  const drop = keepId === pair.a_id ? pair.b_id : pair.a_id;
  check(await sb().from("articles").update({ dup_status: "deleted" }).eq("id", drop));
  check(await sb().from("duplicate_pairs").update({ status: "resolved", kept_id: keepId }).eq("id", pair.id));
  // other pairs that point at the dropped record are settled too (the dropped one is gone)
  const others = check(
    await sb().from("duplicate_pairs").select("id,a_id,b_id").eq("status", "unresolved").or(`a_id.eq.${drop},b_id.eq.${drop}`),
  ) as { id: string; a_id: string; b_id: string }[];
  for (const o of others) {
    const kept = o.a_id === drop ? o.b_id : o.a_id;
    check(await sb().from("duplicate_pairs").update({ status: "resolved", kept_id: kept }).eq("id", o.id));
  }
}

export async function undoPair(pair: DupPair) {
  const ids = [pair.a_id, pair.b_id];
  check(await sb().from("articles").update({ dup_status: null }).in("id", ids));
  check(await sb().from("duplicate_pairs").update({ status: "unresolved", kept_id: null }).eq("id", pair.id));
}

export async function setDecision(reviewId: string, articleIds: string[], stage: Stage, decision: Decision | null, reasons: string[] = []) {
  const { data: u } = await sb().auth.getUser();
  const uid = u.user!.id;
  if (decision === null) {
    check(await sb().from("decisions").delete().eq("user_id", uid).eq("stage", stage).in("article_id", articleIds));
    return;
  }
  await inChunks(articleIds, 500, async (chunk) => {
    check(
      await sb()
        .from("decisions")
        .upsert(
          chunk.map((id) => ({ review_id: reviewId, article_id: id, user_id: uid, stage, decision, reasons })),
          { onConflict: "article_id,stage,user_id" },
        ),
    );
  });
}

export async function setFinalDecision(reviewId: string, articleId: string, stage: Stage, decision: Decision | null, reasons: string[] = []) {
  if (decision === null) {
    check(await sb().from("final_decisions").delete().eq("article_id", articleId).eq("stage", stage));
    return;
  }
  check(
    await sb()
      .from("final_decisions")
      .upsert({ review_id: reviewId, article_id: articleId, stage, decision, reasons }, { onConflict: "article_id,stage" }),
  );
}

export async function toggleLabel(reviewId: string, articleIds: string[], label: string, on: boolean) {
  const { data: u } = await sb().auth.getUser();
  const uid = u.user!.id;
  if (on) {
    check(
      await sb()
        .from("article_labels")
        .upsert(articleIds.map((id) => ({ review_id: reviewId, article_id: id, label, user_id: uid })), {
          onConflict: "article_id,label,user_id",
          ignoreDuplicates: true,
        }),
    );
  } else {
    check(await sb().from("article_labels").delete().eq("user_id", uid).eq("label", label).in("article_id", articleIds));
  }
}

export async function addNote(reviewId: string, articleId: string, stage: Stage, body: string) {
  check(await sb().from("notes").insert({ review_id: reviewId, article_id: articleId, stage, body }));
}

export async function inviteMembers(reviewId: string, emails: string[], role: Role, message: string) {
  const rows = emails.map((email) => ({ review_id: reviewId, email: email.toLowerCase().trim(), role, message }));
  check(await sb().from("review_invites").upsert(rows, { onConflict: "review_id,email" }));
  // best effort: ask the server to send invitation emails (needs SUPABASE_SERVICE_ROLE_KEY on the server)
  try {
    const { data } = await sb().auth.getSession();
    const res = await fetch("/api/invite", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${data.session?.access_token ?? ""}` },
      body: JSON.stringify({ reviewId, emails, message }),
    });
    return (await res.json()) as { sent: string[]; skipped: string[]; note?: string };
  } catch {
    return { sent: [], skipped: emails, note: "Invitations saved. Ask them to sign up with this email." };
  }
}

export async function addScreeningTime(reviewId: string, seconds: number) {
  if (seconds < 3) return;
  await sb().rpc("add_screening_time", { rid: reviewId, secs: Math.round(seconds) });
}

/**
 * Write a planned decision import: your decisions (with reasons), notes with the longer explanations,
 * a label on rows decided by the extra (e.g. AI) column, and duplicates marked as deleted.
 * Everything is sent in chunks so large reviews stay well inside Supabase's statement timeout.
 */
export async function applyDecisionPlan(
  reviewId: string,
  plan: import("./import/decisions").DecisionPlan,
  opts: { label: string | null },
  onProgress?: (done: number, total: number) => void,
) {
  const { data: u } = await sb().auth.getUser();
  const uid = u.user!.id;
  const total = plan.decisions.length + plan.duplicates.length;
  let done = 0;
  await inChunks(plan.decisions, 500, async (chunk) => {
    check(
      await sb()
        .from("decisions")
        .upsert(
          chunk.map((d) => ({ review_id: reviewId, article_id: d.articleId, user_id: uid, stage: d.stage, decision: d.decision, reasons: d.reasons })),
          { onConflict: "article_id,stage,user_id" },
        ),
    );
    done += chunk.length;
    onProgress?.(done, total);
  });
  const notes = plan.decisions.filter((d) => d.note);
  await inChunks(notes, 500, async (chunk) => {
    check(await sb().from("notes").insert(chunk.map((d) => ({ review_id: reviewId, article_id: d.articleId, stage: d.stage, body: d.note }))));
  });
  if (opts.label) {
    const ids = [...new Set(plan.decisions.filter((d) => d.fromExtra).map((d) => d.articleId))];
    await inChunks(ids, 500, async (chunk) => {
      check(
        await sb()
          .from("article_labels")
          .upsert(chunk.map((id) => ({ review_id: reviewId, article_id: id, label: opts.label, user_id: uid })), {
            onConflict: "article_id,label,user_id",
            ignoreDuplicates: true,
          }),
      );
    });
  }
  for (const dup of plan.duplicates) {
    if (dup.keepId) {
      // record the pair so the Duplicates page shows what was merged (and it can be undone there)
      check(
        await sb()
          .from("duplicate_pairs")
          .upsert({ review_id: reviewId, a_id: dup.keepId, b_id: dup.dropId, score: 1 }, { onConflict: "a_id,b_id", ignoreDuplicates: true }),
      );
      const pair = check(
        await sb()
          .from("duplicate_pairs")
          .select("*")
          .or(`and(a_id.eq.${dup.keepId},b_id.eq.${dup.dropId}),and(a_id.eq.${dup.dropId},b_id.eq.${dup.keepId})`)
          .limit(1)
          .single(),
      ) as DupPair;
      await resolvePair(pair, dup.keepId);
    } else {
      check(await sb().from("articles").update({ dup_status: "deleted" }).eq("id", dup.dropId));
    }
    done++;
    onProgress?.(done, total);
  }
}
