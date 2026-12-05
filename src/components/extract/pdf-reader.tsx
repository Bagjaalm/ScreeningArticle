"use client";
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { buildBlocks, covered, type Block, type RawItem } from "@/lib/extract/clean-text";
import { cleanSelection, mergeRects, tintOf, type ExHighlight, type Pin, type Rect } from "@/lib/extract/model";
import { Spinner } from "../ui";

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

export interface ReaderHandle {
  goTo(page: number, y?: number): void;
}

export interface Mark {
  id: string;
  color: string;
  label: string;
  kind: ExHighlight["kind"];
  rects: Rect[];
}

export interface PinMark {
  key: string;
  color: string;
  label: string;
  pin: Pin;
}

export type ReaderMode = "text" | "pin" | "area";

interface Props {
  data: Uint8Array;
  scale: number;
  view: "pdf" | "clean";
  marks: Mark[];
  pins: PinMark[];
  flashId: string | null;
  mode: ReaderMode;
  activeColor: string;
  onSelectText: (sel: { text: string; rects: Rect[]; page: number }) => void;
  onPin: (pin: Pin) => void;
  onArea: (area: { rect: Rect; image: Blob }) => void;
  /** scroll here once the document is ready (changes to `key` scroll again) */
  jump?: { page: number; y: number; key: number } | null;
  /** right-click on a highlight offers to delete it */
  onDeleteMark?: (id: string) => void;
}

/** Text pieces of every page, in page units with a top-left origin. */
async function readText(doc: PDFDocumentProxy) {
  const pages: { items: RawItem[]; width: number; height: number }[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items: RawItem[] = [];
    for (const raw of tc.items) {
      if (!("str" in raw) || !raw.str) continue;
      // map the piece's baseline into viewport (top-left) coordinates
      const [x, yBase] = vp.convertToViewportPoint(raw.transform[4], raw.transform[5]);
      const size = Math.hypot(raw.transform[2], raw.transform[3]) || raw.height || 10;
      items.push({ str: raw.str, x, y: yBase - size * 0.9, w: raw.width, h: size });
    }
    pages.push({ items, width: vp.width, height: vp.height });
  }
  return pages;
}

export const PdfReader = forwardRef<ReaderHandle, Props>(function PdfReader(props, ref) {
  const { data, scale, view, marks, pins, flashId, mode, onSelectText } = props;
  const root = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; mark: Mark } | null>(null);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

  /** The highlight under the pointer, if any. */
  function markAt(e: React.MouseEvent): Mark | null {
    const target = e.target as HTMLElement;
    if (view === "clean") {
      const tok = target.closest<HTMLElement>("[data-r]");
      if (!tok) return null;
      const r = JSON.parse(tok.dataset.r!) as Rect;
      return marks.find((m) => m.kind === "text" && covered(r, m.rects)) ?? null;
    }
    const page = target.closest<HTMLElement>("[data-page]");
    if (!page) return null;
    const b = page.getBoundingClientRect();
    const x = (e.clientX - b.left) / b.width;
    const y = (e.clientY - b.top) / b.height;
    const p = Number(page.dataset.page);
    const pad = 0.003;
    // the most recent highlight wins where two overlap
    return [...marks].reverse().find((m) => m.rects.some((r) => r.p === p && x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad)) ?? null;
  }

  function handleContextMenu(e: React.MouseEvent) {
    if (!props.onDeleteMark) return;
    const m = markAt(e);
    if (!m) return;
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, mark: m });
  }

  const contextMenu = menu && (
    <div
      role="menu"
      className="fixed z-50 min-w-48 rounded-lg border border-stone-200 bg-white p-1 text-sm shadow-lg"
      style={{ left: menu.x, top: menu.y }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-1.5 px-2 py-1 text-[11px] text-stone-500">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: menu.mark.color }} /> {menu.mark.label}
      </div>
      <button
        role="menuitem"
        autoFocus
        className="w-full rounded-md px-2 py-1.5 text-left text-rose-700 hover:bg-rose-50"
        onClick={() => { props.onDeleteMark?.(menu.mark.id); setMenu(null); }}
      >
        Delete highlight
      </button>
    </div>
  );

  useEffect(() => {
    let live = true;
    let task: { destroy: () => Promise<void> } | null = null;
    (async () => {
      try {
        const pdfjs = await loadPdfjs();
        const t = pdfjs.getDocument({ data: data.slice() });
        task = t;
        const loaded = await t.promise;
        const s: { w: number; h: number }[] = [];
        for (let i = 1; i <= loaded.numPages; i++) {
          const vp = (await loaded.getPage(i)).getViewport({ scale: 1 });
          s.push({ w: vp.width, h: vp.height });
        }
        if (!live) return;
        setBlocks(null);
        setSizes(s);
        setDoc(loaded);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
      task?.destroy();
    };
  }, [data]);

  // build the clean text the first time it is asked for
  useEffect(() => {
    if (view !== "clean" || !doc || blocks) return;
    let live = true;
    readText(doc).then((pages) => live && setBlocks(buildBlocks(pages))).catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [view, doc, blocks]);

  const goToRef = useRef<(page: number, y?: number) => void>(() => undefined);
  const jump = props.jump;
  useEffect(() => {
    if (!jump || !doc || (view === "clean" && !blocks)) return;
    const t = setTimeout(() => goToRef.current(jump.page, jump.y), 150);
    return () => clearTimeout(t);
  }, [jump, doc, view, blocks]);

  useImperativeHandle(ref, () => ({ goTo: (page, y) => goToRef.current(page, y) }));
  useEffect(() => {
    goToRef.current = (page, y = 0) => {
      const box = root.current;
      if (!box) return;
      let el: HTMLElement | null = null;
      let offset = 0;
      if (view === "clean") {
        const toks = [...box.querySelectorAll<HTMLElement>(`[data-p="${page}"]`)];
        el = toks.find((t) => Number(t.dataset.y) >= y - 0.01) ?? toks[0] ?? null;
      } else {
        el = box.querySelector<HTMLElement>(`[data-page="${page}"]`);
        offset = el ? el.offsetHeight * y : 0;
      }
      if (!el) return;
      const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop + offset - box.clientHeight * 0.3;
      box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    };
  });

  function finishSelection(rects: Rect[], text: string) {
    const merged = mergeRects(rects);
    if (!merged.length || text.length < 2) return;
    window.getSelection()?.removeAllRanges();
    onSelectText({ text, rects: merged, page: merged[0].p });
  }

  function handleMouseUp() {
    if (mode !== "text") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !root.current) return;
    const range = sel.getRangeAt(0);
    if (!root.current.contains(range.commonAncestorContainer)) return;
    const text = cleanSelection(sel.toString());
    if (view === "clean") {
      // every text piece touched by the selection, with its box on the PDF page
      const toks = [...root.current.querySelectorAll<HTMLElement>("[data-i]")].filter((el) => range.intersectsNode(el));
      const rects = toks.map((el) => {
        const r = JSON.parse(el.dataset.r!) as Rect;
        // trim the first and last piece to the selected characters (letters are about equally wide)
        const tn = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
        const len = tn?.textContent?.length || 1;
        let a = 0;
        let b = 1;
        if (tn && range.startContainer === tn) a = Math.min(1, range.startOffset / len);
        if (tn && range.endContainer === tn) b = Math.min(1, range.endOffset / len);
        return { ...r, x: r.x + r.w * a, w: r.w * Math.max(0.02, b - a) };
      });
      finishSelection(rects, text);
      return;
    }
    const pages = [...root.current.querySelectorAll<HTMLElement>("[data-page]")].map((el) => ({ p: Number(el.dataset.page), box: el.getBoundingClientRect() }));
    const raw: Rect[] = [];
    for (const r of range.getClientRects()) {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const pg = pages.find((x) => cx >= x.box.left && cx <= x.box.right && cy >= x.box.top && cy <= x.box.bottom);
      if (!pg) continue;
      raw.push({ p: pg.p, x: (r.left - pg.box.left) / pg.box.width, y: (r.top - pg.box.top) / pg.box.height, w: r.width / pg.box.width, h: r.height / pg.box.height });
    }
    finishSelection(raw, text);
  }

  if (error) return <div className="p-6 text-rose-700">This PDF could not be opened: {error}</div>;
  if (!doc) return <div className="flex h-full items-center justify-center"><Spinner /></div>;

  if (view === "clean") {
    return (
      <div ref={root} onMouseUp={handleMouseUp} onContextMenu={handleContextMenu} className="scroll-thin h-full overflow-auto bg-white">
        {contextMenu}
        {!blocks ? (
          <div className="flex h-full items-center justify-center gap-2 text-stone-500"><Spinner /> Preparing clean text…</div>
        ) : !blocks.some((b) => b.tokens.length) ? (
          <div className="mx-auto max-w-md p-8 text-center text-stone-600">
            This PDF has no text layer (it is probably a scan), so there is no clean text. Switch back to the PDF and type the information by hand, or use an area box.
          </div>
        ) : (
          <CleanText blocks={blocks} marks={marks} flashId={flashId} scale={scale} />
        )}
      </div>
    );
  }

  return (
    <div ref={root} onMouseUp={handleMouseUp} onContextMenu={handleContextMenu} className="scroll-thin h-full overflow-auto bg-stone-200 px-4 py-4">
      {contextMenu}
      <div className="mx-auto flex w-max flex-col items-center gap-4">
        {sizes.map((s, i) => (
          <PageView
            key={i}
            {...props}
            doc={doc}
            n={i + 1}
            w={s.w * scale}
            h={s.h * scale}
            pins={pins.filter((x) => x.pin.p === i + 1)}
          />
        ))}
      </div>
    </div>
  );
});

function CleanText({ blocks, marks, flashId, scale }: { blocks: Block[]; marks: Mark[]; flashId: string | null; scale: number }) {
  const textMarks = marks.filter((m) => m.kind === "text");
  const labelled = new Set<string>();
  let lastPage = 0;
  return (
    <article className="mx-auto max-w-3xl px-8 py-8 font-serif leading-relaxed text-ink" style={{ fontSize: 15 * scale * 0.8 }}>
      {blocks.map((b, bi) => {
        const pageMark = b.page !== lastPage ? b.page : null;
        lastPage = b.page;
        const Tag = b.kind === "heading" ? "h3" : "p";
        return (
          <div key={bi}>
            {pageMark && (
              <div className="mb-3 mt-6 flex items-center gap-2 font-sans text-[11px] text-stone-400 first:mt-0">
                <span className="h-px flex-1 bg-stone-200" /> Page {pageMark} <span className="h-px flex-1 bg-stone-200" />
              </div>
            )}
            <Tag className={b.kind === "heading" ? "mb-2 mt-4 font-sans text-[1.05em] font-bold" : "mb-3"}>
              {b.tokens.map((t, ti) => {
                if (!t.rect) return t.text;
                const m = textMarks.find((x) => covered(t.rect!, x.rects));
                const showLabel = m && !labelled.has(m.id);
                if (m) labelled.add(m.id);
                return (
                  <span
                    key={ti}
                    data-i={t.i}
                    data-p={t.rect.p}
                    data-y={t.rect.y.toFixed(4)}
                    data-r={JSON.stringify(t.rect)}
                    style={m ? { background: tintOf(m.color), boxShadow: `inset 0 -2px 0 ${m.color}`, outline: flashId === m.id ? `2px solid ${m.color}` : undefined } : undefined}
                  >
                    {showLabel && (
                      <sup className="mr-0.5 select-none rounded px-1 font-sans text-[9px] font-semibold text-white" style={{ background: m.color }}>{m.label}</sup>
                    )}
                    {t.text}
                  </span>
                );
              })}
            </Tag>
          </div>
        );
      })}
    </article>
  );
}

function PageView({ doc, n, w, h, scale, marks, pins, flashId, mode, activeColor, onPin, onArea }: Props & {
  doc: PDFDocumentProxy; n: number; w: number; h: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textBox = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    (async () => {
      const pdfjs = await loadPdfjs();
      const page: PDFPageProxy = await doc.getPage(n);
      if (cancelled || !canvas.current || !textBox.current) return;
      const dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale });
      const c = canvas.current;
      c.width = Math.floor(vp.width * dpr);
      c.height = Math.floor(vp.height * dpr);
      const render = page.render({ canvas: c, viewport: page.getViewport({ scale: scale * dpr }) });
      task = render;
      await render.promise.catch(() => undefined);
      if (cancelled) return;
      const tl = textBox.current;
      tl.replaceChildren();
      tl.style.setProperty("--total-scale-factor", String(scale));
      tl.style.setProperty("--scale-factor", String(scale));
      await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: tl, viewport: vp }).render().catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [visible, doc, n, scale]);

  function pos(e: ReactMouseEvent) {
    const b = box.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)), y: Math.min(1, Math.max(0, (e.clientY - b.top) / b.height)) };
  }

  function finishArea() {
    const d = drag;
    setDrag(null);
    if (!d || !canvas.current) return;
    const rect: Rect = { p: n, x: Math.min(d.x0, d.x1), y: Math.min(d.y0, d.y1), w: Math.abs(d.x1 - d.x0), h: Math.abs(d.y1 - d.y0) };
    if (rect.w < 0.02 || rect.h < 0.01) return;
    const src = canvas.current;
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(rect.w * src.width));
    out.height = Math.max(1, Math.round(rect.h * src.height));
    out.getContext("2d")!.drawImage(src, rect.x * src.width, rect.y * src.height, out.width, out.height, 0, 0, out.width, out.height);
    out.toBlob((blob) => blob && onArea({ rect, image: blob }), "image/png");
  }

  const mine = marks.flatMap((m) => m.rects.filter((r) => r.p === n).map((r, i) => ({ m, r, first: i === 0 })));
  const areaMode = mode === "area";

  return (
    <div
      ref={box}
      data-page={n}
      className={areaMode ? "relative select-none bg-white shadow-sm" : "relative bg-white shadow-sm"}
      style={{ width: w, height: h, cursor: mode === "pin" || areaMode ? "crosshair" : undefined }}
      onClick={(e) => mode === "pin" && onPin({ p: n, ...pos(e) })}
      onMouseDown={(e) => { if (areaMode) { e.preventDefault(); const p = pos(e); setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); } }}
      onMouseMove={(e) => { if (areaMode && drag) { const p = pos(e); setDrag({ ...drag, x1: p.x, y1: p.y }); } }}
      onMouseUp={() => areaMode && finishArea()}
      onMouseLeave={() => areaMode && drag && finishArea()}
    >
      <canvas ref={canvas} className="absolute inset-0" style={{ width: w, height: h }} />
      {/* highlights sit under the text layer so text stays selectable */}
      <div className="pointer-events-none absolute inset-0">
        {mine.map(({ m, r, first }, i) => (
          <div
            key={m.id + i}
            className="absolute rounded-[2px]"
            style={{
              left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`,
              background: m.kind === "area" ? "transparent" : tintOf(m.color),
              mixBlendMode: "multiply",
              boxShadow: m.kind === "area" ? undefined : `inset 0 -2px 0 ${m.color}`,
              outline: m.kind === "area" ? `2px dashed ${m.color}` : flashId === m.id ? `2px solid ${m.color}` : undefined,
              outlineOffset: 1,
            }}
          >
            {first && (
              <span className="absolute -top-3.5 left-0 whitespace-nowrap rounded px-1 text-[9px] font-semibold leading-[13px] text-white" style={{ background: m.color, mixBlendMode: "normal" }}>
                {m.label}
              </span>
            )}
          </div>
        ))}
      </div>
      <div ref={textBox} className="textLayer" style={{ pointerEvents: mode === "text" ? undefined : "none" }} />
      {drag && (
        <div
          className="pointer-events-none absolute border-2 border-dashed"
          style={{ borderColor: activeColor, background: `${activeColor}22`, left: `${Math.min(drag.x0, drag.x1) * 100}%`, top: `${Math.min(drag.y0, drag.y1) * 100}%`, width: `${Math.abs(drag.x1 - drag.x0) * 100}%`, height: `${Math.abs(drag.y1 - drag.y0) * 100}%` }}
        />
      )}
      {pins.map((p) => (
        <div key={p.key} className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-full flex-col items-center" style={{ left: `${p.pin.x * 100}%`, top: `${p.pin.y * 100}%` }}>
          <span className="whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold text-white shadow" style={{ background: p.color }}>{p.label}</span>
          <span className="h-2.5 w-0.5" style={{ background: p.color }} />
          <span className="h-2 w-2 rounded-full ring-2 ring-white" style={{ background: p.color }} />
        </div>
      ))}
      <span className="pointer-events-none absolute bottom-1 right-2 text-[10px] text-stone-400">{n}</span>
    </div>
  );
}
