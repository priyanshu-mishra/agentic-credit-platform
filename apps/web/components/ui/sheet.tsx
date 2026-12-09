"use client";
// Side sheet on the native <dialog>: modal focus trap, Escape to close, focus returns to the opener.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Sheet({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={cn(
        "fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-xl overflow-y-auto rounded-none border-l border-[rgba(237,234,227,0.28)] bg-[#0A0C10] p-0 text-[#EDEAE3] shadow-2xl",
        className,
      )}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[rgba(237,234,227,0.13)] bg-[#0A0C10] px-4 py-3">
        <h2 id={titleId} className="text-[13px] font-semibold tracking-[-0.01em] text-[#EDEAE3]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="h-7 rounded-[2px] border border-[rgba(237,234,227,0.28)] bg-[#050608] px-2.5 font-readout text-[11px] font-medium text-[#EDEAE3] transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#EDEAE3] hover:bg-[#141A24] active:scale-[0.97]"
        >
          Close
        </button>
      </div>
      <div className="p-4 text-sm text-[#EDEAE3]">{children}</div>
    </dialog>
  );
}
