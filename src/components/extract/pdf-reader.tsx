"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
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

interface Props {
  data: Uint8Array;
  scale: number;
  marks: Mark[];
  pins: PinMark[];
  flashId: string | null;
  mode: "text" | "pin";
  onSelectText: (sel: { text: string; rects: Rect[]; page: number }) => void;
  onPin: (pin: Pin) => void;
  onPages?: (n: number) => void;
}

export const PdfReader = forwardRef<ReaderHandle, Props>(function PdfReader(
  { data, scale, marks, pins, flashId, mode, onSelectText, onPin, onPages },
  ref,
) {
  const root = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    let task: { destroy: () => Promise<void> } | null = null;
    setDoc(null);
    setSizes([]);
    setError(null);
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
        setSizes(s);
        setDoc(loaded);
        onPages?.(loaded.numPages);
      } catch (e) {
        if (live) setError((e as Error).message);
      }
    })();
    return () => {
      live = false;
      task?.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useImperativeHandle(ref, () => ({
    goTo(page, y = 0) {
      const el = root.current?.querySelector<HTMLElement>(`[data-page="${page}"]`);
      const box = root.current;
      if (!el || !box) return;
      const top = el.offsetTop + el.offsetHeight * y - box.clientHeight * 0.3;
      box.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    },
  }));

  function handleMouseUp() {
    if (mode !== "text") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !root.current) return;
    const range = sel.getRangeAt(0);
    if (!root.current.contains(range.commonAncestorContainer)) return;
    const text = cleanSelection(sel.toString());
    if (text.length < 2) return;
    const pages = [...root.current.querySelectorAll<HTMLElement>("[data-page]")].map((el) => ({ el, p: Number(el.dataset.page), box: el.getBoundingClientRect() }));
    const raw: Rect[] = [];
    for (const r of range.getClientRects()) {
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const pg = pages.find((x) => cx >= x.box.left && cx <= x.box.right && cy >= x.box.top && cy <= x.box.bottom);
      if (!pg) continue;
      raw.push({ p: pg.p, x: (r.left - pg.box.left) / pg.box.width, y: (r.top - pg.box.top) / pg.box.height, w: r.width / pg.box.width, h: r.height / pg.box.height });
    }
    const rects = mergeRects(raw);
    if (!rects.length) return;
    sel.removeAllRanges();
    onSelectText({ text, rects, page: rects[0].p });
  }

  if (error) return <div className="p-6 text-rose-700">This PDF could not be opened: {error}</div>;
  if (!doc) return <div className="flex h-full items-center justify-center"><Spinner /></div>;

  return (
    <div ref={root} onMouseUp={handleMouseUp} className="scroll-thin h-full overflow-auto bg-stone-200 px-4 py-4">
      <div className="mx-auto flex w-max flex-col items-center gap-4">
        {sizes.map((s, i) => (
          <PageView
            key={i}
            doc={doc}
            n={i + 1}
            w={s.w * scale}
            h={s.h * scale}
            scale={scale}
            marks={marks}
            pins={pins.filter((x) => x.pin.p === i + 1)}
            flashId={flashId}
            pinMode={mode === "pin"}
            onPin={onPin}
          />
        ))}
      </div>
    </div>
  );
});

function PageView({ doc, n, w, h, scale, marks, pins, flashId, pinMode, onPin }: {
  doc: PDFDocumentProxy; n: number; w: number; h: number; scale: number; marks: Mark[]; pins: PinMark[];
  flashId: string | null; pinMode: boolean; onPin: (pin: Pin) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textBox = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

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

  const mine = marks.flatMap((m) => m.rects.filter((r) => r.p === n).map((r, i) => ({ m, r, first: i === 0 })));

  return (
    <div
      ref={box}
      data-page={n}
      className="relative bg-white shadow-sm"
      style={{ width: w, height: h, cursor: pinMode ? "crosshair" : undefined }}
      onClick={(e) => {
        if (!pinMode || !box.current) return;
        const b = box.current.getBoundingClientRect();
        onPin({ p: n, x: (e.clientX - b.left) / b.width, y: (e.clientY - b.top) / b.height });
      }}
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
              boxShadow: `inset 0 -2px 0 ${m.color}`,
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
      <div ref={textBox} className="textLayer" style={{ pointerEvents: pinMode ? "none" : undefined }} />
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
