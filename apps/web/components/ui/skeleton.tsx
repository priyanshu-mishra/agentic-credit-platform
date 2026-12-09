import * as React from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("aegis-skeleton-shimmer rounded-md bg-[#1A1E26]", className)}
    />
  );
}
