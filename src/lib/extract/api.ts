"use client";
import { parsePDF } from "../import/pdf";
import { fetchAll, sb } from "../supabase";
import { DEFAULT_TEMPLATES, type ExArticle, type ExField, type ExHighlight, type ExProject, type ExTemplate, type ExValue, type Pin } from "./model";

const BUCKET = "extract-pdfs";

function check<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data;
}

export async function listProjects() {
  return check(await sb().from("ex_projects").select("*, ex_articles(count)").order("updated_at", { ascending: false })) as (ExProject & { ex_articles: { count: number }[] })[];
}

export async function createProject(title: string, description: string) {
  const { data: u } = await sb().auth.getUser();
  const p = check(await sb().from("ex_projects").insert({ title, description, owner_id: u.user!.id }).select("*").single()) as ExProject;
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
  const [project, templates, articles, highlights, values] = await Promise.all([
    sb().from("ex_projects").select("*").eq("id", projectId).single(),
    sb().from("ex_templates").select("*").eq("project_id", projectId).order("position").order("created_at"),
    sb().from("ex_articles").select("*").eq("project_id", projectId).order("created_at"),
    fetchAll<ExHighlight>((a, b) => sb().from("ex_highlights").select("*").eq("project_id", projectId).order("created_at").range(a, b)),
    fetchAll<ExValue>((a, b) => sb().from("ex_values").select("*").eq("project_id", projectId).range(a, b)),
  ]);
  return {
    project: check(project) as ExProject,
    templates: check(templates) as ExTemplate[],
    articles: check(articles) as ExArticle[],
    highlights,
    values,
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

export async function addHighlight(h: Omit<ExHighlight, "id" | "created_at" | "note" | "theme_id">) {
  return check(await sb().from("ex_highlights").insert(h).select("*").single()) as ExHighlight;
}

export async function updateHighlight(id: string, patch: Partial<Pick<ExHighlight, "note" | "theme_id" | "field_id">>) {
  check(await sb().from("ex_highlights").update(patch).eq("id", id));
}

export async function deleteHighlight(id: string) {
  check(await sb().from("ex_highlights").delete().eq("id", id));
}

export async function saveValue(v: { project_id: string; article_id: string; field_id: string; manual?: string; pin?: Pin | null }) {
  check(await sb().from("ex_values").upsert(v, { onConflict: "article_id,field_id" }));
}
