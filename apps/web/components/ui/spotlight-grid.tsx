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
        "relative overflow-hidden rounded-md border border-[#222228] bg-[#09090B]",
        className,
      )}
    >
      <div aria-hidden="true" className="aegis-grid-bg pointer-events-none absolute inset-0 opacity-60" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}
