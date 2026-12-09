"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { MotionConfig, motion } from "motion/react";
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
const VIEWPORT = { once: true, amount: 0.2 } as const;

/** Asymmetric wave choreography tiers (0ms -> 90ms -> 150ms shrinking gap). */
const EYEBROW_MOTION = {
  initial: { opacity: 0 },
  whileInView: { opacity: 1 },
  viewport: VIEWPORT,
  transition: { duration: 0.36, delay: 0, ease: EASE_CHOREO },
} as const;

const HEADLINE_MOTION = {
  initial: { opacity: 0, y: 14 },
  whileInView: { opacity: 1, y: 0 },
  viewport: VIEWPORT,
  transition: { duration: 0.52, delay: 0, ease: EASE_CHOREO },
} as const;

const BLUEPRINT_MOTION = {
  initial: { opacity: 0, y: 10 },
  whileInView: { opacity: 1, y: 0 },
  viewport: VIEWPORT,
  transition: { duration: 0.48, delay: 0.09, ease: EASE_CHOREO },
} as const;

const SUPPORT_MOTION = {
  initial: { opacity: 0, y: 6 },
  whileInView: { opacity: 1, y: 0 },
  viewport: VIEWPORT,
  transition: { duration: 0.42, delay: 0.15, ease: EASE_CHOREO },
} as const;

const CHAPTERS = [
  { id: "chapter-01", num: "01", label: "Kernel" },
  { id: "chapter-02", num: "02", label: "Fan-out" },
  { id: "chapter-03", num: "03", label: "Verifier" },
  { id: "chapter-04", num: "04", label: "Studio" },
  { id: "chapter-05", num: "05", label: "Gate" },
] as const;

const DISPLAY_STYLE: CSSProperties = {
  fontSize: "clamp(34px, 4.4vw, 64px)",
  lineHeight: 0.98,
  letterSpacing: "-0.028em",
  fontVariationSettings: '"wdth" 122',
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

function BlueprintFrame({
  chapter,
  caption,
  tag,
}: {
  chapter: BlueprintChapter;
  caption: string;
  tag: string;
}) {
  return (
    <motion.figure
      {...BLUEPRINT_MOTION}
      className="w-full overflow-hidden rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#0A0C10]/92 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur-sm"
    >
      <div className="w-full">
        <ChapterBlueprint chapter={chapter} />
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.12)] bg-[#050608]/90 px-4 py-2.5 font-mono text-[11px]">
        <span className="text-[#EDEAE3]">{caption}</span>
        <span className="uppercase tracking-[0.14em] text-[#8B929C]">{tag}</span>
      </figcaption>
    </motion.figure>
  );
}

export function LandingExperience({
  runs,
  apiOnline,
}: {
  runs: RunRecord[];
  apiOnline: boolean;
}) {
  const progressRef = useRef(0);
  const [activeChapter, setActiveChapter] = useState(0);

  useEffect(() => {
    const updateScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.max(0, Math.min(1, window.scrollY / maxScroll));
      progressRef.current = p;
      const idx = Math.min(CHAPTERS.length - 1, Math.max(0, Math.round(p * (CHAPTERS.length - 1))));
      setActiveChapter((prev) => (prev === idx ? prev : idx));
    };

    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    window.addEventListener("resize", updateScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("resize", updateScroll);
    };
  }, []);

  const totalCount = apiOnline ? runs.length : null;
  const publishedCount = apiOnline ? runs.filter((r) => r.status === "published").length : null;
  const waitingCount = apiOnline ? runs.filter((r) => r.status === "waiting_approval").length : null;
  const latestModel = apiOnline
    ? (runs.find((r) => r.model && r.model.trim().length > 0)?.model ?? "Fixture kernel")
    : null;
  const recentRuns = runs.slice(0, 5);

  const scrollToChapter = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative w-full overflow-x-clip bg-[#050608] text-[#EDEAE3]">
        <NetworkStage progressRef={progressRef} />

        {/* Minimal fixed right-edge Chapter Rail (xl+ only so 1280px-1440px content stays clear) */}
        <nav
          aria-label="Landing chapters"
          className="fixed right-5 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-end gap-3.5 xl:flex"
        >
          {CHAPTERS.map((ch, idx) => {
            const isActive = activeChapter === idx;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => scrollToChapter(ch.id)}
                aria-current={isActive ? "step" : undefined}
                className="group flex items-center gap-2.5 py-0.5 text-right focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#EDEAE3]"
              >
                <span
                  className={
                    isActive
                      ? "font-mono text-[10px] uppercase tracking-[0.18em] text-[#EDEAE3]"
                      : "font-mono text-[10px] uppercase tracking-[0.18em] text-[#8B929C] opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                  }
                >
                  {ch.label}
                </span>
                <span
                  className={
                    isActive
                      ? "font-mono text-[11px] tabular-nums text-[#EDEAE3]"
                      : "font-mono text-[11px] tabular-nums text-[#8B929C] transition-colors duration-150 group-hover:text-[#EDEAE3]"
                  }
                >
                  {ch.num}
                </span>
                <span
                  aria-hidden="true"
                  className={
                    isActive
                      ? "h-2 w-2 rounded-[1px] bg-[#EDEAE3]"
                      : "h-1.5 w-1.5 rounded-[1px] border border-[#8B929C]/70 bg-transparent transition-colors duration-150 group-hover:border-[#EDEAE3]"
                  }
                />
              </button>
            );
          })}
        </nav>

        {/* 5-Chapter Balanced 12-Column Editorial Sequence */}
        <div className="relative z-10">
          {/* CHAPTER 01: DETERMINISTIC FILING KERNEL */}
          <section
            id="chapter-01"
            aria-labelledby="ch-01-heading"
            className="flex min-h-[88vh] items-center"
          >
            <div className="mx-auto w-full max-w-[1320px] px-6 py-16 md:px-12 xl:pr-28 lg:py-20">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                <div className="min-w-0 space-y-6 lg:col-span-6">
                  <motion.p
                    {...EYEBROW_MOTION}
                    className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A8A69F]"
                  >
                    01 / 05 — Deterministic Filing Kernel
                  </motion.p>
                  <motion.h2
                    {...HEADLINE_MOTION}
                    id="ch-01-heading"
                    className="font-display max-w-[15ch] break-words font-semibold text-[#EDEAE3]"
                    style={DISPLAY_STYLE}
                  >
                    Credit research that proves every number.
                  </motion.h2>
                  <motion.p
                    {...SUPPORT_MOTION}
                    className="max-w-xl text-[15px] leading-relaxed text-[#A8A69F] sm:text-base"
                  >
                    Aegis v0.1.0 is an institutional credit research workbench built for portfolio
                    managers and quant developers. Rather than trusting LLM arithmetic, every
                    leverage, coverage, and liquidity metric is computed in a filing-backed Python{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">Decimal</span> kernel
                    enforcing point-in-time{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">as-of</span> cutoffs
                    across{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">
                      10-K / 10-Q / 20-F / ESEF
                    </span>{" "}
                    filings — backed by live SEC EDGAR issuer discovery.
                  </motion.p>

                  {/* Hairline kernel readout — static, zero entrance movement */}
                  <div className="grid grid-cols-3 divide-x divide-[#23272E] border-y border-[#23272E] bg-[#050608]/80 backdrop-blur-sm">
                    <div className="min-w-0 px-3 py-3 sm:px-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Filings
                      </div>
                      <div className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]">
                        10-K · 10-Q · 20-F · ESEF
                      </div>
                    </div>
                    <div className="min-w-0 px-3 py-3 sm:px-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Arithmetic
                      </div>
                      <div className="mt-1 truncate font-mono text-xs font-medium text-[#45E0BC]">
                        Python Decimal
                      </div>
                    </div>
                    <div className="min-w-0 px-3 py-3 sm:px-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Discovery
                      </div>
                      <div className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]">
                        Live SEC EDGAR
                      </div>
                    </div>
                  </div>

                  <motion.div
                    {...SUPPORT_MOTION}
                    className="flex flex-wrap items-center gap-3 pt-1"
                  >
                    <Link
                      href="/research"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-5 py-2.5 text-[13px] font-medium text-[#050608] transition-[transform,background-color,border-color] duration-150 hover:border-[#FFFFFF] hover:bg-[#FFFFFF] active:scale-[0.98]"
                    >
                      Enter workbench
                    </Link>
                    <Link
                      href="/issuers"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      SEC Discovery
                    </Link>
                    <Link
                      href="/harness"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      Open harness
                    </Link>
                  </motion.div>
                </div>

                <div className="min-w-0 lg:col-span-6">
                  <BlueprintFrame
                    chapter={0}
                    caption="Blueprint 01 · Temporal lineage & Decimal kernel"
                    tag="SEC / ESEF"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* CHAPTER 02: PARALLEL MULTI-AGENT ORCHESTRATION */}
          <section
            id="chapter-02"
            aria-labelledby="ch-02-heading"
            className="flex min-h-[88vh] items-center"
          >
            <div className="mx-auto w-full max-w-[1320px] px-6 py-16 md:px-12 xl:pr-28 lg:py-20">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                <div className="min-w-0 space-y-6 lg:col-span-6">
                  <motion.p
                    {...EYEBROW_MOTION}
                    className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A8A69F]"
                  >
                    02 / 05 — Parallel Multi-Agent Orchestration
                  </motion.p>
                  <motion.h2
                    {...HEADLINE_MOTION}
                    id="ch-02-heading"
                    className="font-display max-w-[15ch] break-words font-semibold text-[#EDEAE3]"
                    style={DISPLAY_STYLE}
                  >
                    Parallel analysts. One cutoff. Zero leakage.
                  </motion.h2>
                  <motion.p
                    {...SUPPORT_MOTION}
                    className="max-w-xl text-[15px] leading-relaxed text-[#A8A69F] sm:text-base"
                  >
                    A <span className="font-mono text-[13px] text-[#EDEAE3]">LangGraph</span>{" "}
                    planner dispatches isolated issuer specialists in parallel — powered by Gemini
                    3.5 Flash-Lite with automatic{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">429</span> failover and
                    strict policy gates. Inspect every live execution step inside the interactive
                    pan/zoom DAG and Node Inspector.
                  </motion.p>

                  {/* Live orchestration telemetry strip — static, zero entrance movement */}
                  <div
                    aria-label="Live orchestration telemetry"
                    className="grid grid-cols-2 divide-y divide-[#23272E] border-y border-[#23272E] bg-[#050608]/80 backdrop-blur-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0"
                  >
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Total runs
                      </div>
                      <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#EDEAE3]">
                        {totalCount === null ? "—" : totalCount}
                      </div>
                    </div>
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        {publishedCount !== null && publishedCount > 0 ? (
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#45E0BC]" />
                        ) : null}
                        <span>Published</span>
                      </div>
                      <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#EDEAE3]">
                        {publishedCount === null ? "—" : publishedCount}
                      </div>
                    </div>
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        {waitingCount !== null && waitingCount > 0 ? (
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FFB020]" />
                        ) : null}
                        <span>Waiting</span>
                      </div>
                      <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#EDEAE3]">
                        {waitingCount === null ? "—" : waitingCount}
                      </div>
                    </div>
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Active model
                      </div>
                      <div
                        className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]"
                        title={latestModel ?? "API unreachable"}
                      >
                        {latestModel ?? "—"}
                      </div>
                    </div>
                  </div>

                  <motion.div
                    {...SUPPORT_MOTION}
                    className="flex flex-wrap items-center gap-3 pt-1"
                  >
                    <Link
                      href="/research"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      Inspect live DAG →
                    </Link>
                  </motion.div>
                </div>

                <div className="min-w-0 lg:col-span-6">
                  <BlueprintFrame
                    chapter={1}
                    caption="Blueprint 02 · LangGraph parallel fan-out & interactive DAG"
                    tag="MULTI-AGENT"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* CHAPTER 03: 9-CHECK DETERMINISTIC VERIFIER & PAIRED BENCHMARKS */}
          <section
            id="chapter-03"
            aria-labelledby="ch-03-heading"
            className="flex min-h-[88vh] items-center"
          >
            <div className="mx-auto w-full max-w-[1320px] px-6 py-16 md:px-12 xl:pr-28 lg:py-20">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                <div className="min-w-0 space-y-6 lg:col-span-6">
                  <motion.p
                    {...EYEBROW_MOTION}
                    className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A8A69F]"
                  >
                    03 / 05 — Deterministic Verifier &amp; Paired Evals
                  </motion.p>
                  <motion.h2
                    {...HEADLINE_MOTION}
                    id="ch-03-heading"
                    className="font-display max-w-[14ch] break-words font-semibold text-[#EDEAE3]"
                    style={DISPLAY_STYLE}
                  >
                    LLMs draft. Python verifies.
                  </motion.h2>
                  <motion.p
                    {...SUPPORT_MOTION}
                    className="max-w-xl text-[15px] leading-relaxed text-[#A8A69F] sm:text-base"
                  >
                    Every synthesized claim passes through a 9-check deterministic verifier that
                    recomputes cited metrics in Python{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">Decimal</span>, routes
                    hard failures through bounded repair cycles, and benchmarks Single-Agent vs
                    Multi-Agent architectures side-by-side in the paired eval harness before sealing
                    a SHA-256{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">revision_hash</span>.
                  </motion.p>

                  {/* Hairline invariant strip — static, zero entrance movement */}
                  <div
                    aria-label="Verification invariants"
                    className="grid grid-cols-2 divide-y divide-[#23272E] border-y border-[#23272E] bg-[#050608]/80 backdrop-blur-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0"
                  >
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Verifier suite
                      </div>
                      <div className="mt-1 font-mono text-xs font-medium tabular-nums text-[#EDEAE3]">
                        9 hard &amp; adv
                      </div>
                    </div>
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FFB020]" />
                        <span>Repair loop</span>
                      </div>
                      <div className="mt-1 font-mono text-xs font-medium text-[#EDEAE3]">
                        Bounded max 2
                      </div>
                    </div>
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Paired evals
                      </div>
                      <div className="mt-1 font-mono text-xs font-medium text-[#45E0BC]">
                        Single vs Multi
                      </div>
                    </div>
                    <div className="min-w-0 px-3.5 py-3">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Revision seal
                      </div>
                      <div className="mt-1 font-mono text-xs font-medium text-[#EDEAE3]">
                        SHA-256 rev_
                      </div>
                    </div>
                  </div>

                  <motion.div
                    {...SUPPORT_MOTION}
                    className="flex flex-wrap items-center gap-3 pt-1"
                  >
                    <Link
                      href="/harness"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      Run paired benchmarks →
                    </Link>
                  </motion.div>
                </div>

                <div className="min-w-0 lg:col-span-6">
                  <BlueprintFrame
                    chapter={2}
                    caption="Blueprint 03 · 9-check deterministic verifier, repair & evals"
                    tag="FAIL-CLOSED"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* CHAPTER 04: DOCUMENT RAG STUDIO, PORTFOLIO RISK & DEVELOPER MODE */}
          <section
            id="chapter-04"
            aria-labelledby="ch-04-heading"
            className="flex min-h-[88vh] items-center"
          >
            <div className="mx-auto w-full max-w-[1320px] px-6 py-16 md:px-12 xl:pr-28 lg:py-20">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                <div className="min-w-0 space-y-6 lg:col-span-6">
                  <motion.p
                    {...EYEBROW_MOTION}
                    className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A8A69F]"
                  >
                    04 / 05 — Document RAG, Portfolio Stress &amp; Dev Mode
                  </motion.p>
                  <motion.h2
                    {...HEADLINE_MOTION}
                    id="ch-04-heading"
                    className="font-display max-w-[15ch] break-words font-semibold text-[#EDEAE3]"
                    style={DISPLAY_STYLE}
                  >
                    Beyond filings. Built for PMs &amp; Quant Devs.
                  </motion.h2>
                  <motion.p
                    {...SUPPORT_MOTION}
                    className="max-w-xl text-[15px] leading-relaxed text-[#A8A69F] sm:text-base"
                  >
                    Upload credit agreements, indentures, or earnings transcripts into the Custom
                    Document RAG Studio for citation-grounded covenant extraction, run parallel rate
                    and credit-spread shocks in the Portfolio Risk Engine with{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">DV01</span> &amp; full
                    revaluation, and toggle Global Developer Mode anywhere with{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">Cmd+Shift+D</span>.
                  </motion.p>

                  {/* Hairline studio navigation strip — static, zero entrance movement */}
                  <div className="grid grid-cols-1 divide-y divide-[#23272E] border-y border-[#23272E] bg-[#050608]/80 backdrop-blur-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                    <Link
                      href="/rag"
                      className="group block min-w-0 px-3.5 py-3.5 transition-colors duration-150 hover:bg-[#111317]/90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EDEAE3]"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        <span className="flex items-center gap-1.5">
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#6C9CFF]" />
                          Document RAG
                        </span>
                        <span className="text-[#EDEAE3] transition-transform duration-150 group-hover:translate-x-0.5">
                          →
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#EDEAE3]">
                        Custom corpus studio
                      </div>
                    </Link>

                    <Link
                      href="/portfolio"
                      className="group block min-w-0 px-3.5 py-3.5 transition-colors duration-150 hover:bg-[#111317]/90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EDEAE3]"
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        <span className="flex items-center gap-1.5">
                          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#45E0BC]" />
                          Portfolio Risk
                        </span>
                        <span className="text-[#EDEAE3] transition-transform duration-150 group-hover:translate-x-0.5">
                          →
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium text-[#EDEAE3]">
                        DV01 &amp; full revaluation
                      </div>
                    </Link>

                    <div className="min-w-0 px-3.5 py-3.5">
                      <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                        Developer mode
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs font-medium text-[#EDEAE3]">
                        <kbd className="rounded-[2px] border border-[#23272E] bg-[#111317] px-1.5 py-0.5 font-mono text-[10px] text-[#EDEAE3]">
                          Cmd+Shift+D
                        </kbd>
                        <span className="text-[11px] text-[#A8A69F]">Live trace</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="min-w-0 lg:col-span-6">
                  <BlueprintFrame
                    chapter={3}
                    caption="Blueprint 04 · Document RAG, Portfolio Stress & Swarm Harness"
                    tag="BUDGET GUARDED"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* CHAPTER 05: FAIL-CLOSED HUMAN APPROVAL GATE */}
          <section
            id="chapter-05"
            aria-labelledby="ch-05-heading"
            className="flex min-h-[88vh] items-center"
          >
            <div className="mx-auto w-full max-w-[1320px] px-6 py-16 md:px-12 xl:pr-28 lg:py-24">
              <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
                <div className="min-w-0 space-y-6 lg:col-span-6">
                  <motion.p
                    {...EYEBROW_MOTION}
                    className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#A8A69F]"
                  >
                    05 / 05 — Fail-Closed Human Approval Gate
                  </motion.p>
                  <motion.h2
                    {...HEADLINE_MOTION}
                    id="ch-05-heading"
                    className="font-display max-w-[14ch] break-words font-semibold text-[#EDEAE3]"
                    style={DISPLAY_STYLE}
                  >
                    Your desk. Your sign-off.
                  </motion.h2>
                  <motion.p
                    {...SUPPORT_MOTION}
                    className="max-w-xl text-[15px] leading-relaxed text-[#A8A69F] sm:text-base"
                  >
                    Nothing publishes automatically. Portfolio managers inspect every formula input,
                    source filing span, and verification cycle inside the{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">/approvals</span> queue,
                    then sign off against the exact SHA-256{" "}
                    <span className="font-mono text-[13px] text-[#EDEAE3]">revision_hash</span>.
                    Stale or mutated revisions fail closed with{" "}
                    <span className="font-mono text-[13px] text-[#FF5A45]">409 Conflict</span>.
                  </motion.p>

                  {/* Live recent runs hairline strip — static, zero entrance movement */}
                  <div className="border-y border-[#23272E] bg-[#050608]/85 backdrop-blur-sm">
                    <div className="flex items-center justify-between border-b border-[#23272E] px-4 py-2.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#8B929C]">
                        Recent runs
                      </span>
                      <Link
                        href="/research"
                        className="font-mono text-[11px] text-[#A8A69F] transition-colors duration-150 hover:text-[#EDEAE3]"
                      >
                        All runs →
                      </Link>
                    </div>

                    {!apiOnline ? (
                      <div className="px-4 py-3.5 font-mono text-xs text-[#A8A69F]">
                        API unreachable — recent runs will appear automatically once connected.
                      </div>
                    ) : recentRuns.length === 0 ? (
                      <div className="px-4 py-3.5 font-mono text-xs text-[#A8A69F]">
                        No runs recorded yet. Launch a research run to populate the gate.
                      </div>
                    ) : (
                      <ul className="divide-y divide-[#23272E]">
                        {recentRuns.map((run) => (
                          <li key={run.run_id}>
                            <Link
                              href={`/research/${run.run_id}`}
                              className="group flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 transition-colors duration-150 hover:bg-[#111317]/90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EDEAE3]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13px] font-medium text-[#EDEAE3] group-hover:underline group-hover:underline-offset-4">
                                  {run.question}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono text-[11px] text-[#8B929C]">
                                  <span className="tabular-nums">{run.run_id.slice(0, 14)}…</span>
                                  <span>{run.issuer_ids.join(" · ")}</span>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-3 font-mono text-[11px]">
                                <span className="inline-flex items-center gap-1.5 text-[#EDEAE3]">
                                  <span
                                    aria-hidden="true"
                                    className={`h-1.5 w-1.5 rounded-full ${statusDotClass(run.status)}`}
                                  />
                                  {statusLabel(run.status)}
                                </span>
                                <span className="hidden tabular-nums text-[#8B929C] sm:inline">
                                  {fmtTime(run.created_at)}
                                </span>
                              </div>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <motion.div
                    {...SUPPORT_MOTION}
                    className="flex flex-wrap items-center gap-3 pt-1"
                  >
                    <Link
                      href="/research"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-5 py-2.5 text-[13px] font-medium text-[#050608] transition-[transform,background-color,border-color] duration-150 hover:border-[#FFFFFF] hover:bg-[#FFFFFF] active:scale-[0.98]"
                    >
                      Launch research
                    </Link>
                    <Link
                      href="/approvals"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      Approval queue
                    </Link>
                    <Link
                      href="/portfolio"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      Portfolio stress
                    </Link>
                    <Link
                      href="/issuers"
                      className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/75 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
                    >
                      Explore issuers
                    </Link>
                  </motion.div>
                </div>

                <div className="min-w-0 lg:col-span-6">
                  <BlueprintFrame
                    chapter={4}
                    caption="Blueprint 05 · Optimistic SHA-256 human approval gate"
                    tag="HUMAN IN LOOP"
                  />
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </MotionConfig>
  );
}
