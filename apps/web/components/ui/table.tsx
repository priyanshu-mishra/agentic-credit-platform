// Adapted from shadcn/ui (MIT) Table — Apex Ink & Warm Bone styling.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div
      className="overflow-x-auto rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10]"
      tabIndex={0}
      role="region"
      aria-label={props["aria-label"] ? `${props["aria-label"]} (scrollable)` : undefined}
    >
      <table className={cn("w-full border-collapse text-left text-[13px] text-[#EDEAE3]", className)} {...props} />
    </div>
  );
}

export const THead = ({ className, ...p }: React.ComponentProps<"thead">) => (
  <thead
    className={cn(
      "border-b border-[rgba(237,234,227,0.13)] bg-[#050608] font-readout text-[11px] font-medium text-[#A8A69F]",
      className,
    )}
    {...p}
  />
);

export const TBody = ({ className, ...p }: React.ComponentProps<"tbody">) => (
  <tbody className={cn("divide-y divide-[rgba(237,234,227,0.13)]", className)} {...p} />
);

export const TR = ({ className, ...p }: React.ComponentProps<"tr">) => (
  <tr className={cn("transition-[background-color] duration-150 hover:bg-[#141A24]/60", className)} {...p} />
);

export const TH = ({ className, ...p }: React.ComponentProps<"th">) => (
  <th scope="col" className={cn("whitespace-nowrap px-3 py-2 font-medium text-[#A8A69F]", className)} {...p} />
);

export const TD = ({ className, ...p }: React.ComponentProps<"td">) => (
  <td className={cn("px-3 py-2.5 align-top text-[#EDEAE3]", className)} {...p} />
);
