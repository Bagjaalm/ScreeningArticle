import { describe, expect, it } from "vitest";
import { looksLikeDecisionCSV, parseDecisionCSV, planDecisions, splitReason, verdictOf } from "../src/lib/import/decisions";

const CSV = `﻿id,title,doi,title_abstract_decision,title_abstract_reasons,full_text_decision,pra_skrining_claude,alasan_claude
10,Blood pressure control in adults,10.1/a,undecided,,undecided,Exclude jelas,Topik lain: AF bleeding
11,Salt intake and hypertension,,exclude,Wrong publication type,undecided,Sudah kamu exclude,
12,Another title about hypertension,,undecided,,undecided,Sisa untuk diskrining,
13,Salt intake and hypertension again,,undecided,,undecided,Duplikat,Duplikat dari id 11
14,Not in this review at all please,,undecided,,undecided,Exclude jelas,Genetik/omik
15,Moved article with new seq here,10.1/b,undecided,,undecided,Include,
`;

const arts = [
  { id: "a10", seq: 10, title: "Blood pressure control in adults", doi: "", pmid: "", dup_status: null },
  { id: "a11", seq: 11, title: "Salt intake and hypertension", doi: "", pmid: "", dup_status: null },
  { id: "a12", seq: 12, title: "Another title about hypertension", doi: "", pmid: "", dup_status: null },
  { id: "a13", seq: 13, title: "Salt intake and hypertension again", doi: "", pmid: "", dup_status: null },
  { id: "a99", seq: 99, title: "Moved article with new seq here", doi: "https://doi.org/10.1/B", pmid: "", dup_status: null },
  { id: "a15", seq: 15, title: "Something different", doi: "", pmid: "", dup_status: null },
];

describe("decision import", () => {
  it("reads verdicts", () => {
    expect(verdictOf("Exclude jelas")).toBe("exclude");
    expect(verdictOf("Sudah kamu exclude")).toBe("exclude");
    expect(verdictOf("Sisa untuk diskrining")).toBe(null);
    expect(verdictOf("Duplikat")).toBe("duplicate");
    expect(verdictOf("undecided")).toBe(null);
    expect(verdictOf("Include")).toBe("include");
    expect(verdictOf("maybe")).toBe("maybe");
  });

  it("splits category reasons", () => {
    expect(splitReason("Topik lain: AF bleeding")).toEqual({ reason: "Topik lain", note: "Topik lain: AF bleeding" });
    expect(splitReason("Genetik/omik")).toEqual({ reason: "Genetik/omik", note: "" });
  });

  it("detects decision files", () => {
    expect(looksLikeDecisionCSV(CSV)).toBe(true);
    expect(looksLikeDecisionCSV("title,abstract,doi\nx,y,z")).toBe(false);
  });

  it("matches rows and plans decisions without touching your own", () => {
    const file = parseDecisionCSV(CSV)!;
    expect(file.columns.extra).toBe("pra_skrining_claude");
    expect(file.columns.extraReasons).toBe("alasan_claude");
    const plan = planDecisions(file, arts, new Set(["a11|title_abstract"]), { overwrite: false, knownReasons: ["Wrong publication type"] });
    expect(plan.matched).toBe(5);
    expect(plan.unmatched).toEqual(["14"]);
    expect(plan.kept).toBe(1);
    expect(plan.undecided).toBe(1);
    expect(plan.duplicates).toEqual([{ dropId: "a13", keepId: "a11" }]);
    expect(plan.decisions).toEqual([
      { articleId: "a10", stage: "title_abstract", decision: "exclude", reasons: ["Topik lain"], note: "Topik lain: AF bleeding", fromExtra: true },
      { articleId: "a99", stage: "title_abstract", decision: "include", reasons: [], note: "", fromExtra: true },
    ]);
    expect(plan.newReasons).toEqual(["Topik lain"]);
  });
});
