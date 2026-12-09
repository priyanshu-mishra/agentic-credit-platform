// Adapted from shadcn/ui (MIT) Button.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1 rounded border px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      variant: {
        primary: "border-teal-800 bg-teal-700 text-white hover:bg-teal-800",
        outline: "border-slate-400 bg-white text-slate-900 hover:bg-slate-100",
        danger: "border-red-800 bg-white text-red-800 hover:bg-red-50",
        ghost: "border-transparent bg-transparent text-slate-800 hover:bg-slate-100",
      },
      size: { default: "", sm: "px-2 py-1 text-xs" },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
