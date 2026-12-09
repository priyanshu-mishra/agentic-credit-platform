// Adapted from shadcn/ui (MIT) Badge — Apex Ink & Warm Bone styling.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex h-[22px] items-center gap-1 rounded-[2px] border px-2 font-readout text-[11px] font-medium leading-none",
  {
    variants: {
      variant: {
        default: "border-[rgba(237,234,227,0.28)] bg-transparent text-[#EDEAE3]",
        accent: "border-[#45E0BC]/35 bg-[#45E0BC]/10 text-[#45E0BC]",
        warning: "border-[#FFB020]/35 bg-[#FFB020]/10 text-[#FFB020]",
        danger: "border-[#FF5A45]/35 bg-[#FF5A45]/10 text-[#FF5A45]",
        muted: "border-[rgba(237,234,227,0.13)] bg-[#0A0C10] text-[#A8A69F]",
        indigo: "border-[#6C9CFF]/35 bg-[#6C9CFF]/10 text-[#6C9CFF]",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type BadgeProps = React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
