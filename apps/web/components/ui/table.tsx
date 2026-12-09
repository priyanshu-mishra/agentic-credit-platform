// Adapted from shadcn/ui (MIT) Table. The wrapper scrolls horizontally on narrow screens.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={props["aria-label"] ? `${props["aria-label"]} (scrollable)` : undefined}>
      <table className={cn("w-full border-collapse text-left text-xs", className)} {...props} />
    </div>
  );
}
export const THead = ({ className, ...p }: React.ComponentProps<"thead">) => <thead className={cn("bg-slate-100 text-slate-700", className)} {...p} />;
export const TBody = (p: React.ComponentProps<"tbody">) => <tbody {...p} />;
export const TR = ({ className, ...p }: React.ComponentProps<"tr">) => <tr className={cn("border-b border-slate-200", className)} {...p} />;
export const TH = ({ className, ...p }: React.ComponentProps<"th">) => <th scope="col" className={cn("whitespace-nowrap px-2 py-1.5 font-semibold", className)} {...p} />;
export const TD = ({ className, ...p }: React.ComponentProps<"td">) => <td className={cn("px-2 py-1.5 align-top", className)} {...p} />;
