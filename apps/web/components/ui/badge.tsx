// Adapted from shadcn/ui (MIT) Badge.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium leading-tight",
  {
    variants: {
      variant: {
        default: "border-[#27272F] bg-[#16161B] text-[#F4F4F5]",
        accent: "border-[#34D399]/25 bg-[#34D399]/10 text-[#34D399]",
        warning: "border-[#FBBF24]/25 bg-[#FBBF24]/10 text-[#FBBF24]",
        danger: "border-[#F87171]/25 bg-[#F87171]/10 text-[#F87171]",
        muted: "border-[#222228] bg-[#101013] text-[#A1A1AA]",
        indigo: "border-[#32323C] bg-[#16161B] text-[#A1A1AA]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type BadgeProps = React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
