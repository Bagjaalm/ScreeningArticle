import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { detectFormat, parseText } from "../src/lib/import";
import { scopusName, splitName, toRIS, toScopusCSV, toWoS, wosName } from "../src/lib/export-biblio";

const fx = (n: string) => readFileSync(join(__dirname, "fixtures", n), "utf8");

describe("bibliometric export", () => {
  it("normalises author names", () => {
    expect(splitName("Liu, Feng")).toEqual({ last: "Liu", given: "Feng" });
    expect(wosName("Liu F")).toBe("Liu, F");
    expect(wosName("Feng Liu")).toBe("Liu, F");
    expect(wosName("Liu, Jean-Paul")).toBe("Liu, J-P");
    expect(scopusName("Liu, Feng Song")).toBe("Liu F.S.");
  });

  it("round-trips Web of Science plain text, keeping every tag", () => {
    const src = fx("sample.ciw");
    const refs = parseText("ciw", src);
    const out = toWoS(refs);
    expect(detectFormat("x.txt", out)).toBe("ciw");
    expect(out).toContain("UT WOS:001131000000001");
    expect(out).toContain("AU Liu, F\n   Song, T\n   Yu, P\n");
    const again = parseText("ciw", out);
    expect(again.map((r) => [r.title, r.doi, r.authors])).toEqual(refs.map((r) => [r.title, r.doi, r.authors]));
    expect(again[0].raw!.fields).toEqual(refs[0].raw!.fields);
  });

  it("turns WoS tab-delimited into plain text with cited references one per line", () => {
    const text = fx("sample_wos_tab.txt");
    expect(detectFormat("savedrecs.txt", text)).toBe("csv");
    const refs = parseText("csv", text);
    expect(refs).toHaveLength(1);
    expect(refs[0].title).toBe('Efficacy of an "mHealth" App for Hypertension');
    expect(refs[0].authors).toEqual(["Liu, F", "Song, T"]);
    const out = toWoS(refs);
    expect(out).toContain("CR Alessa T, 2019, JMIR MHEALTH UHEALTH, V7, DOI 10.2196/13645\n   Smith J, 2020, LANCET, V1, P2\n");
    expect(out).toContain("C1 [Liu, F] Univ A, China.");
    expect(parseText("ciw", out)[0].doi).toBe("10.2196/43809");
  });

  it("rebuilds WoS records for other sources", () => {
    const out = toWoS(parseText("ris", fx("sample.ris")));
    const back = parseText("ciw", out);
    expect(back).toHaveLength(2);
    expect(back[0].doi).toBe("10.2196/43809");
    expect(out).toMatch(/^AU Liu, F$/m);
    expect(out).toMatch(/^SO JOURNAL OF MEDICAL INTERNET RESEARCH$/m);
  });

  it("round-trips Scopus CSV with references and ids", () => {
    const refs = parseText("csv", fx("sample_scopus.csv"));
    const ris = parseText("ris", fx("sample.ris"));
    const out = toScopusCSV([...refs, ris[1]]);
    const header = out.replace(/^﻿/, "").split("\n")[0];
    expect(header.startsWith("Authors,Author full names,Author(s) ID,Title")).toBe(true);
    expect(out).toContain("2-s2.0-85180000000");
    expect(out).toContain("Alessa T., Smartphone apps");
    const back = parseText("csv", out);
    expect(back).toHaveLength(2);
    expect(back[0].doi).toBe("10.2196/43809");
    expect(back[1].title).toMatch(/Smartphone Apps/);
  });

  it("keeps original RIS tags", () => {
    const src = "TY  - JOUR\nTI  - A title\nAU  - Doe, J\nN1  - References: X; Y\nC1  - custom\nER  - \n";
    const out = toRIS(parseText("ris", src));
    expect(out).toContain("N1  - References: X; Y\n");
    expect(out).toContain("C1  - custom\n");
  });
});
