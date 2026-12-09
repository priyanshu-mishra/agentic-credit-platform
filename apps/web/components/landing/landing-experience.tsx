"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "motion/react";
import { fmtTime } from "@/lib/format";
import type { RunRecord, RunStatus } from "@/lib/types";

const NetworkStage = dynamic(
  () => import("@/components/landing/network-stage").then((m) => m.NetworkStage),
  { ssr: false },
);

const EASE_OUT: readonly [number, number, number, number] = [0.32, 0.72, 0, 1];

const CHAPTERS = [
  { id: "chapter-01", num: "01", label: "Engine" },
  { id: "chapter-02", num: "02", label: "Fan-out" },
  { id: "chapter-03", num: "03", label: "Verifier" },
  { id: "chapter-04", num: "04", label: "Studio" },
  { id: "chapter-05", num: "05", label: "Gate" },
] as const;

const DISPLAY_STYLE: CSSProperties = {
  fontSize: "clamp(40px, 6vw, 88px)",
  lineHeight: 0.96,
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

export function LandingExperience({
  runs,
  apiOnline,
}: {
  runs: RunRecord[];
  apiOnline: boolean;
}) {
  const progressRef = useRef(0);
  const [activeChapter, setActiveChapter] = useState(0);
  const prefersReduced = useReducedMotion();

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
    el.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
  };

  const revealProps = prefersReduced
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.2 },
        transition: { duration: 0.22, ease: EASE_OUT },
      };

  return (
    <div className="relative w-full overflow-x-clip bg-[#050608] text-[#EDEAE3]">
      <NetworkStage progressRef={progressRef} />

      {/* Minimal fixed right-edge Chapter Rail (desktop) */}
      <nav
        aria-label="Landing chapters"
        className="fixed right-6 top-1/2 z-20 hidden -translate-y-1/2 flex-col items-end gap-3.5 lg:flex"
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

      {/* 5-Chapter Full-Bleed Editorial Scroll Sequence */}
      <div className="relative z-10">
        {/* CHAPTER 0: HERO */}
        <section
          id="chapter-01"
          aria-labelledby="ch-01-heading"
          className="flex min-h-[92vh] flex-col justify-end px-5 pb-14 pt-20 sm:px-8 sm:pb-20 lg:px-14 lg:pr-28"
        >
          <motion.div {...revealProps} className="max-w-4xl space-y-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#A8A69F]">
              01 / Deterministic Credit Research Workbench
            </p>
            <h2
              id="ch-01-heading"
              className="font-display max-w-[16ch] break-words font-semibold text-[#EDEAE3]"
              style={DISPLAY_STYLE}
            >
              Credit research that proves every number.
            </h2>
            <p className="max-w-lg text-[15px] leading-relaxed text-[#A8A69F] sm:text-base">
              Aegis pairs a filing-backed Python financial kernel with parallel multi-agent analysts.
              Every ratio, citation, and revision hash is verified deterministically before human sign-off.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/research"
                className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-5 py-2.5 text-[13px] font-medium text-[#050608] transition-[transform,background-color,border-color] duration-150 hover:border-[#FFFFFF] hover:bg-[#FFFFFF] active:scale-[0.98]"
              >
                Enter workbench
              </Link>
              <Link
                href="/harness"
                className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/70 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
              >
                Open harness
              </Link>
              <Link
                href="/rag"
                className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/70 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
              >
                Document RAG
              </Link>
            </div>
          </motion.div>
        </section>

        {/* CHAPTER 1: PARALLEL MULTI-AGENT ORCHESTRATION */}
        <section
          id="chapter-02"
          aria-labelledby="ch-02-heading"
          className="flex min-h-[92vh] flex-col justify-end px-5 pb-14 pt-20 sm:px-8 sm:pb-20 lg:px-14 lg:pr-28"
        >
          <motion.div {...revealProps} className="max-w-4xl space-y-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#A8A69F]">
              02 / Parallel Multi-Agent Orchestration
            </p>
            <h2
              id="ch-02-heading"
              className="font-display max-w-[16ch] break-words font-semibold text-[#EDEAE3]"
              style={DISPLAY_STYLE}
            >
              Four analysts. One cutoff. Zero leakage.
            </h2>
            <p className="max-w-lg text-[15px] leading-relaxed text-[#A8A69F] sm:text-base">
              LangGraph fans out concurrent issuer specialists under strict tool policy gates and
              point-in-time SEC/ESEF{" "}
              <span className="font-mono text-[13px] text-[#EDEAE3]">as-of</span> enforcement,
              blocking future filings and unverified proxy substitutions at the boundary.
            </p>

            {/* Hairline instrument readout strip (live run stats) */}
            <div
              aria-label="Live orchestration telemetry"
              className="mt-4 grid max-w-3xl grid-cols-2 divide-y divide-[#23272E] border-y border-[#23272E] bg-[#050608]/75 backdrop-blur-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0"
            >
              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  Total runs
                </div>
                <div className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#EDEAE3]">
                  {totalCount === null ? "—" : totalCount}
                </div>
              </div>
              <div className="px-4 py-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  {publishedCount !== null && publishedCount > 0 ? (
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#45E0BC]" />
                  ) : null}
                  <span>Published</span>
                </div>
                <div className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#EDEAE3]">
                  {publishedCount === null ? "—" : publishedCount}
                </div>
              </div>
              <div className="px-4 py-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  {waitingCount !== null && waitingCount > 0 ? (
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FFB020]" />
                  ) : null}
                  <span>Waiting approval</span>
                </div>
                <div className="mt-1.5 font-mono text-xl font-medium tabular-nums text-[#EDEAE3]">
                  {waitingCount === null ? "—" : waitingCount}
                </div>
              </div>
              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  Active model
                </div>
                <div
                  className="mt-1.5 truncate font-mono text-sm font-medium text-[#EDEAE3]"
                  title={latestModel ?? "API unreachable"}
                >
                  {latestModel ?? "—"}
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* CHAPTER 2: DETERMINISTIC VERIFICATION & REPAIR */}
        <section
          id="chapter-03"
          aria-labelledby="ch-03-heading"
          className="flex min-h-[92vh] flex-col justify-end px-5 pb-14 pt-20 sm:px-8 sm:pb-20 lg:px-14 lg:pr-28"
        >
          <motion.div {...revealProps} className="max-w-4xl space-y-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#A8A69F]">
              03 / Deterministic Verification &amp; Repair
            </p>
            <h2
              id="ch-03-heading"
              className="font-display max-w-[15ch] break-words font-semibold text-[#EDEAE3]"
              style={DISPLAY_STYLE}
            >
              LLMs draft. Python verifies.
            </h2>
            <p className="max-w-lg text-[15px] leading-relaxed text-[#A8A69F] sm:text-base">
              A 9-check deterministic verifier recomputes every cited metric in Python{" "}
              <span className="font-mono text-[13px] text-[#EDEAE3]">Decimal</span>, routes hard
              failures through bounded repair cycles, and binds the final report to an exact SHA-256{" "}
              <span className="font-mono text-[13px] text-[#EDEAE3]">revision_hash</span>.
            </p>

            {/* Hairline invariant strip */}
            <div
              aria-label="Verification invariants"
              className="mt-4 grid max-w-3xl grid-cols-2 divide-y divide-[#23272E] border-y border-[#23272E] bg-[#050608]/75 backdrop-blur-sm sm:grid-cols-4 sm:divide-x sm:divide-y-0"
            >
              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  Verifier suite
                </div>
                <div className="mt-1.5 font-mono text-sm font-medium tabular-nums text-[#EDEAE3]">
                  9 hard &amp; advisory
                </div>
              </div>
              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  Kernel arithmetic
                </div>
                <div className="mt-1.5 font-mono text-sm font-medium text-[#EDEAE3]">
                  Exact Decimal
                </div>
              </div>
              <div className="px-4 py-3.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#FFB020]" />
                  <span>Repair loop</span>
                </div>
                <div className="mt-1.5 font-mono text-sm font-medium text-[#EDEAE3]">
                  Bounded cycles
                </div>
              </div>
              <div className="px-4 py-3.5">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  Revision seal
                </div>
                <div className="mt-1.5 font-mono text-sm font-medium text-[#EDEAE3]">
                  SHA-256 rev_
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* CHAPTER 3: CUSTOM DOCUMENT RAG & SWARM HARNESS */}
        <section
          id="chapter-04"
          aria-labelledby="ch-04-heading"
          className="flex min-h-[92vh] flex-col justify-end px-5 pb-14 pt-20 sm:px-8 sm:pb-20 lg:px-14 lg:pr-28"
        >
          <motion.div {...revealProps} className="max-w-4xl space-y-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#A8A69F]">
              04 / Custom Document RAG &amp; Swarm Harness
            </p>
            <h2
              id="ch-04-heading"
              className="font-display max-w-[16ch] break-words font-semibold text-[#EDEAE3]"
              style={DISPLAY_STYLE}
            >
              Beyond filings. Built for PMs &amp; Data Scientists.
            </h2>
            <p className="max-w-lg text-[15px] leading-relaxed text-[#A8A69F] sm:text-base">
              Stress-test multi-issuer coverage in the Parallel Swarm Harness, index bespoke credit
              agreements and call transcripts in Document RAG, and inspect raw telemetry anywhere
              with Global Developer Mode.
            </p>

            {/* Hairline studio navigation strip */}
            <div className="mt-4 grid max-w-3xl grid-cols-1 divide-y divide-[#23272E] border-y border-[#23272E] bg-[#050608]/75 backdrop-blur-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <Link
                href="/harness"
                className="group block px-4 py-4 transition-colors duration-150 hover:bg-[#111317]/90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EDEAE3]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  <span>Swarm harness</span>
                  <span className="text-[#EDEAE3] transition-transform duration-150 group-hover:translate-x-0.5">
                    →
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-medium text-[#EDEAE3]">
                  Parallel issuer sweeps
                </div>
              </Link>

              <Link
                href="/rag"
                className="group block px-4 py-4 transition-colors duration-150 hover:bg-[#111317]/90 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EDEAE3]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  <span className="flex items-center gap-1.5">
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#6C9CFF]" />
                    Document RAG
                  </span>
                  <span className="text-[#EDEAE3] transition-transform duration-150 group-hover:translate-x-0.5">
                    →
                  </span>
                </div>
                <div className="mt-1.5 text-sm font-medium text-[#EDEAE3]">
                  Custom corpus studio
                </div>
              </Link>

              <div className="px-4 py-4">
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#8B929C]">
                  Developer mode
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-sm font-medium text-[#EDEAE3]">
                  <kbd className="rounded-[2px] border border-[#23272E] bg-[#111317] px-1.5 py-0.5 font-mono text-[11px] text-[#EDEAE3]">
                    Cmd+Shift+D
                  </kbd>
                  <span className="text-xs text-[#A8A69F]">Live trace overlay</span>
                </div>
              </div>
            </div>
          </motion.div>
        </section>

        {/* CHAPTER 4: CLOSE / HUMAN APPROVAL GATE */}
        <section
          id="chapter-05"
          aria-labelledby="ch-05-heading"
          className="flex min-h-[92vh] flex-col justify-end px-5 pb-20 pt-20 sm:px-8 sm:pb-24 lg:px-14 lg:pr-28"
        >
          <motion.div {...revealProps} className="max-w-4xl space-y-6">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#A8A69F]">
              05 / Fail-Closed Human Approval Gate
            </p>
            <h2
              id="ch-05-heading"
              className="font-display max-w-[15ch] break-words font-semibold text-[#EDEAE3]"
              style={DISPLAY_STYLE}
            >
              Your desk. Your sign-off.
            </h2>
            <p className="max-w-lg text-[15px] leading-relaxed text-[#A8A69F] sm:text-base">
              Nothing publishes automatically. Inspect every formula input, source filing, and
              verification cycle, then approve or reject the exact revision hash.
            </p>

            {/* Live recent runs hairline strip */}
            <div className="mt-4 max-w-3xl border-y border-[#23272E] bg-[#050608]/80 backdrop-blur-sm">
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

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/research"
                className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-5 py-2.5 text-[13px] font-medium text-[#050608] transition-[transform,background-color,border-color] duration-150 hover:border-[#FFFFFF] hover:bg-[#FFFFFF] active:scale-[0.98]"
              >
                Launch research
              </Link>
              <Link
                href="/issuers"
                className="inline-flex items-center justify-center rounded-[2px] border border-[#23272E] bg-[#050608]/70 px-4 py-2.5 text-[13px] font-medium text-[#EDEAE3] backdrop-blur-sm transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/50 hover:bg-[#111317] active:scale-[0.98]"
              >
                Explore issuers
              </Link>
            </div>
          </motion.div>
        </section>
      </div>
    </div>
  );
}
