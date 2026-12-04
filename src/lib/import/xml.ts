import { XMLParser } from "fast-xml-parser";
import { emptyRef, finalize, hasContent, type ParsedRef } from "./types";

type Node = unknown;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  preserveOrder: false,
  trimValues: false,
  parseTagValue: false,
  processEntities: true,
  htmlEntities: true,
  isArray: (name) =>
    [
      "record", "author", "keyword", "url", "PubmedArticle", "PubmedBookArticle", "Author",
      "AbstractText", "ArticleId", "Keyword", "ELocationID", "PublicationType", "style", "MeshHeading",
    ].includes(name),
});

/** Concatenate all text inside a node (handles <style> wrappers and mixed content). */
export function text(node: Node): string {
  if (node == null) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(text).join(" ");
  if (typeof node === "object") {
    const o = node as Record<string, Node>;
    let s = "";
    for (const [k, v] of Object.entries(o)) {
      if (k.startsWith("@")) continue;
      s += (s ? " " : "") + text(v);
    }
    return s;
  }
  return "";
}

const arr = <T,>(x: T | T[] | undefined | null): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const get = (o: Node, ...path: string[]): Node => {
  let cur: Node = o;
  for (const p of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, Node>)[p];
  }
  return cur;
};

// ---------------------------------------------------------------- EndNote XML
/** Inline formatting tags break mixed-content order in the parser, so drop them first. */
const stripInline = (xml: string) =>
  xml.replace(/<\/?(?:i|b|u|sup|sub|em|strong|mml:[a-z]+|math)(?:\s[^>]*)?>/gi, "");

export function parseEndNoteXML(xml: string): ParsedRef[] {
  const doc = parser.parse(stripInline(xml));
  const records = arr(get(doc, "xml", "records", "record") as Node[]);
  return records
    .map((rec) => {
      const r = emptyRef();
      r.title = text(get(rec, "titles", "title"));
      r.journal =
        text(get(rec, "periodical", "full-title")) ||
        text(get(rec, "titles", "secondary-title")) ||
        text(get(rec, "periodical", "abbr-1"));
      r.abstract = text(get(rec, "abstract"));
      r.authors = arr(get(rec, "contributors", "authors", "author") as Node[]).map(text);
      const year = text(get(rec, "dates", "year"));
      r.year = Number(year.trim()) || null;
      r.pub_date = text(get(rec, "dates", "pub-dates", "date")) || year;
      r.volume = text(get(rec, "volume"));
      r.issue = text(get(rec, "number"));
      r.pages = text(get(rec, "pages"));
      r.doi = text(get(rec, "electronic-resource-num"));
      const urls = arr(get(rec, "urls", "related-urls", "url") as Node[]).map(text);
      r.url = urls[0] ?? "";
      if (!r.doi) r.doi = urls.find((u) => /10\.\d{4,}\//.test(u)) ?? "";
      const acc = text(get(rec, "accession-num"));
      if (/^\s*\d{5,9}\s*$/.test(acc)) r.pmid = acc;
      r.keywords = arr(get(rec, "keywords", "keyword") as Node[]).map(text);
      r.publication_type = String(get(rec, "ref-type", "@name") ?? "");
      r.language = text(get(rec, "language"));
      r.publisher = text(get(rec, "publisher"));
      return finalize(r);
    })
    .filter(hasContent);
}

// ---------------------------------------------------------------- PubMed XML
const MONTHS: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06",
  jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12",
};

export function parsePubMedXML(xml: string): ParsedRef[] {
  const doc = parser.parse(stripInline(xml));
  const set = get(doc, "PubmedArticleSet");
  const items = arr(get(set, "PubmedArticle") as Node[]);
  const out: ParsedRef[] = [];
  for (const item of items) {
    const cit = get(item, "MedlineCitation");
    const art = get(cit, "Article");
    const r = emptyRef();
    r.pmid = text(get(cit, "PMID"));
    r.title = text(get(art, "ArticleTitle"));
    r.abstract = arr(get(art, "Abstract", "AbstractText") as Node[])
      .map((a) => {
        const label = (a as Record<string, string>)?.["@Label"];
        const t = text(a);
        return label ? `${label}: ${t}` : t;
      })
      .join(" ");
    r.authors = arr(get(art, "AuthorList", "Author") as Node[]).map((a) => {
      const last = text(get(a, "LastName"));
      const ini = text(get(a, "Initials"));
      return last ? `${last} ${ini}`.trim() : text(get(a, "CollectiveName"));
    });
    r.journal = text(get(art, "Journal", "Title")) || text(get(art, "Journal", "ISOAbbreviation"));
    const pd = get(art, "Journal", "JournalIssue", "PubDate");
    const y = text(get(pd, "Year")) || text(get(pd, "MedlineDate")).slice(0, 4);
    const mon = text(get(pd, "Month")).trim();
    const day = text(get(pd, "Day")).trim();
    r.year = Number(y) || null;
    const ad = get(art, "ArticleDate");
    if (ad && text(get(ad, "Year"))) {
      r.pub_date = `${text(get(ad, "Year"))}-${text(get(ad, "Month")).padStart(2, "0")}-${text(get(ad, "Day")).padStart(2, "0")}`;
    } else {
      const mm = MONTHS[mon.slice(0, 3).toLowerCase()] ?? (/^\d+$/.test(mon) ? mon.padStart(2, "0") : "");
      r.pub_date = [y, mm, day && day.padStart(2, "0")].filter(Boolean).join("-");
    }
    r.volume = text(get(art, "Journal", "JournalIssue", "Volume"));
    r.issue = text(get(art, "Journal", "JournalIssue", "Issue"));
    r.pages = text(get(art, "Pagination", "MedlinePgn"));
    const eloc = arr(get(art, "ELocationID") as Node[]).find(
      (e) => (e as Record<string, string>)?.["@EIdType"] === "doi",
    );
    const ids = arr(get(item, "PubmedData", "ArticleIdList", "ArticleId") as Node[]);
    const doiId = ids.find((e) => (e as Record<string, string>)?.["@IdType"] === "doi");
    r.doi = text(eloc) || text(doiId);
    r.keywords = [
      ...arr(get(cit, "KeywordList", "Keyword") as Node[]).map(text),
      ...arr(get(cit, "MeshHeadingList", "MeshHeading") as Node[]).map((m) => text(get(m, "DescriptorName"))),
    ];
    r.publication_type = arr(get(art, "PublicationTypeList", "PublicationType") as Node[]).map(text).join("; ");
    r.language = text(get(art, "Language"));
    if (r.pmid) r.url = `https://pubmed.ncbi.nlm.nih.gov/${r.pmid.trim()}/`;
    out.push(finalize(r));
  }
  return out.filter(hasContent);
}
