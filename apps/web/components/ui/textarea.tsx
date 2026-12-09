// Adapted from shadcn/ui (MIT) Textarea.
import * as React from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn("w-full rounded border border-slate-400 bg-white px-2 py-1.5 text-sm", className)} {...props} />;
}

export function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn("rounded border border-slate-400 bg-white px-2 py-1.5 text-sm", className)} {...props} />;
}
