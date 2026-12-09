import * as React from "react";
import { cn } from "@/lib/utils";

export function SpotlightGrid({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border border-[#23272E] bg-[#0D0F13]",
        className,
      )}
    >
      <div aria-hidden="true" className="aegis-grid-bg pointer-events-none absolute inset-0 opacity-70" />
      <div aria-hidden="true" className="aegis-spotlight pointer-events-none absolute inset-0" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
