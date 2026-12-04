"use client";
import { Download, RotateCcw } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useReview } from "@/components/review-context";
import { Button, Card, Input, toast } from "@/components/ui";
import { download } from "@/lib/export";
import { indexDecisions, statusOf } from "@/lib/status";

type Key =
  | "databases" | "registers" | "duplicates" | "automation" | "other_removed" | "screened" | "excluded_screening"
  | "sought" | "not_retrieved" | "assessed" | "included" | "other_methods" | "other_sought" | "other_not_retrieved" | "other_assessed";

const LABELS: Record<Key, string> = {
  databases: "Records identified from databases",
  registers: "Records identified from registers",
  duplicates: "Duplicate records removed",
  automation: "Records marked as ineligible by automation tools",
  other_removed: "Records removed for other reasons",
  screened: "Records screened",
  excluded_screening: "Records excluded",
  sought: "Reports sought for retrieval",
  not_retrieved: "Reports not retrieved",
  assessed: "Reports assessed for eligibility",
  included: "Studies included in review",
  other_methods: "Records from other methods (websites, citation searching)",
  other_sought: "Other methods: reports sought for retrieval",
  other_not_retrieved: "Other methods: reports not retrieved",
  other_assessed: "Other methods: reports assessed for eligibility",
};

export default function PrismaPage() {
  const { review, articles, deleted, batches, decisions, finals, me, canEdit, patchReview } = useReview();
  const svgRef = useRef<SVGSVGElement>(null);
  const [showOther, setShowOther] = useState(false);

  const auto = useMemo(() => {
    const ta = indexDecisions(decisions, finals, "title_abstract");
    const ft = indexDecisions(decisions, finals, "full_text");
    let excluded = 0, sought = 0, pendingTA = 0;
    const ftReasons = new Map<string, number>();
    let ftIncluded = 0, notRetrieved = 0, pendingFT = 0;
    for (const a of articles) {
      const s = statusOf(ta, a.id, me.id).status;
      if (s === "exclude") excluded++;
      else if (s === "include") {
        sought++;
        const f = statusOf(ft, a.id, me.id);
        if (f.status === "include") ftIncluded++;
        else if (f.status === "exclude") {
          const reasons = f.final?.reasons.length ? f.final.reasons : [...new Set(f.all.flatMap((d) => d.reasons))];
          const r = reasons[0] ?? "Other reason";
          if (/not (available|retrieved)/i.test(r)) notRetrieved++;
          else ftReasons.set(r, (ftReasons.get(r) ?? 0) + 1);
        } else pendingFT++;
      } else pendingTA++;
    }
    const bySource = new Map<string, number>();
    for (const b of batches) {
      const k = b.source || b.format;
      bySource.set(k, (bySource.get(k) ?? 0) + b.record_count);
    }
    const vals: Record<Key, number> = {
      databases: batches.reduce((n, b) => n + b.record_count, 0),
      registers: 0,
      duplicates: deleted.length,
      automation: 0,
      other_removed: 0,
      screened: articles.length,
      excluded_screening: excluded,
      sought,
      not_retrieved: notRetrieved,
      assessed: sought - notRetrieved,
      included: ftIncluded,
      other_methods: 0, other_sought: 0, other_not_retrieved: 0, other_assessed: 0,
    };
    return { vals, ftReasons, bySource, pendingTA, pendingFT };
  }, [articles, deleted, batches, decisions, finals, me.id]);

  const overrides = (review?.prisma_overrides ?? {}) as Record<string, number | string>;
  const v = (k: Key) => (overrides[k] !== undefined && overrides[k] !== "" ? Number(overrides[k]) : auto.vals[k]);
  const reasonsText = (overrides.reasons as string | undefined) ?? [...auto.ftReasons.entries()].map(([r, n]) => `${r} (n = ${n})`).join("\n");
  const sourcesText = (overrides.sources as string | undefined) ?? [...auto.bySource.entries()].map(([s, n]) => `${s} (n = ${n})`).join("\n");
  const reportsExcluded = v("assessed") - v("included");

  async function setOverride(k: string, val: string | null) {
    const next = { ...overrides };
    if (val === null) delete next[k];
    else next[k] = val;
    try { await patchReview({ prisma_overrides: next }); } catch (e) { toast((e as Error).message, "error"); }
  }

  function exportSvg() {
    const svg = svgRef.current;
    if (!svg) return;
    download("prisma_flow.svg", new XMLSerializer().serializeToString(svg), "image/svg+xml");
  }
  function exportPng() {
    const svg = svgRef.current;
    if (!svg) return;
    const data = new XMLSerializer().serializeToString(svg);
    const img = new Image();
    const w = svg.viewBox.baseVal.width, h = svg.viewBox.baseVal.height;
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = w * 2; c.height = h * 2;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => b && download("prisma_flow.png", b));
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(data);
  }

  const W = showOther ? 1120 : 820;
  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex-1 overflow-auto p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="text-lg font-semibold">PRISMA 2020 flow diagram</h1>
          <label className="ml-4 inline-flex items-center gap-1.5 text-xs"><input type="checkbox" checked={showOther} onChange={(e) => setShowOther(e.target.checked)} /> Include “other methods” column</label>
          <div className="ml-auto flex gap-2">
            <Button size="sm" onClick={exportSvg}><Download size={13} /> SVG</Button>
            <Button size="sm" onClick={exportPng}><Download size={13} /> PNG</Button>
          </div>
        </div>
        {(auto.pendingTA > 0 || auto.pendingFT > 0) && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Still open: {auto.pendingTA} records undecided, maybe or in conflict at title/abstract, and {auto.pendingFT} reports at full text. Numbers update as screening finishes.
          </p>
        )}
        <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white p-3">
          <Diagram svgRef={svgRef} W={W} showOther={showOther} v={v} reasonsText={reasonsText} sourcesText={sourcesText} reportsExcluded={reportsExcluded} />
        </div>
      </div>
      <aside className="scroll-thin w-80 shrink-0 space-y-3 overflow-y-auto border-l border-stone-200 bg-white p-3">
        <Card title="Numbers">
          <div className="space-y-2 p-3">
            <p className="text-xs text-stone-500">Counted from your data. Type a number to override it (for example records removed before import).</p>
            {(Object.keys(LABELS) as Key[]).filter((k) => showOther || !k.startsWith("other_m") && !k.startsWith("other_s") && !k.startsWith("other_n") && !k.startsWith("other_a")).map((k) => (
              <div key={k}>
                <label className="text-xs text-stone-600">{LABELS[k]}</label>
                <div className="flex gap-1">
                  <Input type="number" disabled={!canEdit} className="py-1" placeholder={String(auto.vals[k])} value={overrides[k] !== undefined ? String(overrides[k]) : ""}
                    onChange={(e) => setOverride(k, e.target.value === "" ? null : e.target.value)} />
                  {overrides[k] !== undefined && <Button size="sm" variant="ghost" title="Use counted value" onClick={() => setOverride(k, null)}><RotateCcw size={12} /></Button>}
                </div>
              </div>
            ))}
            <div>
              <label className="text-xs text-stone-600">Databases (one per line)</label>
              <textarea className="w-full rounded-lg border border-stone-300 p-2 text-xs" rows={3} disabled={!canEdit} value={sourcesText} onChange={(e) => setOverride("sources", e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-stone-600">Reports excluded, with reasons (one per line)</label>
              <textarea className="w-full rounded-lg border border-stone-300 p-2 text-xs" rows={4} disabled={!canEdit} value={reasonsText} onChange={(e) => setOverride("reasons", e.target.value)} />
              {(overrides.reasons !== undefined || overrides.sources !== undefined) && (
                <button className="text-xs text-brand-700" onClick={async () => { await setOverride("reasons", null); await setOverride("sources", null); }}>Reset text to counted values</button>
              )}
            </div>
          </div>
        </Card>
      </aside>
    </div>
  );
}

function wrap(text: string, max = 44): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/)) {
      if ((line + " " + w).trim().length > max) { out.push(line); line = w; }
      else line = (line + " " + w).trim();
    }
    out.push(line);
  }
  return out;
}

function Box({ x, y, w, h, lines, bold }: { x: number; y: number; w: number; h: number; lines: string[]; bold?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill="#fff" stroke="#1d2528" strokeWidth={1.2} />
      {lines.map((l, i) => (
        <text key={i} x={x + 10} y={y + 20 + i * 15} fontSize={12} fontFamily="Arial, sans-serif" fontWeight={bold !== undefined && i < bold ? 700 : 400} fill="#1d2528">{l}</text>
      ))}
    </g>
  );
}

function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#1d2528" strokeWidth={1.2} markerEnd="url(#arrow)" />;
}

function Diagram({ svgRef, W, showOther, v, reasonsText, sourcesText, reportsExcluded }: {
  svgRef: React.RefObject<SVGSVGElement | null>; W: number; showOther: boolean; v: (k: Key) => number; reasonsText: string; sourcesText: string; reportsExcluded: number;
}) {
  const L = 60, BW = 340, R = 440, RW = 340, O = 820, OW = 280;
  const idLines = [`Records identified from*:`, `Databases (n = ${v("databases")})`, ...wrap(sourcesText, 40).map((s) => `  ${s}`), `Registers (n = ${v("registers")})`];
  const rmLines = [`Records removed before screening:`, `Duplicate records removed (n = ${v("duplicates")})`, `Records marked as ineligible by`, `automation tools (n = ${v("automation")})`, `Records removed for other reasons (n = ${v("other_removed")})`];
  const idH = Math.max(idLines.length, rmLines.length) * 15 + 20;
  const y1 = 50, y2 = y1 + idH + 40, y3 = y2 + 60, y4 = y3 + 80, y5 = y4 + 60;
  const exLines = [`Reports excluded (n = ${reportsExcluded}):`, ...wrap(reasonsText, 44)];
  const exH = Math.max(exLines.length * 15 + 20, 50);
  const y6 = y5 + Math.max(exH, 50) + 40;
  const H = y6 + 70;
  const phase = (y: number, h: number, label: string) => (
    <g>
      <rect x={8} y={y} width={36} height={h} rx={6} fill="#d7f2ea" />
      <text x={26} y={y + h / 2} fontSize={13} fontWeight={700} fontFamily="Arial" fill="#0c5e50" textAnchor="middle" transform={`rotate(-90 26 ${y + h / 2})`}>{label}</text>
    </g>
  );
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} width={W} height={H}>
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#1d2528" /></marker>
      </defs>
      <rect x={0} y={0} width={W} height={H} fill="#fff" />
      <rect x={L} y={8} width={showOther ? O - L + OW : R - L + RW} height={30} fill="#fde68a" />
      <text x={L + 10} y={28} fontSize={13} fontWeight={700} fontFamily="Arial">Identification of studies via databases and registers</text>
      {showOther && <text x={O + 10} y={28} fontSize={12} fontWeight={700} fontFamily="Arial">Identification via other methods</text>}
      {phase(y1, idH, "Identification")}
      {phase(y2, y4 + 50 - y2 + Math.max(exH, 50) - 10, "Screening")}
      {phase(y6, 50, "Included")}

      <Box x={L} y={y1} w={BW} h={idH} lines={idLines} />
      <Box x={R} y={y1} w={RW} h={idH} lines={rmLines} />
      <Arrow x1={L + BW} y1={y1 + idH / 2} x2={R} y2={y1 + idH / 2} />
      <Arrow x1={L + BW / 2} y1={y1 + idH} x2={L + BW / 2} y2={y2} />

      <Box x={L} y={y2} w={BW} h={36} lines={[`Records screened (n = ${v("screened")})`]} />
      <Box x={R} y={y2} w={RW} h={36} lines={[`Records excluded (n = ${v("excluded_screening")})`]} />
      <Arrow x1={L + BW} y1={y2 + 18} x2={R} y2={y2 + 18} />
      <Arrow x1={L + BW / 2} y1={y2 + 36} x2={L + BW / 2} y2={y3} />

      <Box x={L} y={y3} w={BW} h={36} lines={[`Reports sought for retrieval (n = ${v("sought")})`]} />
      <Box x={R} y={y3} w={RW} h={36} lines={[`Reports not retrieved (n = ${v("not_retrieved")})`]} />
      <Arrow x1={L + BW} y1={y3 + 18} x2={R} y2={y3 + 18} />
      <Arrow x1={L + BW / 2} y1={y3 + 36} x2={L + BW / 2} y2={y4} />

      <Box x={L} y={y4} w={BW} h={36} lines={[`Reports assessed for eligibility (n = ${v("assessed")})`]} />
      <Box x={R} y={y4} w={RW} h={exH} lines={exLines} bold={0} />
      <Arrow x1={L + BW} y1={y4 + 18} x2={R} y2={y4 + 18} />
      <Arrow x1={L + BW / 2} y1={y4 + 36} x2={L + BW / 2} y2={y6} />

      <Box x={L} y={y6} w={BW} h={50} lines={[`Studies included in review (n = ${v("included")})`, `Reports of included studies (n = ${v("included")})`]} />

      {showOther && (
        <g>
          <Box x={O} y={y1} w={OW} h={idH} lines={[`Records identified from:`, ...wrap(`Websites, organisations, citation searching (n = ${v("other_methods")})`, 36)]} />
          <Arrow x1={O + OW / 2} y1={y1 + idH} x2={O + OW / 2} y2={y3} />
          <Box x={O} y={y3} w={OW} h={36} lines={[`Reports sought for retrieval (n = ${v("other_sought")})`]} />
          <Arrow x1={O + OW / 2} y1={y3 + 36} x2={O + OW / 2} y2={y4} />
          <Box x={O} y={y4} w={OW} h={36} lines={[`Reports assessed (n = ${v("other_assessed")})`]} />
          <text x={O + 10} y={y3 + 56} fontSize={11} fontFamily="Arial">Not retrieved (n = {v("other_not_retrieved")})</text>
          <Arrow x1={O + OW / 2} y1={y4 + 36} x2={L + BW} y2={y6 + 25} />
        </g>
      )}
      <text x={L} y={H - 6} fontSize={10} fontFamily="Arial" fill="#57534e">*Consider reporting the number of records identified from each database or register searched. Template: Page MJ, et al. BMJ 2021;372:n71.</text>
    </svg>
  );
}
