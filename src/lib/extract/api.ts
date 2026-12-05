"use client";
import { parsePDF } from "../import/pdf";
import { fetchAll, sb } from "../supabase";
import type { Article } from "../types";
import { DEFAULT_TEMPLATES, type ExArticle, type ExTheme, type ExField, type ExHighlight, type ExProject, type ExTemplate, type ExValue, type Pin } from "./model";

const BUCKET = "extract-pdfs";

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export async function listProjects() {
  return check(await sb().from("ex_projects").select("*, ex_articles(count)").order("updated_at", { ascending: false })) as (ExProject & { ex_articles: { count: number }[] })[];
}

export async function createProject(title: string, description: string, sourceReviewId: string | null = null) {
  const { data: u } = await sb().auth.getUser();
  const p = check(await sb().from("ex_projects").insert({ title, description, owner_id: u.user!.id, source_review_id: sourceReviewId }).select("*").single()) as ExProject;
  check(await sb().from("ex_templates").insert(DEFAULT_TEMPLATES.map((t, i) => ({ project_id: p.id, name: t.name, fields: t.fields, position: i }))));
  return p;
}

export async function updateProject(id: string, patch: Partial<Pick<ExProject, "title" | "description" | "summary">>) {
  check(await sb().from("ex_projects").update(patch).eq("id", id));
}

export async function deleteProject(id: string) {
  const files = await sb().storage.from(BUCKET).list(id, { limit: 1000 });
  for (const dir of files.data ?? []) {
    const inner = await sb().storage.from(BUCKET).list(`${id}/${dir.name}`, { limit: 1000 });
    const paths = (inner.data ?? []).map((x) => `${id}/${dir.name}/${x.name}`);
    if (paths.length) await sb().storage.from(BUCKET).remove(paths);
  }
  check(await sb().from("ex_projects").delete().eq("id", id));
}

export async function loadWorkspace(projectId: string) {
  const [project, templates, articles, highlights, values, themes] = await Promise.all([
    sb().from("ex_projects").select("*").eq("id", projectId).single(),
    sb().from("ex_templates").select("*").eq("project_id", projectId).order("position").order("created_at"),
    sb().from("ex_articles").select("*").eq("project_id", projectId).order("created_at"),
    fetchAll<ExHighlight>((a, b) => sb().from("ex_highlights").select("*").eq("project_id", projectId).order("created_at").range(a, b)),
    fetchAll<ExValue>((a, b) => sb().from("ex_values").select("*").eq("project_id", projectId).range(a, b)),
    sb().from("ex_themes").select("*").eq("project_id", projectId).order("position").order("created_at"),
  ]);
  return {
    project: check(project) as ExProject,
    templates: check(templates) as ExTemplate[],
    articles: check(articles) as ExArticle[],
    highlights,
    values,
    themes: check(themes) as ExTheme[],
  };
}

/** Add PDFs: read title/authors/year from each file, create the article, then store the file. */
export async function addPdfs(projectId: string, templateId: string | null, files: File[], onProgress?: (done: number) => void) {
  const out: ExArticle[] = [];
  for (const file of files) {
    let meta = { title: file.name.replace(/\.pdf$/i, ""), authors: [] as string[], journal: "", year: null as number | null, doi: "" };
    try {
      const r = await parsePDF(file);
      meta = { title: r.title || meta.title, authors: r.authors, journal: r.journal, year: r.year, doi: r.doi };
    } catch {
      // unreadable metadata: keep the file name as the title
    }
    const art = check(await sb().from("ex_articles").insert({ project_id: projectId, template_id: templateId, ...meta }).select("*").single()) as ExArticle;
    const saved = await attachPdf(art, file);
    out.push(saved);
    onProgress?.(out.length);
  }
  return out;
}

export async function attachPdf(art: ExArticle, file: Blob & { name?: string }) {
  const name = file.name ?? "fulltext.pdf";
  const safe = name.replace(/[^\w.\-]+/g, "_").slice(-80) || "fulltext.pdf";
  const path = `${art.project_id}/${art.id}/${Date.now()}_${safe}`;
  const up = await sb().storage.from(BUCKET).upload(path, file, { contentType: "application/pdf", upsert: true });
  if (up.error) throw new Error(up.error.message);
  if (art.pdf_path) await sb().storage.from(BUCKET).remove([art.pdf_path]);
  return check(await sb().from("ex_articles").update({ pdf_path: path, pdf_name: name }).eq("id", art.id).select("*").single()) as ExArticle;
}

export async function pdfData(path: string) {
  const r = await sb().storage.from(BUCKET).download(path);
  if (r.error) throw new Error(r.error.message);
  return new Uint8Array(await r.data.arrayBuffer());
}

export async function updateArticle(id: string, patch: Partial<Omit<ExArticle, "id" | "project_id">>) {
  return check(await sb().from("ex_articles").update(patch).eq("id", id).select("*").single()) as ExArticle;
}

export async function deleteArticle(art: ExArticle) {
  if (art.pdf_path) await sb().storage.from(BUCKET).remove([art.pdf_path]);
  check(await sb().from("ex_articles").delete().eq("id", art.id));
}

export async function saveTemplateFields(id: string, fields: ExField[]) {
  check(await sb().from("ex_templates").update({ fields }).eq("id", id));
}

export async function createTemplate(projectId: string, name: string, fields: ExField[], position: number) {
  return check(await sb().from("ex_templates").insert({ project_id: projectId, name, fields, position }).select("*").single()) as ExTemplate;
}

export async function addHighlight(h: Omit<ExHighlight, "id" | "created_at" | "note" | "theme_id" | "image_path">) {
  return check(await sb().from("ex_highlights").insert(h).select("*").single()) as ExHighlight;
}

/** An area box: store the cropped picture next to the PDF, then the highlight. */
export async function addAreaHighlight(h: Omit<ExHighlight, "id" | "created_at" | "note" | "theme_id" | "image_path" | "text" | "kind">, image: Blob) {
  const path = `${h.project_id}/${h.article_id}/area_${Date.now()}.png`;
  const up = await sb().storage.from(BUCKET).upload(path, image, { contentType: "image/png" });
  if (up.error) throw new Error(up.error.message);
  return check(await sb().from("ex_highlights").insert({ ...h, kind: "area", text: `Area on page ${h.page}`, image_path: path }).select("*").single()) as ExHighlight;
}

const urlCache = new Map<string, Promise<string>>();
export function imageUrl(path: string) {
  if (!urlCache.has(path)) {
    urlCache.set(path, sb().storage.from(BUCKET).createSignedUrl(path, 60 * 60 * 6).then((r) => {
      if (r.error) throw new Error(r.error.message);
      return r.data.signedUrl;
    }));
  }
  return urlCache.get(path)!;
}

export async function updateHighlight(id: string, patch: Partial<Pick<ExHighlight, "note" | "theme_id" | "field_id">>) {
  check(await sb().from("ex_highlights").update(patch).eq("id", id));
}

export async function deleteHighlight(h: Pick<ExHighlight, "id" | "image_path">) {
  if (h.image_path) await sb().storage.from(BUCKET).remove([h.image_path]);
  check(await sb().from("ex_highlights").delete().eq("id", h.id));
}

export async function saveValue(v: { project_id: string; article_id: string; field_id: string; manual?: string; pin?: Pin | null }) {
  check(await sb().from("ex_values").upsert(v, { onConflict: "article_id,field_id" }));
}

/**
 * Copy screened articles (with their PDFs) from a review into an extraction project.
 * Articles already copied into that project are skipped, so it can be run again after more screening.
 */
export async function importFromReview(
  target: { projectId: string } | { title: string; reviewId: string },
  articles: Pick<Article, "id" | "title" | "authors" | "journal" | "year" | "doi" | "pdf_path" | "pdf_name">[],
  onProgress?: (done: number, total: number) => void,
) {
  const project = "projectId" in target ? { id: target.projectId } : await createProject(target.title, "", target.reviewId);
  const existing = check(await sb().from("ex_articles").select("source_article_id").eq("project_id", project.id)) as { source_article_id: string | null }[];
  const have = new Set(existing.map((x) => x.source_article_id));
  const todo = articles.filter((a) => !have.has(a.id));
  const tmpl = check(await sb().from("ex_templates").select("id").eq("project_id", project.id).order("position").limit(1)) as { id: string }[];
  let done = 0;
  let missingPdf = 0;
  for (const a of todo) {
    const art = check(await sb().from("ex_articles").insert({
      project_id: project.id, template_id: tmpl[0]?.id ?? null, source_article_id: a.id,
      title: a.title, authors: a.authors, journal: a.journal, year: a.year, doi: a.doi,
    }).select("*").single()) as ExArticle;
    if (a.pdf_path) {
      const file = await sb().storage.from("pdfs").download(a.pdf_path);
      if (file.data) await attachPdf(art, Object.assign(file.data, { name: a.pdf_name ?? "fulltext.pdf" }));
      else missingPdf++;
    } else {
      missingPdf++;
    }
    onProgress?.(++done, todo.length);
  }
  return { projectId: project.id, added: todo.length, skipped: articles.length - todo.length, missingPdf };
}

export async function createTheme(t: Pick<ExTheme, "project_id" | "name" | "color" | "position">) {
  return check(await sb().from("ex_themes").insert(t).select("*").single()) as ExTheme;
}

export async function updateTheme(id: string, patch: Partial<Pick<ExTheme, "name" | "color" | "description">>) {
  check(await sb().from("ex_themes").update(patch).eq("id", id));
}

export async function deleteTheme(id: string) {
  check(await sb().from("ex_themes").delete().eq("id", id));
}
