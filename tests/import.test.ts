import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectFormat, parseText } from "../src/lib/import";
import { findDuplicates, wordDiff } from "../src/lib/dedupe";

const fx = (n: string) => readFileSync(join(__dirname, "fixtures", n), "utf8");
const TITLE = "Efficacy of an mHealth App to Support Patients' Self-Management of Hypertension: Randomized Controlled Trial";

const cases: [string, string][] = [
  ["sample.ris", "ris"],
  ["sample.nbib", "nbib"],
  ["sample.ciw", "ciw"],
  ["sample.bib", "bibtex"],
  ["sample.csv", "csv"],
  ["sample.enw", "endnote_tagged"],
  ["sample_endnote.xml", "endnote_xml"],
  ["sample_pubmed.xml", "pubmed_xml"],
];

describe("importers", () => {
  for (const [file, fmt] of cases) {
    it(`parses ${file}`, () => {
      const text = fx(file);
      expect(detectFormat(file, text)).toBe(fmt);
      const refs = parseText(fmt as never, text);
      expect(refs.length).toBe(fmt === "pubmed_xml" ? 1 : 2);
      const r = refs[0];
      expect(r.title.replace(/\.$/, "")).toBe(TITLE);
      expect(r.doi).toBe("10.2196/43809");
      expect(r.year).toBe(2023);
      expect(r.authors.length).toBeGreaterThanOrEqual(2);
      expect(r.authors[0]).toMatch(/^Liu/);
      if (fmt !== "csv") expect(r.journal.toLowerCase()).toContain("internet research");
      expect(r.abstract.toLowerCase()).toContain("hypertension");
      expect(refs[1]?.title ?? "Smartphone Apps").toMatch(/Smartphone Apps/);
    });
  }
  it("cleans bibtex latex", () => {
    const r = parseText("bibtex", fx("sample.bib"));
    expect(r[0].authors[2]).toBe("Yu, Péng");
    expect(r[0].abstract).toBe("Hypertension is a significant global disease burden.");
    expect(r[1].journal).toBe("Proc. Something");
  });
  it("pubmed structured abstract & pmid", () => {
    const r = parseText("pubmed_xml", fx("sample_pubmed.xml"))[0];
    expect(r.pmid).toBe("38113071");
    expect(r.abstract).toContain("BACKGROUND: Hypertension is a significant burden.");
    expect(r.pub_date).toBe("2023-12-19");
  });
  it("ris doi from url and pmid from AN", () => {
    const r = parseText("ris", fx("sample.ris"));
    expect(r[0].pmid).toBe("38113071");
    expect(r[1].doi).toBe("10.2196/13645");
  });
});

describe("dedupe", () => {
  it("finds cross-format duplicates", () => {
    const all = cases.flatMap(([f, fmt], k) =>
      parseText(fmt as never, fx(f)).map((r, i) => ({ ...r, id: `${k}-${i}` })),
    );
    const pairs = findDuplicates(all);
    const ids = new Set(pairs.flatMap((p) => [p.a, p.b]));
    expect(ids.has("0-0") && ids.has("1-0")).toBe(true);
    // the two different papers are never paired
    expect(pairs.some((p) => p.a.endsWith("-0") !== p.b.endsWith("-0"))).toBe(false);
  });
  it("tolerates a typo", () => {
    const pairs = findDuplicates([
      { id: "a", title: "Telemedicine and M-Health in Hypertension Management", authors: ["Omboni S"], year: 2016, journal: "", doi: "", pmid: "" },
      { id: "b", title: "Telemedicine and mHealth in Hypertension Managment.", authors: ["Omboni, S."], year: 2016, journal: "", doi: "", pmid: "" },
      { id: "c", title: "Something entirely different about diabetes", authors: ["X"], year: 2016, journal: "", doi: "", pmid: "" },
    ]);
    expect(pairs.length).toBe(1);
    expect(pairs[0].score).toBeGreaterThan(0.85);
  });
  it("word diff", () => {
    const [a, b] = wordDiff("a quick fox", "a slow fox");
    expect(a.filter((x) => x.changed).map((x) => x.text)).toEqual(["quick"]);
    expect(b.filter((x) => x.changed).map((x) => x.text)).toEqual(["slow"]);
  });
});

import { mmatOverall, nosOverall, rob2Overall, rob2SuggestD1, robinsOverall } from "../src/lib/rob-tools";
describe("risk of bias scoring", () => {
  it("rob2", () => {
    expect(rob2Overall({ d1: "Low", d2: "Low", d3: "Low", d4: "Low", d5: "Low" })).toBe("Low");
    expect(rob2Overall({ d1: "Low", d2: "Some concerns", d3: "Low", d4: "Low", d5: "Low" })).toBe("Some concerns");
    expect(rob2Overall({ d1: "High", d2: "Low", d3: "Low", d4: "Low", d5: "Low" })).toBe("High");
    expect(rob2Overall({ d1: "Low" })).toBe("");
    expect(rob2SuggestD1({ "1.1": "Y", "1.2": "Y", "1.3": "N" })).toBe("Low");
    expect(rob2SuggestD1({ "1.1": "Y", "1.2": "N", "1.3": "N" })).toBe("High");
  });
  it("robins", () => {
    const j = { d1: "Moderate", d2: "Low", d3: "Low", d4: "Low", d5: "Serious", d6: "Low", d7: "Low" };
    expect(robinsOverall(j)).toBe("Serious");
  });
  it("mmat", () => {
    expect(mmatOverall("rct", { S1: "Yes", S2: "Yes", "2.1": "Yes", "2.2": "Yes", "2.3": "No", "2.4": "Can't tell", "2.5": "Yes" })).toBe("3/5 criteria met");
  });
  it("nos cohort", () => {
    const a = { S1: "Somewhat representative", S2: "Drawn from the same community as the exposed cohort", S3: "Secure record (e.g. surgical records)", S4: "Yes", C1: "Yes", C2: "No", O1: "Record linkage", O2: "Yes", O3: "No statement" };
    expect(nosOverall("cohort", a)).toBe("Good (7★)");
  });
});
