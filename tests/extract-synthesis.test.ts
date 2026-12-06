import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ExArticle, ExHighlight, ExTemplate, ExTheme } from "../src/lib/extract/model";
import { buildSynthesis, synthesisReferences, synthesisRows } from "../src/lib/extract/synthesis";
import { Packer } from "docx";
import { synthesisDocument } from "../src/lib/extract/synthesis-docx";

const art = (id: string, author: string, year: number): ExArticle => ({
  id, project_id: "P", title: `Study ${id}`, authors: [author], journal: "J", year, doi: "", pdf_path: null, pdf_name: null,
  template_id: "T", status: "completed", source_article_id: null, created_at: "",
});
const hl = (id: string, article_id: string, theme_id: string | null, page: number, note = ""): ExHighlight => ({
  id, project_id: "P", article_id, field_id: "findings", kind: "text", page, rects: [], text: `text ${id}`, note, image_path: null, theme_id, created_at: id,
});
const theme = (id: string, name: string, description = ""): ExTheme => ({ id, project_id: "P", name, color: "#dc2626", description, position: 0 });

const articles = [art("A", "Pratiwi S", 2023), art("B", "Lee K", 2021), art("C", "Ng T", 2020)];
const themes = [theme("t1", "Barriers", "Cost was the main barrier."), theme("t2", "Facilitators")];
const findings = [hl("h1", "A", "t1", 5, "cost"), hl("h2", "B", "t1", 2), hl("h3", "A", "t1", 1), hl("h4", "C", null, 3)];
const num = new Map([["B", 1], ["A", 2], ["C", 3]]);
const templates: ExTemplate[] = [{ id: "T", project_id: "P", name: "x", position: 0, fields: [{ id: "findings", label: "Main findings", color: "#15803d", findings: true }] }];

describe("synthesis by theme", () => {
  const groups = buildSynthesis(themes, findings, articles, num);

  it("groups findings by theme and study, counting studies", () => {
    expect(groups.map((g) => g.name)).toEqual(["Barriers", "Facilitators", "Not grouped yet"]);
    expect(groups[0].studies.map((s) => s.article.id)).toEqual(["B", "A"]);
    expect(groups[0].studies[1].items.map((h) => h.id)).toEqual(["h3", "h1"]);
    expect(groups[0].findings).toBe(3);
    expect(groups[1].studies).toEqual([]);
    expect(groups[2].studies.map((s) => s.article.id)).toEqual(["C"]);
  });

  it("makes one spreadsheet row per finding, plus a row for an empty theme", () => {
    const rows = synthesisRows(groups, templates, num, articles.length);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ theme: "Barriers", "studies supporting theme": 2, "ref no": 1, citation: "Lee, 2021", "my theme summary": "Cost was the main barrier." });
    expect(rows[3]).toMatchObject({ theme: "Facilitators", "studies supporting theme": 0, citation: "" });
  });

  it("lists references in number order", () => {
    expect(synthesisReferences(groups, num).map((r) => r.n)).toEqual([1, 2, 3]);
  });

  it("writes a Word document with the theme summary and evidence", async () => {
    const buf = await Packer.toBuffer(synthesisDocument("My review", groups, num, 3));
    const file = join(mkdtempSync(join(tmpdir(), "syn-")), "s.docx");
    writeFileSync(file, buf);
    const xml = execFileSync("unzip", ["-p", file, "word/document.xml"]).toString();
    expect(xml).toContain("Cost was the main barrier.");
    expect(xml).toContain("Supported by 2 of 3 studies");
    expect(xml).toContain("Pratiwi, 2023");
  });
});
