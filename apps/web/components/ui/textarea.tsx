// Adapted from shadcn/ui (MIT) Textarea — Apex Ink & Warm Bone styling.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "w-full rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#050608] px-3 py-2 text-sm text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[rgba(237,234,227,0.38)] focus:border-[#EDEAE3] focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      className={cn(
        "h-[34px] rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#050608] px-3 font-readout text-[12px] text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[rgba(237,234,227,0.38)] focus:border-[#EDEAE3] focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
