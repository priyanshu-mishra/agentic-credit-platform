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
        "fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-xl overflow-y-auto border-l border-[#222228] bg-[#101013] p-0 text-[#F4F4F5] shadow-2xl",
        className,
      )}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#222228] bg-[#101013] px-4 py-3">
        <h2 id={titleId} className="text-[13px] font-medium text-[#F4F4F5]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded border border-[#27272F] bg-[#16161B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#32323C] hover:bg-[#1C1C22] active:scale-[0.97]"
        >
          Close
        </button>
      </div>
      <div className="p-4 text-sm text-[#F4F4F5]">{children}</div>
    </dialog>
  );
}
