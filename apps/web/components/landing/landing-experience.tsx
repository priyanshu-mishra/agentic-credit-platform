"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import {
  ChapterBlueprint,
  type BlueprintChapter,
} from "@/components/landing/chapter-blueprints";
import { fmtTime } from "@/lib/format";
import type { RunRecord, RunStatus } from "@/lib/types";

const NetworkStage = dynamic(
  () => import("@/components/landing/network-stage").then((m) => m.NetworkStage),
  { ssr: false },
);

const EASE_CHOREO: readonly [number, number, number, number] = [0.23, 1, 0.32, 1];

type ChapterSpec = {
  index: BlueprintChapter;
  num: string;
  shortLabel: string;
  eyebrow: string;
  headline: string;
  summary: string;
  blueprintCaption: string;
  blueprintTag: string;
};

const CHAPTERS: readonly ChapterSpec[] = [
  {
    index: 0,
    num: "01",
    shortLabel: "Filing Kernel",
    eyebrow: "01 / 05 · What Aegis Does",
    headline: "Credit research where every number is proven.",
    summary:
      "Aegis is an institutional credit research platform for portfolio managers and quant teams. Instead of letting language models do financial math, Aegis computes every leverage, coverage, and liquidity metric in a Python Decimal engine backed by SEC 10-K, 10-Q, 20-F, and ESEF filings. Strict point-in-time cutoffs block future data from leaking into historical analysis.",
    blueprintCaption: "Illustrative example: temporal cutoff gate and Python Decimal kernel",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 1,
    num: "02",
    shortLabel: "Parallel Agents",
    eyebrow: "02 / 05 · Multi-Agent Orchestration",
    headline: "Parallel issuer analysts, one shared cutoff.",
    summary:
      "When you compare peers such as UPS, Vodafone, and Comcast, a LangGraph planner fans out an isolated analyst per issuer in parallel. Each analyst calls only allowlisted data tools under strict policy checks, then hands structured outputs to a synthesis agent. Every execution node is inspectable in the live topology canvas.",
    blueprintCaption: "Illustrative example: LangGraph parallel fan-out and policy gates",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 2,
    num: "03",
    shortLabel: "Deterministic Verifier",
    eyebrow: "03 / 05 · Verification & Repair",
    headline: "Language models draft. Python verifies.",
    summary:
      "Before any memo reaches a portfolio manager, a 9-check deterministic verifier recomputes every cited metric in Python Decimal, checks accounting basis disclosures across US-GAAP and IFRS, and verifies source filing citations. Hard failures route automatically into a bounded repair loop until the memo passes or fails closed.",
    blueprintCaption: "Illustrative example: 9-check deterministic verifier and repair loop",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 3,
    num: "04",
    shortLabel: "Workspaces",
    eyebrow: "04 / 05 · PM & Developer Workspaces",
    headline: "Built for credit desks and quant engineers.",
    summary:
      "Beyond structured filings, upload credit agreements or memos into the Document RAG Studio for citation-linked covenant extraction, run parallel rate and spread shocks in the Portfolio Risk workbench with currency-separated USD and EUR totals, and press Cmd+Shift+D anywhere to open Developer Mode for raw payloads and live traces.",
    blueprintCaption: "Illustrative example: Document RAG pipeline and concurrent harness",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 4,
    num: "05",
    shortLabel: "Approval Gate",
    eyebrow: "05 / 05 · Fail-Closed Governance",
    headline: "Nothing publishes without human sign-off.",
    summary:
      "Every verified memo enters the approval queue locked to its exact SHA-256 revision hash. Portfolio managers inspect each metric, formula input, and source filing span before signing off. If the underlying draft changes mid-review, publication fails closed with a 409 Conflict instead of silently publishing stale numbers.",
    blueprintCaption: "Illustrative example: exact-revision SHA-256 human approval gate",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
] as const;

const DISPLAY_STYLE: CSSProperties = {
  fontSize: "clamp(28px, 3.6vw, 52px)",
  lineHeight: 1.02,
  letterSpacing: "-0.025em",
  fontVariationSettings: '"wdth" 118',
};

function statusDotClass(status: RunStatus): string {
  switch (status) {
    case "published":
      return "bg-[#45E0BC]";
    case "waiting_approval":
      return "bg-[#FFB020]";
    case "failed":
    case "rejected":
      return "bg-[#F87171]";
    case "running":
    case "queued":
      return "bg-[#6C9CFF]";
    default:
      return "bg-[#8B929C]";
  }
}

function statusLabel(status: RunStatus): string {
  switch (status) {
    case "waiting_approval":
      return "WAITING APPROVAL";
    case "cancel_requested":
      return "CANCELLING";
    default:
      return status.toUpperCase();
  }
}

const SLIDE_VARIANTS = {
  enter: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? 28 : -28,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? -24 : 24,
  }),
};

export function LandingExperience({
  runs,
  apiOnline,
}: {
  runs: RunRecord[];
  apiOnline: boolean;
}) {
  const progressRef = useRef(0);
  const wheelLockRef = useRef(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);

  const goTo = useCallback((nextIndex: number) => {
    setActiveIndex((prev) => {
      const clamped = Math.max(0, Math.min(CHAPTERS.length - 1, nextIndex));
      if (clamped === prev) return prev;
      setDirection(clamped > prev ? 1 : -1);
      progressRef.current = clamped / (CHAPTERS.length - 1);
      return clamped;
    });
  }, []);

  const stepBy = useCallback(
    (delta: number) => {
      goTo(activeIndex + delta);
    },
    [activeIndex, goTo],
  );

  // Sync progressRef on mount and keyboard arrow navigation
  useEffect(() => {
    progressRef.current = activeIndex / (CHAPTERS.length - 1);
  }, [activeIndex]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goTo(activeIndex + 1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goTo(activeIndex - 1);
      }
    };

    const onWheel = (e: WheelEvent) => {
      // Only trigger chapter step on desktop viewports when vertical scroll isn't needed
      if (window.innerWidth < 1024) return;
      if (Math.abs(e.deltaY) < 28) return;
      const now = Date.now();
      if (now - wheelLockRef.current < 520) return;
      wheelLockRef.current = now;
      if (e.deltaY > 0 && activeIndex < CHAPTERS.length - 1) {
        goTo(activeIndex + 1);
      } else if (e.deltaY < 0 && activeIndex > 0) {
        goTo(activeIndex - 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("wheel", onWheel);
    };
  }, [activeIndex, goTo]);

  const chapter = CHAPTERS[activeIndex];
  const totalCount = apiOnline ? runs.length : null;
  const publishedCount = apiOnline ? runs.filter((r) => r.status === "published").length : null;
  const waitingCount = apiOnline ? runs.filter((r) => r.status === "waiting_approval").length : null;
  const latestModel = apiOnline
    ? (runs.find((r) => r.model && r.model.trim().length > 0)?.model ?? "Fixture kernel")
    : null;
  const recentRuns = runs.slice(0, 3);

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="landing-product-stage"
        className="relative flex min-h-screen w-full flex-col justify-between overflow-x-clip bg-[#050608] pb-12 pt-16 text-[#EDEAE3]"
      >
        {/* 3D Morphing Particle Nebula Backdrop */}
        <NetworkStage progressRef={progressRef} />

        {/* Subtle radial readability vignette over the 3D stage so foreground copy stays crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1]"
          style={{
            background:
              "radial-gradient(ellipse 85% 75% at 50% 48%, rgba(5,6,8,0.42) 0%, rgba(5,6,8,0.78) 100%)",
          }}
        />

        {/* Center Interactive Product Stage with Frosted-Ink Reading Plates */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 items-center px-5 py-4 md:px-10 lg:py-6">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section
              key={chapter.num}
              custom={direction}
              variants={SLIDE_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.28, ease: EASE_CHOREO }}
              aria-labelledby={`chapter-heading-${chapter.num}`}
              data-testid={`landing-chapter-${chapter.num}`}
              className="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8"
            >
              {/* Left Column: High-Contrast Frosted-Ink Editorial Reading Plate */}
              <div className="flex min-w-0 flex-col justify-between rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608]/90 p-6 shadow-[0_24px_80px_rgba(0,0,0,0.72)] backdrop-blur-md sm:p-7 lg:col-span-6">
                <div className="space-y-4">
                  <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#45E0BC]">
                    {chapter.eyebrow}
                  </p>

                  <h2
                    id={`chapter-heading-${chapter.num}`}
                    className="font-display max-w-[17ch] break-words font-semibold text-[#EDEAE3]"
                    style={DISPLAY_STYLE}
                  >
                    {chapter.headline}
                  </h2>

                  <p className="max-w-xl text-[15px] leading-relaxed text-[#D4D1C9]">
                    {chapter.summary}
                  </p>

                  {/* Chapter-specific factual readout strip */}
                  {activeIndex === 0 ? (
                    <div className="grid grid-cols-1 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0A0C10]/95 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Filings
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]">
                          10-K · 10-Q · 20-F
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Arithmetic
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#45E0BC]">
                          Python Decimal
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Cutoffs
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]">
                          Point-in-time
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {activeIndex === 1 ? (
                    <div
                      aria-label="Live orchestration telemetry"
                      className="grid grid-cols-2 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0A0C10]/95 sm:grid-cols-4 sm:divide-x sm:divide-y-0"
                    >
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Total runs
                        </div>
                        <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#EDEAE3]">
                          {totalCount === null ? "n/a" : totalCount}
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Published
                        </div>
                        <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#45E0BC]">
                          {publishedCount === null ? "n/a" : publishedCount}
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Waiting
                        </div>
                        <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#FFB020]">
                          {waitingCount === null ? "n/a" : waitingCount}
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Model
                        </div>
                        <div
                          className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]"
                          title={latestModel ?? "API unreachable"}
                        >
                          {latestModel ?? "n/a"}
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {activeIndex === 2 ? (
                    <div className="grid grid-cols-1 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0A0C10]/95 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Verifier
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]">
                          9 Python checks
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Repair loop
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#FFB020]">
                          Bounded max 2
                        </div>
                      </div>
                      <div className="min-w-0 px-3 py-2.5">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          Revision seal
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#45E0BC]">
                          SHA-256 hash
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {activeIndex === 3 ? (
                    <div className="grid grid-cols-1 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0A0C10]/95 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                      <Link
                        href="/rag"
                        className="group block min-w-0 px-3 py-2.5 transition-colors hover:bg-[#141A24]"
                      >
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#6C9CFF]">
                          Document RAG →
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#EDEAE3]">
                          Covenant extraction
                        </div>
                      </Link>
                      <Link
                        href="/portfolio"
                        className="group block min-w-0 px-3 py-2.5 transition-colors hover:bg-[#141A24]"
                      >
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#45E0BC]">
                          Portfolio Risk →
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#EDEAE3]">
                          DV01 &amp; USD/EUR stress
                        </div>
                      </Link>
                      <Link
                        href="/issuers"
                        className="group block min-w-0 px-3 py-2.5 transition-colors hover:bg-[#141A24]"
                      >
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#EDEAE3]">
                          SEC Discovery →
                        </div>
                        <div className="mt-1 text-xs font-medium text-[#A8A69F]">
                          Search &amp; preview EDGAR
                        </div>
                      </Link>
                    </div>
                  ) : null}

                  {activeIndex === 4 ? (
                    <div className="rounded-[2px] border border-[#23272E] bg-[#0A0C10]/95">
                      <div className="flex items-center justify-between border-b border-[#23272E] px-3 py-2">
                        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                          Recent runs
                        </span>
                        <Link
                          href="/approvals"
                          className="font-mono text-[10px] text-[#45E0BC] hover:underline"
                        >
                          Approval queue →
                        </Link>
                      </div>
                      {!apiOnline ? (
                        <div className="px-3 py-2.5 font-mono text-xs text-[#A8A69F]">
                          API offline. Connect the backend to list live runs.
                        </div>
                      ) : recentRuns.length === 0 ? (
                        <div className="px-3 py-2.5 font-mono text-xs text-[#A8A69F]">
                          No runs recorded yet. Launch a run from Research.
                        </div>
                      ) : (
                        <ul className="divide-y divide-[#23272E]">
                          {recentRuns.map((run) => (
                            <li key={run.run_id}>
                              <Link
                                href={`/research/${run.run_id}`}
                                className="flex items-center justify-between gap-3 px-3 py-2 text-xs transition-colors hover:bg-[#141A24]"
                              >
                                <span className="truncate font-medium text-[#EDEAE3]">
                                  {run.issuer_ids.join(" · ")} : {run.question}
                                </span>
                                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] text-[#EDEAE3]">
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full ${statusDotClass(run.status)}`}
                                  />
                                  {statusLabel(run.status)}
                                  <span className="hidden text-[#8B929C] sm:inline">
                                    · {fmtTime(run.created_at)}
                                  </span>
                                </span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Primary CTAs inside reading plate */}
                <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-[rgba(237,234,227,0.12)] pt-4">
                  <Link
                    href="/research"
                    className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-4 py-2 text-[13px] font-medium text-[#050608] transition-[transform,background-color] duration-150 hover:bg-[#FFFFFF] active:scale-[0.98]"
                  >
                    Enter workbench
                  </Link>
                  <Link
                    href="/issuers"
                    className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#0A0C10] px-3.5 py-2 text-[13px] font-medium text-[#EDEAE3] transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#141A24] active:scale-[0.98]"
                  >
                    Explore issuers
                  </Link>
                  <Link
                    href="/approvals"
                    className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#0A0C10] px-3.5 py-2 text-[13px] font-medium text-[#EDEAE3] transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#141A24] active:scale-[0.98]"
                  >
                    Approval queue
                  </Link>
                </div>
              </div>

              {/* Right Column: Synchronized Architecture Blueprint Plate */}
              <figure className="flex min-w-0 flex-col justify-between overflow-hidden rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#07090D]/95 shadow-[0_24px_80px_rgba(0,0,0,0.72)] backdrop-blur-md lg:col-span-6">
                <div className="flex flex-1 items-center p-2">
                  <ChapterBlueprint chapter={chapter.index} />
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.14)] bg-[#050608]/95 px-4 py-2.5 font-mono text-[11px]">
                  <span className="text-[#EDEAE3]">{chapter.blueprintCaption}</span>
                  <span className="rounded-[2px] border border-[#FFB020]/35 bg-[#FFB020]/10 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#FFB020]">
                    {chapter.blueprintTag}
                  </span>
                </figcaption>
              </figure>
            </motion.section>
          </AnimatePresence>
        </div>

        {/* Bottom Interactive Chapter Switcher Dock */}
        <div className="relative z-10 mx-auto w-full max-w-[1320px] px-5 pb-6 md:px-10">
          <nav
            aria-label="Product walkthrough chapters"
            data-testid="landing-chapter-dock"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608]/90 px-3.5 py-2.5 backdrop-blur-md"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {CHAPTERS.map((ch, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={ch.num}
                    type="button"
                    onClick={() => goTo(idx)}
                    aria-current={isActive ? "step" : undefined}
                    data-testid={`chapter-pill-${ch.num}`}
                    className={
                      isActive
                        ? "inline-flex items-center gap-2 rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-3 py-1.5 font-mono text-[11px] font-semibold text-[#050608] transition-colors"
                        : "inline-flex items-center gap-2 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#0A0C10]/90 px-3 py-1.5 font-mono text-[11px] text-[#A8A69F] transition-colors hover:border-[rgba(237,234,227,0.38)] hover:text-[#EDEAE3]"
                    }
                  >
                    <span className="tabular-nums">{ch.num}</span>
                    <span className="hidden sm:inline">{ch.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C] md:inline">
                Keys ← / → or scroll
              </span>
              <button
                type="button"
                onClick={() => stepBy(-1)}
                disabled={activeIndex === 0}
                aria-label="Previous chapter"
                data-testid="chapter-prev"
                className="rounded-[2px] border border-[rgba(237,234,227,0.2)] bg-[#0A0C10] px-2.5 py-1.5 font-mono text-[11px] text-[#EDEAE3] transition-colors hover:border-[#EDEAE3]/50 hover:bg-[#141A24] disabled:opacity-35"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => stepBy(1)}
                disabled={activeIndex === CHAPTERS.length - 1}
                aria-label="Next chapter"
                data-testid="chapter-next"
                className="rounded-[2px] border border-[rgba(237,234,227,0.2)] bg-[#0A0C10] px-2.5 py-1.5 font-mono text-[11px] text-[#EDEAE3] transition-colors hover:border-[#EDEAE3]/50 hover:bg-[#141A24] disabled:opacity-35"
              >
                Next
              </button>
            </div>
          </nav>
        </div>
      </div>
    </MotionConfig>
  );
}
