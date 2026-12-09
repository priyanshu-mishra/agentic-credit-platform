"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevMode } from "@/components/shell/dev-mode-provider";

type TourStep = {
  id: string;
  index: string;
  audience: string;
  title: string;
  summary: string;
  details: string[];
  href: string;
  cta: string;
};

const TOUR_STEPS: TourStep[] = [
  {
    id: "kernel",
    index: "01",
    audience: "Portfolio Managers",
    title: "Deterministic Credit Kernel & Point-in-Time As-Of Safety",
    summary:
      "Every leverage ratio, coverage metric, and free cash flow figure is computed in the deterministic Python kernel—never estimated by an LLM—and strictly bounded by the selected as-of timestamp.",
    details: [
      "Zero look-ahead bias: filings, XBRL facts, and market snapshots are filtered by as-of UTC cutoff.",
      "Click any numeric citation chip to inspect the exact formula, inputs, and SEC source provenance.",
      "Null or missing inputs render explicitly as n/a with advisory warnings rather than silent interpolation.",
    ],
    href: "/issuers",
    cta: "Go to Issuers",
  },
  {
    id: "orchestration",
    index: "02",
    audience: "Portfolio Managers & Data Scientists",
    title: "Parallel Multi-Agent Orchestration & Interactive LangGraph Canvas",
    summary:
      "Launch comparative credit runs across issuers (UPS, VOD, CMCSA) with parallel analyst lanes, live SSE event streaming, verifier cycles, and explicit human approval gates.",
    details: [
      "Watch specialist issuer analysts execute in parallel while the coordinator tracks call and token budgets.",
      "Inspect the interactive LangGraph execution topology and replayable audit timeline in real time.",
      "Approve or reject exact SHA-256 revision hashes with optimistic concurrency protection.",
    ],
    href: "/research",
    cta: "Go to Research",
  },
  {
    id: "harness",
    index: "03",
    audience: "Data Scientists",
    title: "Multi-Agent Swarm Harness & Eval Matrix",
    summary:
      "Benchmark agent swarms across deterministic credit evaluation suites, compare verification pass rates, and inspect latency, budget efficiency, and claim grounding.",
    details: [
      "Compare model configurations and verifier pass/fail matrices side by side.",
      "Detect regressions in numeric grounding, citation coverage, and policy compliance before promotion.",
      "Inspect per-task traces and structured failure diagnostics.",
    ],
    href: "/harness",
    cta: "Go to Harness",
  },
  {
    id: "rag-dev",
    index: "04",
    audience: "Data Scientists",
    title: "Custom Document RAG & Global Developer Mode",
    summary:
      "Index custom credit memos or indentures in the Document RAG workspace, and toggle Global Developer Mode (Cmd+Shift+D / Ctrl+Shift+D) to surface raw payloads, model hints, and retrieval parameters.",
    details: [
      "Tune RAG chunk size and top-k retrieval depth live from Developer Mode controls.",
      "Switch model hints (e.g. gemini-3.5-flash-lite) and inspect raw JSON event frames.",
      "Press Cmd+Shift+D (macOS) or Ctrl+Shift+D (Windows/Linux) from any screen to toggle Dev Mode.",
    ],
    href: "/rag",
    cta: "Go to Document RAG",
  },
];

export function OnboardingGuide() {
  const router = useRouter();
  const { onboardingOpen, setOnboardingOpen, devMode, toggleDevMode } = useDevMode();
  const [stepIndex, setStepIndex] = React.useState(0);

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];

  const handleNavigate = (href: string) => {
    setOnboardingOpen(false);
    router.push(href);
  };

  return (
    <Sheet
      open={onboardingOpen}
      onClose={() => setOnboardingOpen(false)}
      title="Aegis Workbench Guide"
      className="max-w-lg"
    >
      <div className="space-y-5" data-testid="onboarding-guide">
        <div className="flex items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] pb-3">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Guide steps">
            {TOUR_STEPS.map((item, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStepIndex(idx)}
                  className={
                    active
                      ? "h-7 rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-2.5 font-readout text-[11px] font-medium text-[#050608] transition-colors duration-150"
                      : "h-7 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] px-2.5 font-readout text-[11px] text-[#A8A69F] transition-colors duration-150 hover:border-[rgba(237,234,227,0.28)] hover:text-[#EDEAE3]"
                  }
                >
                  {item.index}
                </button>
              );
            })}
          </div>
          <span className="font-readout text-[11px] text-[#8C8A84]">
            STEP {step.index} / 0{TOUR_STEPS.length}
          </span>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="muted">{step.audience}</Badge>
            <span className="font-readout text-[11px] text-[#8C8A84]">ROUTE {step.href}</span>
          </div>

          <h3 className="font-display text-xl text-[#EDEAE3]">{step.title}</h3>
          <p className="text-[13.5px] leading-relaxed text-[#A8A69F]">{step.summary}</p>
        </div>

        <ul className="space-y-2.5 border-t border-[rgba(237,234,227,0.13)] pt-4">
          {step.details.map((detail) => (
            <li key={detail} className="flex items-start gap-2.5 text-[13px] leading-relaxed text-[#EDEAE3]">
              <span
                aria-hidden="true"
                className="mt-2 h-1 w-1 shrink-0 rounded-none bg-[#45E0BC]"
              />
              <span>{detail}</span>
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-2 border-t border-[rgba(237,234,227,0.13)] pt-4">
          <Button variant="primary" onClick={() => handleNavigate(step.href)}>
            {step.cta}
          </Button>
          {step.id === "rag-dev" ? (
            <Button variant="outline" onClick={toggleDevMode}>
              {devMode ? "Disable Dev Mode" : "Enable Dev Mode"}
            </Button>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-[rgba(237,234,227,0.13)] pt-3">
          <Button
            variant="ghost"
            size="sm"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
          >
            Previous
          </Button>
          <div className="flex items-center gap-2">
            {stepIndex < TOUR_STEPS.length - 1 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
              >
                Next step
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={() => setOnboardingOpen(false)}>
                Finish tour
              </Button>
            )}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
