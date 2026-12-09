// Adapted from shadcn/ui (MIT) Textarea.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "w-full rounded-md border border-[#2D333D] bg-[#16191E] px-3 py-2 text-sm text-[#E6E8EB] placeholder:text-[#8B929C]/75 transition-colors hover:border-[#3E4652] focus:border-[#2DD4BF]",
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
        "rounded-md border border-[#2D333D] bg-[#16191E] px-3 py-1.5 text-sm text-[#E6E8EB] placeholder:text-[#8B929C]/75 transition-colors hover:border-[#3E4652] focus:border-[#2DD4BF]",
        className,
      )}
      {...props}
    />
  );
}
