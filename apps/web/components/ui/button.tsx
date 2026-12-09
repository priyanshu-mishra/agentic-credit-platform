// Adapted from shadcn/ui (MIT) Button.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded border px-3 py-1.5 text-[13px] font-medium transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100",
  {
    variants: {
      variant: {
        primary:
          "border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] hover:border-[#E4E4E7] hover:bg-[#E4E4E7]",
        outline:
          "border-[#27272F] bg-[#16161B] text-[#F4F4F5] hover:border-[#32323C] hover:bg-[#1C1C22]",
        danger:
          "border-[#F87171]/35 bg-[#F87171]/10 text-[#F87171] hover:border-[#F87171]/55 hover:bg-[#F87171]/15",
        ghost:
          "border-transparent bg-transparent text-[#A1A1AA] hover:bg-[#16161B] hover:text-[#F4F4F5]",
      },
      size: {
        default: "",
        sm: "px-2.5 py-1 text-xs",
      },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
