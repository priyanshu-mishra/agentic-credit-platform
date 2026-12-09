// Adapted from shadcn/ui (MIT) Button.
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "border-[#2DD4BF] bg-[#2DD4BF] text-[#0A0B0D] font-semibold hover:bg-[#5EEAD4] hover:border-[#5EEAD4] active:bg-[#14B8A6]",
        outline:
          "border-[#2D333D] bg-[#16191E] text-[#E6E8EB] hover:border-[#3E4652] hover:bg-[#1C2027]",
        danger:
          "border-[#F87171]/45 bg-[#F87171]/10 text-[#FCA5A5] hover:border-[#F87171]/70 hover:bg-[#F87171]/20",
        ghost:
          "border-transparent bg-transparent text-[#8B929C] hover:bg-[#16191E] hover:text-[#E6E8EB]",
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
