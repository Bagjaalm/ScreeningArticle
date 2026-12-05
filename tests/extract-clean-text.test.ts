import { describe, expect, it } from "vitest";
import { buildBlocks, covered, findGutter, type RawItem } from "../src/lib/extract/clean-text";

const W = 600;
const H = 800;
function col(x: number, y0: number, lines: string[], size = 10): RawItem[] {
  return lines.map((s, k) => ({ str: s, x, y: y0 + k * 13, w: 230, h: size }));
}
const text = (b: { tokens: { text: string }[] }) => b.tokens.map((t) => t.text).join("");

describe("clean text", () => {
  const items: RawItem[] = [
    { str: "A trial of SMS reminders", x: 100, y: 40, w: 400, h: 18 },
    ...col(40, 100, ["Left column first line of the", "methods text that contin-", "ues here."]),
    ...col(320, 100, ["Right column starts here and", "keeps going down the page", "until the end."]),
    ...col(40, 160, ["Left column second para-", "graph is here.", "More left text."]),
    ...col(320, 160, ["Right second paragraph text", "on the right.", "Done."]),
  ];

  it("finds the gutter of a two-column page", () => {
    const g = findGutter(items, W);
    expect(g).not.toBeNull();
    expect(g!).toBeGreaterThan(270);
    expect(g!).toBeLessThan(320);
  });

  it("reads the left column before the right one and keeps the title apart", () => {
    const blocks = buildBlocks([{ items, width: W, height: H }]);
    expect(blocks[0].kind).toBe("heading");
    expect(text(blocks[0])).toBe("A trial of SMS reminders");
    const all = blocks.map(text).join(" | ");
    expect(all.indexOf("Left column first")).toBeLessThan(all.indexOf("Left column second"));
    expect(all.indexOf("Left column second")).toBeLessThan(all.indexOf("Right column starts"));
    expect(all).toContain("methods text that continues here.");
    expect(all).toContain("Left column second paragraph is here.");
  });

  it("keeps each piece's box on the page", () => {
    const blocks = buildBlocks([{ items, width: W, height: H }]);
    const tok = blocks.flatMap((b) => b.tokens).find((t) => t.text.startsWith("Right column starts"))!;
    expect(tok.rect!.p).toBe(1);
    expect(tok.rect!.x).toBeCloseTo(320 / W);
    expect(covered(tok.rect!, [{ p: 1, x: 0.5, y: 0.1, w: 0.45, h: 0.03 }])).toBe(true);
    expect(covered(tok.rect!, [{ p: 2, x: 0.5, y: 0.1, w: 0.45, h: 0.03 }])).toBe(false);
  });

  it("treats a one-column page as one column", () => {
    const one = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((k) => ({ str: `line ${k} of text`, x: 60, y: 100 + k * 13, w: 480, h: 10 }));
    expect(findGutter(one, W)).toBeNull();
    expect(buildBlocks([{ items: one, width: W, height: H }])).toHaveLength(1);
  });
});
