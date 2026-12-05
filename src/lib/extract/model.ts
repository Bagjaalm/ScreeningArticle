// Pure types and helpers for the extraction workspace (no browser or Supabase here, so they are testable).

export type ExStatus = "not_started" | "in_progress" | "completed";

export interface ExField {
  id: string;
  label: string;
  color: string;
  /** highlights in this box are findings: they get a short note and a theme */
  findings?: boolean;
}

export interface ExProject {
  id: string;
  title: string;
  description: string;
  owner_id: string;
  source_review_id: string | null;
  summary: string;
  created_at: string;
  updated_at: string;
}

export interface ExTemplate {
  id: string;
  project_id: string;
  name: string;
  fields: ExField[];
  position: number;
}

export interface ExArticle {
  id: string;
  project_id: string;
  title: string;
  authors: string[];
  journal: string;
  year: number | null;
  doi: string;
  pdf_path: string | null;
  pdf_name: string | null;
  template_id: string | null;
  status: ExStatus;
  source_article_id: string | null;
  created_at: string;
}

/** A box on the page, as fractions (0..1) of the page's width and height. */
export interface Rect {
  p: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ExHighlight {
  id: string;
  project_id: string;
  article_id: string;
  field_id: string;
  kind: "text" | "area";
  page: number;
  rects: Rect[];
  text: string;
  note: string;
  image_path: string | null;
  theme_id: string | null;
  created_at: string;
}

export interface ExTheme {
  id: string;
  project_id: string;
  name: string;
  color: string;
  description: string;
  position: number;
}

export interface Pin {
  p: number;
  x: number;
  y: number;
}

export interface ExValue {
  project_id: string;
  article_id: string;
  field_id: string;
  manual: string;
  pin: Pin | null;
}

export const STATUS_LABEL: Record<ExStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

/** Box colours. Each `c` is dark enough for text on white (4.5:1); `t` is its highlight tint. */
export const PALETTE: { c: string; t: string }[] = [
  { c: "#dc2626", t: "#fde2e2" },
  { c: "#c2410c", t: "#ffe8d6" },
  { c: "#2563eb", t: "#dbeafe" },
  { c: "#0e7490", t: "#d5f3f8" },
  { c: "#7c3aed", t: "#ede4fe" },
  { c: "#be185d", t: "#fce1ee" },
  { c: "#a16207", t: "#fef3c7" },
  { c: "#15803d", t: "#dcfce7" },
  { c: "#475569", t: "#e2e8f0" },
  { c: "#0f766e", t: "#ccfbf1" },
  { c: "#9333ea", t: "#f3e8ff" },
  { c: "#4d7c0f", t: "#ecfccb" },
];

export function tintOf(color: string) {
  return PALETTE.find((x) => x.c.toLowerCase() === color.toLowerCase())?.t ?? "#eef0f3";
}

/** The first palette colour not already used by these fields (cycles when all are used). */
export function nextColor(fields: Pick<ExField, "color">[]) {
  const used = new Set(fields.map((f) => f.color.toLowerCase()));
  return (PALETTE.find((x) => !used.has(x.c)) ?? PALETTE[fields.length % PALETTE.length]).c;
}

export function fieldId() {
  return Math.random().toString(36).slice(2, 10);
}

const f = (id: string, label: string, color: string, findings = false): ExField => ({ id, label, color, ...(findings ? { findings } : {}) });

export const DEFAULT_TEMPLATES: { name: string; fields: ExField[] }[] = [
  {
    name: "RCT / clinical trial",
    fields: [
      f("design", "Study design", "#dc2626"),
      f("setting", "Country / setting", "#c2410c"),
      f("sample", "Sample size", "#2563eb"),
      f("population", "Population", "#0e7490"),
      f("intervention", "Intervention", "#7c3aed"),
      f("comparator", "Comparator", "#be185d"),
      f("outcome", "Outcomes", "#a16207"),
      f("findings", "Main findings", "#15803d", true),
      f("notes", "My notes", "#475569"),
    ],
  },
  {
    name: "Qualitative",
    fields: [
      f("design", "Study design", "#dc2626"),
      f("setting", "Country / setting", "#c2410c"),
      f("participants", "Participants", "#2563eb"),
      f("data_collection", "Data collection", "#0e7490"),
      f("findings", "Main findings / themes", "#15803d", true),
      f("notes", "My notes", "#475569"),
    ],
  },
  {
    name: "Cohort / observational",
    fields: [
      f("design", "Study design", "#dc2626"),
      f("setting", "Country / setting", "#c2410c"),
      f("sample", "Sample size", "#2563eb"),
      f("exposure", "Exposure / intervention", "#7c3aed"),
      f("outcome", "Outcomes", "#a16207"),
      f("findings", "Main findings", "#15803d", true),
      f("notes", "My notes", "#475569"),
    ],
  },
];

/**
 * Turn the browser's selection rectangles (one per text span, often overlapping)
 * into a few clean boxes: one per line, as fractions of the page.
 */
export function mergeRects(rects: Rect[], tol = 0.004): Rect[] {
  const valid = rects.filter((r) => r.w > 0.0005 && r.h > 0.0005);
  const sorted = [...valid].sort((a, b) => a.p - b.p || a.y - b.y || a.x - b.x);
  const out: Rect[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    const sameLine = last && last.p === r.p && Math.abs(last.y + last.h / 2 - (r.y + r.h / 2)) < Math.max(last.h, r.h) * 0.5;
    if (sameLine && r.x <= last.x + last.w + tol * 3) {
      const x = Math.min(last.x, r.x);
      const y = Math.min(last.y, r.y);
      last.w = Math.max(last.x + last.w, r.x + r.w) - x;
      last.h = Math.max(last.y + last.h, r.y + r.h) - y;
      last.x = x;
      last.y = y;
    } else {
      out.push({ ...r });
    }
  }
  // drop boxes fully inside another (selection often reports a parent and its children)
  return out.filter((r, i) => !out.some((o, j) => j !== i && o.p === r.p && o.x <= r.x + tol && o.y <= r.y + tol &&
    o.x + o.w >= r.x + r.w - tol && o.y + o.h >= r.y + r.h - tol && (o.w * o.h > r.w * r.h || j < i)));
}

/** Tidy text copied out of a PDF: join hyphenated line breaks and collapse whitespace. */
export function cleanSelection(text: string) {
  return text.replace(/(\w)-\s*\n\s*(\w)/g, "$1$2").replace(/\s+/g, " ").trim();
}

/** Short form for citations and lists, e.g. "Pratiwi et al., 2023". */
export function shortCite(a: Pick<ExArticle, "authors" | "year" | "title">) {
  const first = (a.authors[0] ?? "").split(/[ ,]/)[0];
  const who = !first ? a.title.split(/\s+/).slice(0, 4).join(" ") : a.authors.length > 2 ? `${first} et al.` : a.authors.length === 2 ? `${first} & ${(a.authors[1] ?? "").split(/[ ,]/)[0]}` : first;
  return a.year ? `${who}, ${a.year}` : who;
}
