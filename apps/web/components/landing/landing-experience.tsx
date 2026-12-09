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
    shortLabel: "The Product",
    eyebrow: "01 / 05 · The Product",
    headline: "AI credit research with deterministic math.",
    summary:
      "Aegis is a credit research platform for portfolio managers and credit analysts. It uses AI agents to research companies in parallel, while keeping all financial math inside a deterministic Python engine backed by official SEC and ESEF filings, so every number in a memo links directly to its source filing and formula.",
    blueprintCaption: "Illustrative example: temporal cutoff gate and Python Decimal kernel",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 1,
    num: "02",
    shortLabel: "Parallel Research",
    eyebrow: "02 / 05 · Parallel Research",
    headline: "Parallel issuer analysts under one cutoff.",
    summary:
      "Compare peers such as UPS, Vodafone, and Comcast in a single run. A LangGraph planner dispatches an isolated analyst per issuer simultaneously, locking every allowlisted data tool to one point-in-time cutoff so future filings never leak into historical analysis.",
    blueprintCaption: "Illustrative example: LangGraph parallel fan-out and policy gates",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 2,
    num: "03",
    shortLabel: "Verification",
    eyebrow: "03 / 05 · Automated Verification",
    headline: "Nine Python checks before human review.",
    summary:
      "Before any draft reaches a portfolio manager, 9 deterministic Python checks recompute cited ratios in Decimal, verify US-GAAP and IFRS accounting basis disclosures, and check source filing spans. Hard failures trigger a bounded repair loop automatically until the memo passes or fails closed.",
    blueprintCaption: "Illustrative example: 9-check deterministic verifier and repair loop",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 3,
    num: "04",
    shortLabel: "Workspaces",
    eyebrow: "04 / 05 · Built-In Workspaces",
    headline: "Covenants, portfolio stress, and EDGAR in one desk.",
    summary:
      "Query credit agreements and memos in Document RAG for citation-linked covenant extraction, run parallel rate and spread shocks in Portfolio Stress Testing with USD and EUR totals kept separate, search official SEC EDGAR filings directly, and press Cmd+Shift+D anywhere to open Developer Mode.",
    blueprintCaption: "Illustrative example: Document RAG pipeline and concurrent harness",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 4,
    num: "05",
    shortLabel: "Human Sign-Off",
    eyebrow: "05 / 05 · Human Sign-Off",
    headline: "Nothing publishes without exact-revision approval.",
    summary:
      "Verified memos wait in the approval queue pinned to an exact SHA-256 revision hash. Portfolio managers inspect each metric, formula input, and source filing span before signing off. If the draft changes mid-review, publication fails closed with a 409 Conflict instead of shipping stale numbers.",
    blueprintCaption: "Illustrative example: exact-revision SHA-256 human approval gate",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
] as const;

const DISPLAY_STYLE: CSSProperties = {
  fontSize: "clamp(28px, 3.5vw, 50px)",
  lineHeight: 1.04,
  letterSpacing: "-0.025em",
  fontVariationSettings: '"wdth" 116',
};

function statusDotClass(status: RunStatus): string {
  switch (status) {
    case "published":
      return "bg-[#2DD4BF]";
    case "waiting_approval":
      return "bg-[#F59E0B]";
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

const SECTION_VARIANTS = {
  enter: {
    opacity: 1,
  },
  center: {
    opacity: 1,
  },
  exit: (dir: number) => ({
    opacity: 0,
    x: dir >= 0 ? -18 : 18,
    transition: { duration: 0.16, ease: EASE_CHOREO },
  }),
};

function choreoInitial(dir: number, offsetX = 16) {
  return {
    opacity: 0,
    x: dir >= 0 ? offsetX : -offsetX,
    y: 6,
  };
}

const CHOREO_ANIMATE = {
  opacity: 1,
  x: 0,
  y: 0,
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

  // Sync progressRef on mount and chapter change for the 3D nebula backdrop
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
      // Only trigger chapter step on desktop viewports when vertical scroll is not needed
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
  const progressScale = (activeIndex + 1) / CHAPTERS.length;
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
        className="relative flex min-h-screen w-full flex-col justify-between overflow-x-clip bg-[#06080C] pb-12 pt-16 text-[#F5F2EB]"
      >
        {/* 3D Morphing Particle Nebula Backdrop */}
        <NetworkStage progressRef={progressRef} />

        {/* Subtle radial readability vignette over the 3D stage so foreground copy stays crisp */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1]"
          style={{
            background:
              "radial-gradient(ellipse 84% 76% at 50% 48%, rgba(6,8,12,0.46) 0%, rgba(6,8,12,0.84) 100%)",
          }}
        />

        {/* Animated Top Chapter Progress Hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 right-0 top-[52px] z-20 h-[2px] bg-[rgba(237,234,227,0.1)]"
        >
          <motion.div
            className="h-full w-full origin-left bg-gradient-to-r from-[#2DD4BF] via-[#5EEAD4] to-[#F5F2EB]"
            initial={false}
            animate={{ scaleX: progressScale }}
            transition={{ duration: 0.34, ease: EASE_CHOREO }}
          />
        </div>

        {/* Center Interactive Product Stage with Frosted-Ink Reading Plates */}
        <div className="relative z-10 mx-auto flex w-full max-w-[1320px] flex-1 items-center px-5 py-4 md:px-10 lg:py-6">
          <AnimatePresence mode="wait" custom={direction}>
            <motion.section
              key={chapter.num}
              custom={direction}
              variants={SECTION_VARIANTS}
              initial="enter"
              animate="center"
              exit="exit"
              aria-labelledby={`chapter-heading-${chapter.num}`}
              data-testid={`landing-chapter-${chapter.num}`}
              className="grid w-full grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8"
            >
              {/* Left Column: High-Contrast Frosted-Ink Editorial Reading Plate */}
              <div className="flex min-w-0 flex-col justify-between rounded-[2px] border border-[rgba(237,234,227,0.2)] bg-[#06080C]/94 p-6 shadow-[0_28px_90px_rgba(0,0,0,0.82)] backdrop-blur-xl sm:p-7 lg:col-span-6">
                <div className="space-y-4">
                  <motion.p
                    initial={choreoInitial(direction, 14)}
                    animate={CHOREO_ANIMATE}
                    transition={{ duration: 0.24, delay: 0, ease: EASE_CHOREO }}
                    className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]"
                  >
                    {chapter.eyebrow}
                  </motion.p>

                  <motion.h2
                    id={`chapter-heading-${chapter.num}`}
                    initial={choreoInitial(direction, 18)}
                    animate={CHOREO_ANIMATE}
                    transition={{ duration: 0.28, delay: 0.06, ease: EASE_CHOREO }}
                    className="font-display max-w-[18ch] break-words font-semibold text-[#F5F2EB]"
                    style={DISPLAY_STYLE}
                  >
                    {chapter.headline}
                  </motion.h2>

                  <motion.p
                    initial={choreoInitial(direction, 16)}
                    animate={CHOREO_ANIMATE}
                    transition={{ duration: 0.28, delay: 0.11, ease: EASE_CHOREO }}
                    className="max-w-xl text-[15px] leading-[1.65] text-[#E2DFD7] sm:text-[16px]"
                  >
                    {chapter.summary}
                  </motion.p>

                  {/* Chapter-specific interactive key-fact strip */}
                  <motion.div
                    initial={choreoInitial(direction, 14)}
                    animate={CHOREO_ANIMATE}
                    transition={{ duration: 0.28, delay: 0.16, ease: EASE_CHOREO }}
                  >
                    {activeIndex === 0 ? (
                      <div className="grid grid-cols-1 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0B0E14]/95 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                        <div className="min-w-0 px-3.5 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            The problem
                          </div>
                          <div className="mt-1 truncate font-mono text-xs font-medium text-[#F87171]">
                            LLM math drifts
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8B0BA]">
                            Free-text ratios break audit
                          </div>
                        </div>
                        <div className="min-w-0 px-3.5 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            The engine
                          </div>
                          <div className="mt-1 truncate font-mono text-xs font-medium text-[#2DD4BF]">
                            Python Decimal
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8B0BA]">
                            Official SEC &amp; ESEF filings
                          </div>
                        </div>
                        <div className="min-w-0 px-3.5 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            The proof
                          </div>
                          <div className="mt-1 truncate font-mono text-xs font-medium text-[#F5F2EB]">
                            Filing + formula
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8B0BA]">
                            Every figure traceable
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {activeIndex === 1 ? (
                      <div
                        aria-label="Live orchestration telemetry"
                        className="grid grid-cols-2 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0B0E14]/95 sm:grid-cols-4 sm:divide-x sm:divide-y-0"
                      >
                        <div className="min-w-0 px-3 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Total runs
                          </div>
                          <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#F5F2EB]">
                            {totalCount === null ? "n/a" : totalCount}
                          </div>
                        </div>
                        <div className="min-w-0 px-3 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Published
                          </div>
                          <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#2DD4BF]">
                            {publishedCount === null ? "n/a" : publishedCount}
                          </div>
                        </div>
                        <div className="min-w-0 px-3 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Waiting
                          </div>
                          <div className="mt-1 font-mono text-base font-medium tabular-nums text-[#F59E0B]">
                            {waitingCount === null ? "n/a" : waitingCount}
                          </div>
                        </div>
                        <div className="min-w-0 px-3 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Model
                          </div>
                          <div
                            className="mt-1 truncate font-mono text-xs font-medium text-[#F5F2EB]"
                            title={latestModel ?? "API unreachable"}
                          >
                            {latestModel ?? "n/a"}
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {activeIndex === 2 ? (
                      <div className="grid grid-cols-1 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0B0E14]/95 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                        <div className="min-w-0 px-3.5 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Verifier
                          </div>
                          <div className="mt-1 truncate font-mono text-xs font-medium text-[#F5F2EB]">
                            9 Python checks
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8B0BA]">
                            Math, basis &amp; citations
                          </div>
                        </div>
                        <div className="min-w-0 px-3.5 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Repair loop
                          </div>
                          <div className="mt-1 truncate font-mono text-xs font-medium text-[#F59E0B]">
                            Bounded max 2
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8B0BA]">
                            Auto-fix or fail closed
                          </div>
                        </div>
                        <div className="min-w-0 px-3.5 py-3">
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                            Revision seal
                          </div>
                          <div className="mt-1 truncate font-mono text-xs font-medium text-[#2DD4BF]">
                            SHA-256 hash
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8B0BA]">
                            Immutable draft lock
                          </div>
                        </div>
                      </div>
                    ) : null}

                    {activeIndex === 3 ? (
                      <div className="grid grid-cols-1 divide-y divide-[#23272E] rounded-[2px] border border-[#23272E] bg-[#0B0E14]/95 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                        <Link
                          href="/rag"
                          className="group block min-w-0 px-3.5 py-3 transition-colors hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF]"
                        >
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#6C9CFF]">
                            Document RAG →
                          </div>
                          <div className="mt-1 text-xs font-medium text-[#F5F2EB]">
                            Credit agreements &amp; memos
                          </div>
                        </Link>
                        <Link
                          href="/portfolio"
                          className="group block min-w-0 px-3.5 py-3 transition-colors hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF]"
                        >
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#2DD4BF]">
                            Portfolio Stress →
                          </div>
                          <div className="mt-1 text-xs font-medium text-[#F5F2EB]">
                            USD &amp; EUR kept separate
                          </div>
                        </Link>
                        <Link
                          href="/issuers"
                          className="group block min-w-0 px-3.5 py-3 transition-colors hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF]"
                        >
                          <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#F5F2EB]">
                            SEC EDGAR →
                          </div>
                          <div className="mt-1 text-xs font-medium text-[#E2DFD7]">
                            Search &amp; preview filings
                          </div>
                        </Link>
                      </div>
                    ) : null}

                    {activeIndex === 4 ? (
                      <div className="rounded-[2px] border border-[#23272E] bg-[#0B0E14]/95">
                        <div className="flex items-center justify-between border-b border-[#23272E] px-3.5 py-2">
                          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                            Recent runs
                          </span>
                          <Link
                            href="/approvals"
                            className="font-mono text-[10px] text-[#2DD4BF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
                          >
                            Approval queue →
                          </Link>
                        </div>
                        {!apiOnline ? (
                          <div className="px-3.5 py-2.5 font-mono text-xs text-[#A8B0BA]">
                            API offline. Connect the backend to list live runs.
                          </div>
                        ) : recentRuns.length === 0 ? (
                          <div className="px-3.5 py-2.5 font-mono text-xs text-[#A8B0BA]">
                            No runs recorded yet. Launch a run from Research.
                          </div>
                        ) : (
                          <ul className="divide-y divide-[#23272E]">
                            {recentRuns.map((run) => (
                              <li key={run.run_id}>
                                <Link
                                  href={`/research/${run.run_id}`}
                                  className="flex items-center justify-between gap-3 px-3.5 py-2 text-xs transition-colors hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF]"
                                >
                                  <span className="truncate font-medium text-[#F5F2EB]">
                                    {run.issuer_ids.join(" · ")} : {run.question}
                                  </span>
                                  <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] tabular-nums text-[#E2DFD7]">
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
                  </motion.div>
                </div>

                {/* Primary CTAs inside reading plate */}
                <motion.div
                  initial={choreoInitial(direction, 12)}
                  animate={CHOREO_ANIMATE}
                  transition={{ duration: 0.26, delay: 0.19, ease: EASE_CHOREO }}
                  className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-[rgba(237,234,227,0.14)] pt-4"
                >
                  <Link
                    href="/research"
                    className="inline-flex items-center justify-center rounded-[2px] border border-[#F5F2EB] bg-[#F5F2EB] px-4 py-2 text-[13px] font-medium text-[#06080C] transition-[transform,background-color] duration-150 hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                  >
                    Enter workbench
                  </Link>
                  <Link
                    href="/issuers"
                    className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.24)] bg-[#0B0E14] px-3.5 py-2 text-[13px] font-medium text-[#F5F2EB] transition-[transform,border-color,background-color] duration-150 hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                  >
                    Explore issuers
                  </Link>
                  <Link
                    href="/approvals"
                    className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.24)] bg-[#0B0E14] px-3.5 py-2 text-[13px] font-medium text-[#F5F2EB] transition-[transform,border-color,background-color] duration-150 hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                  >
                    Approval queue
                  </Link>
                </motion.div>
              </div>

              {/* Right Column: Synchronized Architecture Blueprint Plate */}
              <motion.figure
                initial={{
                  opacity: 0,
                  scale: 0.985,
                  x: direction >= 0 ? 22 : -22,
                }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  x: 0,
                }}
                transition={{ duration: 0.3, delay: 0.08, ease: EASE_CHOREO }}
                className="flex min-w-0 flex-col justify-between overflow-hidden rounded-[2px] border border-[rgba(237,234,227,0.2)] bg-[#06080C]/94 shadow-[0_28px_90px_rgba(0,0,0,0.82)] backdrop-blur-xl lg:col-span-6"
              >
                <div className="flex flex-1 items-center p-2">
                  <ChapterBlueprint chapter={chapter.index} />
                </div>
                <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.16)] bg-[#06080C]/95 px-4 py-2.5 font-mono text-[11px]">
                  <span className="text-[#F5F2EB]">{chapter.blueprintCaption}</span>
                  <span className="rounded-[2px] border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#F59E0B]">
                    {chapter.blueprintTag}
                  </span>
                </figcaption>
              </motion.figure>
            </motion.section>
          </AnimatePresence>
        </div>

        {/* Bottom Interactive Chapter Switcher Dock */}
        <div className="relative z-10 mx-auto w-full max-w-[1320px] px-5 pb-6 md:px-10">
          <nav
            aria-label="Product walkthrough chapters"
            data-testid="landing-chapter-dock"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[rgba(237,234,227,0.2)] bg-[#06080C]/94 px-3.5 py-2.5 shadow-[0_20px_60px_rgba(0,0,0,0.75)] backdrop-blur-xl"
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
                    className={`relative inline-flex items-center gap-2 rounded-[2px] border px-3 py-1.5 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] ${
                      isActive
                        ? "border-transparent font-semibold text-[#06080C]"
                        : "border-[rgba(237,234,227,0.16)] bg-[#0B0E14]/90 text-[#B4BBC5] hover:border-[rgba(237,234,227,0.38)] hover:text-[#F5F2EB]"
                    }`}
                  >
                    {isActive ? (
                      <motion.span
                        layoutId="active-chapter-pill"
                        aria-hidden="true"
                        transition={{ duration: 0.24, ease: EASE_CHOREO }}
                        className="absolute inset-0 rounded-[2px] bg-[#F5F2EB] shadow-[0_1px_14px_rgba(245,242,235,0.22)]"
                      />
                    ) : null}
                    <span className="relative z-10 inline-flex items-center gap-2">
                      <span className="tabular-nums">{ch.num}</span>
                      <span className="hidden sm:inline">{ch.shortLabel}</span>
                    </span>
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
                className="rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11px] text-[#F5F2EB] transition-colors hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] disabled:opacity-35"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => stepBy(1)}
                disabled={activeIndex === CHAPTERS.length - 1}
                aria-label="Next chapter"
                data-testid="chapter-next"
                className="rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11px] text-[#F5F2EB] transition-colors hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] disabled:opacity-35"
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
