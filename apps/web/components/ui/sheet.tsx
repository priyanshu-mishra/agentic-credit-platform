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
        "fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-xl overflow-y-auto border-l border-[#23272E] bg-[#111317] p-0 text-[#E6E8EB] shadow-2xl",
        className,
      )}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#23272E] bg-[#111317]/95 px-4 py-3 backdrop-blur-md">
        <h2 id={titleId} className="text-sm font-semibold tracking-tight text-[#E6E8EB]">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-[#2D333D] bg-[#16191E] px-2.5 py-1 text-xs font-medium text-[#E6E8EB] transition-colors hover:border-[#3E4652] hover:bg-[#1C2027]"
        >
          Close
        </button>
      </div>
      <div className="p-4 text-sm text-[#E6E8EB]">{children}</div>
    </dialog>
  );
}
