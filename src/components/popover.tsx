"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { clsx } from "./ui";

export function Popover({ trigger, children, align = "left", up }: { trigger: (open: boolean, toggle: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: "left" | "right"; up?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      {trigger(open, () => setOpen((o) => !o))}
      {open && (
        <div className={clsx("absolute z-40 min-w-56 rounded-xl border border-stone-200 bg-white p-2 shadow-lg", align === "right" ? "right-0" : "left-0", up ? "bottom-full mb-1" : "top-full mt-1")}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
