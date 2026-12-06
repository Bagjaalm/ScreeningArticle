// Word (.docx) export of the synthesis by theme. Loaded only when the button is pressed.
import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType } from "docx";
import { shortCite } from "./model";
import { synthesisReferences, supportLabel, type SynthGroup } from "./synthesis";

const hex = (c: string) => c.replace("#", "").toUpperCase();

function paragraphs(text: string, italic = false) {
  return text.split(/\n+/).filter((l) => l.trim()).map((l) => new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: l.trim(), italics: italic })] }));
}

function cell(text: string, opts: { bold?: boolean; fill?: string; width: number } ) {
  return new TableCell({
    width: { size: opts.width, type: WidthType.PERCENTAGE },
    shading: opts.fill ? { type: ShadingType.CLEAR, color: "auto", fill: opts.fill } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new Paragraph({ children: [new TextRun({ text, bold: opts.bold })] })],
  });
}

export function synthesisDocument(title: string, groups: SynthGroup[], num: Map<string, number>, totalStudies: number) {
  const shown = groups.filter((g) => g.studies.length || g.theme?.description.trim());
  const body: (Paragraph | Table)[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
    new Paragraph({ spacing: { after: 240 }, children: [new TextRun({ text: `Synthesis by theme · ${totalStudies} stud${totalStudies === 1 ? "y" : "ies"} in the project`, color: "52606D" })] }),
  ];

  // overview table
  body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun("Overview")] }));
  body.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({ tableHeader: true, children: [
        cell("Theme", { bold: true, fill: "EEF0F3", width: 25 }),
        cell("Studies", { bold: true, fill: "EEF0F3", width: 15 }),
        cell("Findings", { bold: true, fill: "EEF0F3", width: 12 }),
        cell("Supporting studies", { bold: true, fill: "EEF0F3", width: 48 }),
      ] }),
      ...shown.map((g) => new TableRow({ children: [
        cell(g.name, { bold: true, width: 25 }),
        cell(supportLabel(g.studies.length, totalStudies), { width: 15 }),
        cell(String(g.findings), { width: 12 }),
        cell(g.studies.map((s) => `[${num.get(s.article.id) ?? "?"}] ${shortCite(s.article)}`).join("; ") || "–", { width: 48 }),
      ] })),
    ],
  }));

  for (const g of shown) {
    body.push(new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { before: 360 },
      border: { left: { style: BorderStyle.SINGLE, size: 24, color: hex(g.color), space: 8 } },
      children: [new TextRun(g.name)],
    }));
    body.push(new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: `Supported by ${supportLabel(g.studies.length, totalStudies)} · ${g.findings} finding${g.findings === 1 ? "" : "s"}`, color: "52606D" })] }));
    const summary = g.theme?.description.trim() ?? "";
    if (summary) {
      body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Summary")] }));
      body.push(...paragraphs(summary));
    }
    if (g.studies.length) body.push(new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun("Evidence")] }));
    for (const s of g.studies) {
      body.push(new Paragraph({
        spacing: { before: 160, after: 60 },
        children: [
          new TextRun({ text: `[${num.get(s.article.id) ?? "?"}] ${shortCite(s.article)}`, bold: true }),
          new TextRun({ text: ` — ${s.article.title}`, color: "52606D" }),
        ],
      }));
      for (const h of s.items) {
        const runs: TextRun[] = [];
        if (h.note.trim()) runs.push(new TextRun({ text: h.note.trim(), bold: true }));
        const quote = h.kind === "area" ? "(picture of an area)" : h.text.trim();
        if (quote) runs.push(new TextRun({ text: `${runs.length ? " — " : ""}“${quote}”`, italics: true }));
        runs.push(new TextRun({ text: ` (p. ${h.page})`, color: "52606D" }));
        body.push(new Paragraph({ bullet: { level: 0 }, children: runs }));
      }
    }
  }

  const refs = synthesisReferences(shown, num);
  if (refs.length) {
    body.push(new Paragraph({ heading: HeadingLevel.HEADING_1, spacing: { before: 360 }, children: [new TextRun("References")] }));
    for (const r of refs) {
      body.push(new Paragraph({ alignment: AlignmentType.LEFT, indent: { left: 440, hanging: 440 }, spacing: { after: 80 }, children: [new TextRun(`${r.n}. ${r.text}`)] }));
    }
  }

  return new Document({
    creator: "Saring",
    title,
    styles: { default: { document: { run: { font: "Calibri", size: 22 } } } },
    sections: [{ children: body }],
  });
}

export async function synthesisDocx(title: string, groups: SynthGroup[], num: Map<string, number>, totalStudies: number) {
  return Packer.toBlob(synthesisDocument(title, groups, num, totalStudies));
}
