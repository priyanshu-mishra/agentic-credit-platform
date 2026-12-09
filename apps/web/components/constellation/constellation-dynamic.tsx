"use client";

import dynamic from "next/dynamic";
import type { AgentConstellationProps } from "@/components/constellation/agent-constellation";

export const ConstellationDynamic = dynamic<AgentConstellationProps>(
  () => import("@/components/constellation/agent-constellation").then((m) => m.AgentConstellation),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-[300px] w-full animate-pulse rounded-lg border border-[#23272E] bg-[#111317]"
        aria-hidden="true"
      />
    ),
  },
);
