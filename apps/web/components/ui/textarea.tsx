// Adapted from shadcn/ui (MIT) Textarea.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "w-full rounded border border-[#27272F] bg-[#16161B] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#71717A] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#32323C] focus:border-[#F4F4F5] focus:outline-none",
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
        "rounded border border-[#27272F] bg-[#16161B] px-3 py-1.5 text-sm text-[#F4F4F5] placeholder:text-[#71717A] transition-[border-color,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#32323C] focus:border-[#F4F4F5] focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
