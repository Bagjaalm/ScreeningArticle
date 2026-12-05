import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES, cleanSelection, mergeRects, nextColor, shortCite } from "../src/lib/extract/model";

describe("mergeRects", () => {
  it("joins spans on the same line and keeps lines apart", () => {
    const out = mergeRects([
      { p: 1, x: 0.1, y: 0.2, w: 0.1, h: 0.02 },
      { p: 1, x: 0.2, y: 0.2005, w: 0.15, h: 0.02 },
      { p: 1, x: 0.1, y: 0.23, w: 0.3, h: 0.02 },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0].x).toBeCloseTo(0.1);
    expect(out[0].w).toBeCloseTo(0.25);
  });
  it("drops boxes inside another and empty ones", () => {
    const out = mergeRects([
      { p: 2, x: 0.1, y: 0.1, w: 0.5, h: 0.03 },
      { p: 2, x: 0.2, y: 0.105, w: 0.1, h: 0.02 },
      { p: 2, x: 0.7, y: 0.5, w: 0, h: 0 },
    ]);
    expect(out).toEqual([{ p: 2, x: 0.1, y: 0.1, w: 0.5, h: 0.03 }]);
  });
  it("keeps pages separate", () => {
    expect(mergeRects([{ p: 1, x: 0, y: 0.9, w: 0.2, h: 0.02 }, { p: 2, x: 0, y: 0.9, w: 0.2, h: 0.02 }])).toHaveLength(2);
  });
});

describe("helpers", () => {
  it("cleans selected PDF text", () => {
    expect(cleanSelection("blood pres-\nsure  was\n  lower")).toBe("blood pressure was lower");
  });
  it("short citations", () => {
    expect(shortCite({ authors: ["Pratiwi D", "Hidayat A", "Lestari R"], year: 2023, title: "x" })).toBe("Pratiwi et al., 2023");
    expect(shortCite({ authors: ["Okafor C", "Eze B"], year: 2021, title: "x" })).toBe("Okafor & Eze, 2021");
    expect(shortCite({ authors: [], year: null, title: "SMS reminders to improve adherence" })).toBe("SMS reminders to improve");
  });
  it("picks an unused colour for a new box", () => {
    const fields = DEFAULT_TEMPLATES[0].fields;
    expect(fields.map((f) => f.color)).not.toContain(nextColor(fields));
  });
  it("default templates have unique box ids and one findings box", () => {
    for (const t of DEFAULT_TEMPLATES) {
      expect(new Set(t.fields.map((f) => f.id)).size).toBe(t.fields.length);
      expect(t.fields.filter((f) => f.findings)).toHaveLength(1);
    }
  });
});
