// Adapted from shadcn/ui (MIT) Button — Apex Ink & Warm Bone styling.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-[2px] border font-semibold leading-none tracking-[-0.01em] transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100",
  {
    variants: {
      variant: {
        primary:
          "border-[#EDEAE3] bg-[#EDEAE3] text-[#050608] hover:border-[#F7F5F0] hover:bg-[#F7F5F0]",
        outline:
          "border-[rgba(237,234,227,0.28)] bg-[#0A0C10] text-[#EDEAE3] hover:border-[#EDEAE3] hover:bg-[#141A24]",
        danger:
          "border-[#FF5A45]/40 bg-[#FF5A45]/10 text-[#FF5A45] hover:border-[#FF5A45]/65 hover:bg-[#FF5A45]/15",
        ghost:
          "border-transparent bg-transparent text-[#A8A69F] hover:bg-[#0A0C10] hover:text-[#EDEAE3]",
      },
      size: {
        default: "h-[34px] px-4 text-[13.5px]",
        sm: "h-7 px-2.5 text-xs",
        lg: "h-[46px] px-6 text-[13.5px]",
      },
    },
    defaultVariants: { variant: "outline", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
