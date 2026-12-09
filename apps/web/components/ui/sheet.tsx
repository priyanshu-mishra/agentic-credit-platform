"use client";
// Side sheet on the native <dialog>: modal focus trap, Escape to close, focus returns to the opener.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Sheet({ open, onClose, title, children, className }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; className?: string }) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const titleId = React.useId();
  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={cn("fixed inset-y-0 right-0 m-0 h-dvh max-h-none w-full max-w-xl overflow-y-auto border-l border-slate-400 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-900/40", className)}
    >
      <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
        <h2 id={titleId} className="text-sm font-semibold">{title}</h2>
        <button type="button" onClick={onClose} className="rounded border border-slate-400 px-2 py-1 text-xs hover:bg-slate-100">Close</button>
      </div>
      <div className="p-4 text-sm">{children}</div>
    </dialog>
  );
}
