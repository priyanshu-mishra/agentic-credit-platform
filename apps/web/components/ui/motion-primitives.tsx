"use client";
import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

export const EMIL_EASE = [0.23, 1, 0.32, 1] as const;

export function FadeIn({
  children,
  className,
  delay = 0,
}: {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, delay, ease: EMIL_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

const DOT_COLORS = {
  emerald: "bg-[#34D399]",
  teal: "bg-[#34D399]",
  amber: "bg-[#FBBF24]",
  red: "bg-[#F87171]",
  muted: "bg-[#71717A]",
} as const;

export function StatusPulse({
  color = "emerald",
  active = true,
  className,
}: {
  color?: "emerald" | "teal" | "amber" | "red" | "muted";
  active?: boolean;
  className?: string;
}) {
  const dot = DOT_COLORS[color];
  return (
    <span aria-hidden="true" className={cn("relative inline-flex h-2 w-2 shrink-0 items-center justify-center", className)}>
      {active ? (
        <span className={cn("aegis-pulse-ring absolute inline-flex h-full w-full rounded-full opacity-75", dot)} />
      ) : null}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", dot)} />
    </span>
  );
}
