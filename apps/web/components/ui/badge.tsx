// Adapted from shadcn/ui (MIT) Badge.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wider",
  {
    variants: {
      variant: {
        default: "border-[#2D333D] bg-[#16191E] text-[#E6E8EB]",
        accent: "border-[#2DD4BF]/35 bg-[#2DD4BF]/10 text-[#2DD4BF]",
        warning: "border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FBBF24]",
        danger: "border-[#F87171]/40 bg-[#F87171]/10 text-[#FCA5A5]",
        muted: "border-[#23272E] bg-[#111317] text-[#8B929C]",
        indigo: "border-indigo-400/35 bg-indigo-500/10 text-indigo-300",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type BadgeProps = React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
