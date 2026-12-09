// Adapted from shadcn/ui (MIT) Card — Apex Ink & Warm Bone styling.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] text-[#EDEAE3]",
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("border-b border-[rgba(237,234,227,0.13)] px-4 py-3", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.ComponentProps<"h2">) {
  return <h2 className={cn("text-[13px] font-semibold tracking-[-0.01em] text-[#EDEAE3]", className)} {...props} />;
}

export function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("px-4 py-3.5 text-sm text-[#EDEAE3]", className)} {...props} />;
}
