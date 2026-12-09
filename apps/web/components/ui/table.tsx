// Adapted from shadcn/ui (MIT) Table. The wrapper scrolls horizontally on narrow screens.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      className="overflow-x-auto rounded-md border border-[#23272E] bg-[#111317]"
      tabIndex={0}
      role="region"
      aria-label={props["aria-label"] ? `${props["aria-label"]} (scrollable)` : undefined}
    >
      <table className={cn("w-full border-collapse text-left text-xs text-[#E6E8EB]", className)} {...props} />
    </div>
  );
}

export const THead = ({ className, ...p }: React.ComponentProps<"thead">) => (
  <thead className={cn("border-b border-[#23272E] bg-[#16191E] text-[11px] uppercase tracking-wider text-[#8B929C]", className)} {...p} />
);

export const TBody = ({ className, ...p }: React.ComponentProps<"tbody">) => (
  <tbody className={cn("divide-y divide-[#23272E]", className)} {...p} />
);

export const TR = ({ className, ...p }: React.ComponentProps<"tr">) => (
  <tr className={cn("border-b border-[#23272E] transition-colors duration-100 hover:bg-[#16191E]/75", className)} {...p} />
);

export const TH = ({ className, ...p }: React.ComponentProps<"th">) => (
  <th scope="col" className={cn("whitespace-nowrap px-3 py-2 font-medium", className)} {...p} />
);

export const TD = ({ className, ...p }: React.ComponentProps<"td">) => (
  <td className={cn("px-3 py-2 align-top text-[#E6E8EB]", className)} {...p} />
);
