import { describe, expect, it } from "vitest";
import { numberArticles, parseSummary, vancouver } from "../src/lib/extract/summary";

describe("summary citations", () => {
  const hls = [{ id: "h1", article_id: "A" }, { id: "h2", article_id: "B" }, { id: "h3", article_id: "A" }];
  const arts = [{ id: "A" }, { id: "B" }, { id: "C" }];

  it("splits text and citations", () => {
    expect(parseSummary("Adherence rose [[h:h2]][[a:A]].")).toEqual([
      { kind: "text", text: "Adherence rose " },
      { kind: "cite", ref: "h", id: "h2" },
      { kind: "cite", ref: "a", id: "A" },
      { kind: "text", text: "." },
    ]);
  });

  it("numbers articles by first citation, then the rest", () => {
    const r = numberArticles("x [[h:h2]] y [[h:h3]] z [[h:h1]]", hls, arts);
    expect(r.order).toEqual(["B", "A", "C"]);
    expect(r.cited).toBe(2);
    expect(r.num.get("A")).toBe(2);
  });

  it("ignores citations to deleted passages", () => {
    expect(numberArticles("[[h:gone]] [[a:A]]", hls, arts).order).toEqual(["A", "B", "C"]);
  });

  it("formats Vancouver references", () => {
    expect(vancouver({ authors: ["Niu C", "Zhang P", "Wei L", "Dong J", "Xu C", "Yang Q", "Lyu D"], title: "The global burden of hypertension.", journal: "Front Cardiovasc Med", year: 2025, doi: "10.3389/fcvm.2025.1619445" }))
      .toBe("Niu C, Zhang P, Wei L, Dong J, Xu C, Yang Q, et al. The global burden of hypertension. Front Cardiovasc Med. 2025. doi:10.3389/fcvm.2025.1619445");
    expect(vancouver({ authors: [], title: "Untitled", journal: "", year: null, doi: "" })).toBe("Untitled.");
  });
});

import { cellText, countBy } from "../src/lib/extract/table";
describe("insights helpers", () => {
  it("counts labels case-insensitively with a bucket for blanks", () => {
    expect(countBy(["Indonesia", "indonesia.", "", null, "Global"])).toEqual([
      { label: "Indonesia", n: 2 }, { label: "Not recorded", n: 2 }, { label: "Global", n: 1 },
    ]);
  });
  it("puts typed text before highlights", () => {
    const hs = [{ article_id: "A", field_id: "f", note: "", text: "West Java" }, { article_id: "A", field_id: "f", note: "Bandung", text: "x" }] as never[];
    const vs = [{ article_id: "A", field_id: "f", manual: "Indonesia ", pin: null }] as never[];
    expect(cellText("A", "f", hs, vs)).toBe("Indonesia · West Java · Bandung");
  });
});
