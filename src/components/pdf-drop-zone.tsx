"use client";
import { FileUp } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { clsx, toast } from "./ui";

export function isPdf(f: File) {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}

function carriesFiles(dt: DataTransfer | null) {
  return Array.from(dt?.types ?? []).includes("Files");
}

/**
 * True while files from the computer are being dragged anywhere over the page.
 * Also stops the browser from opening a file dropped outside a drop zone.
 */
function useFileDragActive(onEnd: () => void) {
  const [active, setActive] = useState(false);
  const endRef = useRef(onEnd);
  useEffect(() => { endRef.current = onEnd; });
  useEffect(() => {
    // Capture phase, so drop zones that stop propagation don't hide events from us.
    let depth = 0;
    const enter = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return;
      depth += 1;
      setActive(true);
    };
    const leave = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) { setActive(false); endRef.current(); }
    };
    const end = () => {
      depth = 0;
      setActive(false);
      endRef.current();
    };
    // Bubble phase: only reached outside drop zones, where a dropped file would
    // otherwise make the browser open it and leave the app.
    const over = (e: globalThis.DragEvent) => {
      if (!carriesFiles(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
    };
    const stray = (e: globalThis.DragEvent) => { if (carriesFiles(e.dataTransfer)) e.preventDefault(); };
    window.addEventListener("dragenter", enter, true);
    window.addEventListener("dragleave", leave, true);
    window.addEventListener("drop", end, true);
    window.addEventListener("dragend", end, true);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", stray);
    return () => {
      window.removeEventListener("dragenter", enter, true);
      window.removeEventListener("dragleave", leave, true);
      window.removeEventListener("drop", end, true);
      window.removeEventListener("dragend", end, true);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", stray);
    };
  }, []);
  return [active] as const;
}

/**
 * Wraps an area so PDFs dragged from the computer can be dropped onto it.
 * Shows an overlay while files hover over it. Only reacts to files, so text
 * selection and in-app drags are left alone. A zone nested inside another
 * takes the drop for itself.
 *
 * `shield` covers the children while a file drag is going on, for areas
 * holding an iframe (which would otherwise swallow the drop).
 */
export function PdfDropZone({
  onFiles,
  children,
  label = "Drop PDF here",
  multiple = false,
  disabled = false,
  shield = false,
  className,
}: {
  onFiles: (files: File[]) => void;
  children: ReactNode;
  label?: string;
  multiple?: boolean;
  disabled?: boolean;
  shield?: boolean;
  className?: string;
}) {
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const [dragging] = useFileDragActive(() => {
    depth.current = 0;
    setOver(false);
  });

  if (disabled) return <div className={clsx("relative", className)}>{children}</div>;

  function enter(e: DragEvent) {
    if (!carriesFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    depth.current += 1;
    setOver(true);
  }
  function leave(e: DragEvent) {
    if (!carriesFiles(e.dataTransfer)) return;
    e.stopPropagation();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  }
  function dragOver(e: DragEvent) {
    if (!carriesFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  }
  function drop(e: DragEvent) {
    if (!carriesFiles(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    depth.current = 0;
    setOver(false);
    const all = Array.from(e.dataTransfer.files);
    const pdfs = all.filter(isPdf);
    if (!pdfs.length) {
      toast("Only PDF files can be dropped here.", "error");
      return;
    }
    if (pdfs.length < all.length) toast(`Skipped ${all.length - pdfs.length} file(s) that are not PDFs.`, "error");
    onFiles(multiple ? pdfs : pdfs.slice(0, 1));
  }

  return (
    <div className={clsx("relative", className)} onDragEnter={enter} onDragLeave={leave} onDragOver={dragOver} onDrop={drop}>
      {children}
      {(over || (shield && dragging)) && (
        <div
          className={clsx(
            "absolute inset-0 z-40 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed transition-colors",
            over ? "border-brand-500 bg-brand-50/90 text-brand-700" : "border-stone-300 bg-white/40 text-transparent",
            !shield && "pointer-events-none",
          )}
        >
          <FileUp size={28} />
          <p className="font-medium">{label}</p>
        </div>
      )}
    </div>
  );
}
