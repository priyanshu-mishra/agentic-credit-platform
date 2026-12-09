// Adapted from shadcn/ui (MIT) Badge.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide",
  {
    variants: {
      variant: {
        default: "border-slate-300 bg-slate-100 text-slate-800",
        accent: "border-teal-700 bg-teal-50 text-teal-900",
        warning: "border-amber-600 bg-amber-50 text-amber-900",
        danger: "border-red-700 bg-red-50 text-red-900",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export type BadgeProps = React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
