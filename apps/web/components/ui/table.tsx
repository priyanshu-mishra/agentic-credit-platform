// Adapted from shadcn/ui (MIT) Table. The wrapper scrolls horizontally on narrow screens.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      className="overflow-x-auto rounded-md border border-[#222228] bg-[#101013]"
      tabIndex={0}
      role="region"
      aria-label={props["aria-label"] ? `${props["aria-label"]} (scrollable)` : undefined}
    >
      <table className={cn("w-full border-collapse text-left text-[13px] text-[#F4F4F5]", className)} {...props} />
    </div>
  );
}

export const THead = ({ className, ...p }: React.ComponentProps<"thead">) => (
  <thead className={cn("border-b border-[#222228] bg-[#101013] text-xs font-medium text-[#A1A1AA]", className)} {...p} />
);

export const TBody = ({ className, ...p }: React.ComponentProps<"tbody">) => (
  <tbody className={cn("divide-y divide-[#222228]", className)} {...p} />
);

export const TR = ({ className, ...p }: React.ComponentProps<"tr">) => (
  <tr className={cn("transition-[background-color] duration-150 hover:bg-[#16161B]", className)} {...p} />
);

export const TH = ({ className, ...p }: React.ComponentProps<"th">) => (
  <th scope="col" className={cn("whitespace-nowrap px-3 py-2 font-medium text-[#A1A1AA]", className)} {...p} />
);

export const TD = ({ className, ...p }: React.ComponentProps<"td">) => (
  <td className={cn("px-3 py-2.5 align-top text-[#F4F4F5]", className)} {...p} />
);
