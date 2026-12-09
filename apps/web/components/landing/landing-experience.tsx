"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, MotionConfig, motion, useScroll } from "motion/react";
import {
  ChapterBlueprint,
  type BlueprintChapter,
} from "@/components/landing/chapter-blueprints";
import type { StageNudge } from "@/components/landing/network-stage";
import { fmtTime } from "@/lib/format";
import type { RunRecord, RunStatus } from "@/lib/types";

const NetworkStage = dynamic(
  () => import("@/components/landing/network-stage").then((m) => m.NetworkStage),
  { ssr: false },
);

const EASE_OUT: readonly [number, number, number, number] = [0.32, 0.72, 0, 1];
const VIEWPORT_ONCE = { once: true, amount: 0.15 } as const;

const STAGE_NUDGES: readonly StageNudge[] = [
  { x: -0.45, y: 0.25, z: -0.3 },
  { x: 0.55, y: -0.18, z: -0.45 },
  { x: -0.5, y: -0.22, z: -0.5 },
  { x: 0.48, y: 0.3, z: -0.25 },
  { x: 0.0, y: 0.42, z: -0.4 },
] as const;

type ArchStep = {
  index: BlueprintChapter;
  num: string;
  tabLabel: string;
  eyebrow: string;
  title: string;
  explanation: string;
  exampleLabel: string;
  exampleText: string;
  specA: { label: string; value: string };
  specB: { label: string; value: string };
  blueprintCaption: string;
  blueprintTag: string;
};

const ARCH_STEPS: readonly ArchStep[] = [
  {
    index: 0,
    num: "01",
    tabLabel: "Official Filings",
    eyebrow: "STAGE 01 · DATA & DATE BOUNDARY",
    title: "Official company filings, locked to one cutoff date.",
    explanation:
      "Every run starts with verified corporate reports from SEC EDGAR and European ESEF filings. Before any AI agent reads a single line, Aegis locks the run to a point-in-time cutoff date so later earnings or news can never leak into the review.",
    exampleLabel: "Concrete example",
    exampleText:
      "If you evaluate UPS as of December 31, 2025, any filing published in 2026 is physically blocked at the tool boundary before an agent ever sees it.",
    specA: { label: "Math engine", value: "Python Decimal" },
    specB: { label: "Source records", value: "SEC & ESEF filings" },
    blueprintCaption: "Illustrative example: temporal cutoff gate and Python Decimal kernel",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 1,
    num: "02",
    tabLabel: "Parallel Fan-Out",
    eyebrow: "STAGE 02 · MULTI-AGENT ORCHESTRATION",
    title: "A planner dispatches isolated AI analysts in parallel.",
    explanation:
      "Instead of cramming three companies into one prompt, a planner fans out one dedicated analyst per company at the same time. Each analyst gathers debt, cash flow, and accounting footnotes through allowlisted tools, then sends structured inputs to Python for exact ratio math.",
    exampleLabel: "Concrete example",
    exampleText:
      "Comparing UPS, Vodafone, and Comcast launches three concurrent analyst branches under one cutoff date, keeping US-GAAP and IFRS figures cleanly separated.",
    specA: { label: "Orchestration", value: "LangGraph parallel fan-out" },
    specB: { label: "Tool access", value: "Strict allowlist only" },
    blueprintCaption: "Illustrative example: LangGraph parallel fan-out and policy gates",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 2,
    num: "03",
    tabLabel: "9-Check Verifier",
    eyebrow: "STAGE 03 · DETERMINISTIC AUDIT",
    title: "Nine Python checks verify every number before review.",
    explanation:
      "Before a draft memo ever reaches a human reader, nine deterministic Python checks recompute every cited ratio in exact Decimal arithmetic, confirm accounting basis disclosures, and verify that each claim points to a real filing passage.",
    exampleLabel: "Concrete example",
    exampleText:
      "If a draft omits a US-GAAP vs. IFRS note or mismatches a computed net-leverage ratio, Aegis runs a bounded repair loop (max 2 tries) or fails closed instead of publishing an error.",
    specA: { label: "Verification", value: "9 deterministic checks" },
    specB: { label: "Repair policy", value: "Bounded max 2, fail closed" },
    blueprintCaption: "Illustrative example: 9-check deterministic verifier and repair loop",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 3,
    num: "04",
    tabLabel: "Credit Workspaces",
    eyebrow: "STAGE 04 · SPECIALIZED DESKS",
    title: "Covenant extraction, stress testing, and EDGAR in one desk.",
    explanation:
      "Beyond peer memos, Aegis offers focused desks for daily credit work. Upload credit agreements for paragraph-cited covenant extraction, stress-test bond books with USD and EUR totals kept separate, or query live SEC filings directly.",
    exampleLabel: "Concrete example",
    exampleText:
      "Upload a bond indenture to Document RAG to pull change-of-control clauses with exact paragraph links, then model a +100 bps rate shock in Portfolio Stress.",
    specA: { label: "Document RAG", value: "Paragraph-level citations" },
    specB: { label: "Stress engine", value: "Separate USD & EUR totals" },
    blueprintCaption: "Illustrative example: Document RAG pipeline and concurrent harness",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 4,
    num: "05",
    tabLabel: "Human Sign-Off",
    eyebrow: "STAGE 05 · IMMUTABLE APPROVAL",
    title: "Nothing publishes without exact-revision human sign-off.",
    explanation:
      "Verified memos wait in the approval queue sealed with a SHA-256 revision hash. A portfolio manager inspects every calculation, formula input, and filing span before signing off. If the draft changes mid-review, publication stops with a 409 Conflict.",
    exampleLabel: "Concrete example",
    exampleText:
      "Every published credit memo records who approved it, when they approved it, and the exact cryptographic hash of the document they reviewed.",
    specA: { label: "Revision seal", value: "SHA-256 content hash" },
    specB: { label: "Stale draft guard", value: "409 Conflict fail-closed" },
    blueprintCaption: "Illustrative example: exact-revision SHA-256 human approval gate",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
] as const;

type WorkspaceCardSpec = {
  num: string;
  title: string;
  href: string;
  ctaLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  accentColor: string;
  description: string;
};

const WORKSPACE_CARDS: readonly WorkspaceCardSpec[] = [
  {
    num: "01",
    title: "Research Workbench",
    href: "/research",
    ctaLabel: "Launch Workbench",
    accentColor: "#2DD4BF",
    description:
      "Compare companies side by side and watch parallel AI analysts build a Python-verified credit memo in real time.",
  },
  {
    num: "02",
    title: "Multi-Agent Harness",
    href: "/harness",
    ctaLabel: "Open Harness",
    accentColor: "#38BDF8",
    description:
      "Dispatch concurrent batches of research runs and benchmark multi-agent teams against single-agent baselines.",
  },
  {
    num: "03",
    title: "Document RAG Studio",
    href: "/rag",
    ctaLabel: "Open RAG Studio",
    accentColor: "#38BDF8",
    description:
      "Upload credit agreements, memos, or call transcripts and extract covenant risks with exact paragraph citations.",
  },
  {
    num: "04",
    title: "Portfolio Risk & Stress",
    href: "/portfolio",
    ctaLabel: "Open Stress Desk",
    accentColor: "#2DD4BF",
    description:
      "Simulate interest-rate and credit-spread shocks across a bond book with USD and EUR totals kept strictly separate.",
  },
  {
    num: "05",
    title: "Issuers & SEC Discovery",
    href: "/issuers",
    ctaLabel: "Explore Companies",
    accentColor: "var(--bone)",
    description:
      "Inspect 8 covered companies with historical credit ratios, or search live SEC EDGAR filings for any US public company.",
  },
  {
    num: "06",
    title: "Approvals & Run Traces",
    href: "/approvals",
    ctaLabel: "Approval Queue",
    secondaryHref: "/traces",
    secondaryLabel: "Run Traces",
    accentColor: "#F59E0B",
    description:
      "Audit every agent step, verify exact SHA-256 report hashes, and approve verified memos before publication.",
  },
] as const;

const PARALLEL_ANALYSTS = [
  { ticker: "UPS", role: "US-GAAP", accent: "#38BDF8" },
  { ticker: "VOD", role: "IFRS", accent: "#34D399" },
  { ticker: "CMCSA", role: "US-GAAP", accent: "#F59E0B" },
] as const;

const HERO_DISPLAY_STYLE: CSSProperties = {
  fontSize: "clamp(34px, 5.2vw, 66px)",
  lineHeight: 1.03,
  letterSpacing: "-0.03em",
};

const SECTION_HEADING_STYLE: CSSProperties = {
  fontSize: "clamp(26px, 3.2vw, 42px)",
  lineHeight: 1.08,
  letterSpacing: "-0.025em",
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
      return "bg-[#38BDF8]";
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
  const stageNudgeRef = useRef<StageNudge>({ x: 0, y: 0, z: 0 });
  const [selectedStep, setSelectedStep] = useState<BlueprintChapter>(0);
  const { scrollYProgress } = useScroll();

  useEffect(() => {
    const syncScroll = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight,
      );
      const ratio = window.scrollY / maxScroll;
      progressRef.current = Math.max(0, Math.min(1, ratio));
    };

    syncScroll();
    window.addEventListener("scroll", syncScroll, { passive: true });
    window.addEventListener("resize", syncScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", syncScroll);
      window.removeEventListener("resize", syncScroll);
    };
  }, []);

  const handleSelectStep = (stepIndex: BlueprintChapter) => {
    setSelectedStep(stepIndex);
    const nudge = STAGE_NUDGES[stepIndex];
    stageNudgeRef.current = { x: nudge.x, y: nudge.y, z: nudge.z };
  };

  const totalCount = apiOnline ? runs.length : null;
  const publishedCount = apiOnline
    ? runs.filter((r) => r.status === "published").length
    : null;
  const latestModel = apiOnline
    ? (runs.find((r) => r.model && r.model.trim().length > 0)?.model ?? "Fixture kernel")
    : null;
  const recentRuns = runs.slice(0, 4);
  const activeStep = ARCH_STEPS[selectedStep];

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-testid="landing-product-stage"
        className="relative min-h-screen w-full overflow-x-clip bg-[#050608] pb-16 pt-14 text-[#EDEAE3]"
      >
        {/* Fixed 3D Morphing Particle Nebula Backdrop (handles theme-reactive vignette) */}
        <NetworkStage progressRef={progressRef} stageNudgeRef={stageNudgeRef} />

        {/* Continuous Scroll Progress Hairline under the fixed 52px navbar */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 right-0 top-[52px] z-20 h-[2px] bg-[rgba(237,234,227,0.12)]"
        >
          <motion.div
            className="h-full w-full origin-left bg-gradient-to-r from-[#2DD4BF] via-[#38BDF8] to-[#EDEAE3]"
            style={{ scaleX: scrollYProgress }}
          />
        </div>

        {/* Scrollable Product Landing Content */}
        <div className="relative z-10 mx-auto w-full max-w-[1240px] px-5 sm:px-8 md:px-10">
          {/* ==============================================================
              SECTION 1: CENTRAL HERO ELEMENT (Full-Viewport Above-the-Fold)
             ============================================================== */}
          <section
            aria-labelledby="landing-hero-heading"
            data-testid="landing-hero"
            className="flex min-h-[calc(100vh-4rem)] flex-col items-center justify-between py-8 text-center sm:py-12"
          >
            <div className="my-auto flex w-full max-w-[980px] flex-col items-center">
              {/* Top Eyebrow Pill */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, ease: EASE_OUT }}
                className="inline-flex max-w-full items-center gap-2 rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608]/88 px-3.5 py-1.5 backdrop-blur-xl"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.85)]"
                />
                <span className="truncate font-mono text-[10px] uppercase tracking-[0.16em] text-[#EDEAE3] sm:text-[11px]">
                  AEGIS v0.1.0 · MULTI-AGENT CREDIT INTELLIGENCE
                </span>
              </motion.div>

              {/* Editorial Display Headline (h2; navbar holds sole h1) */}
              <motion.h2
                id="landing-hero-heading"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.04, ease: EASE_OUT }}
                className="font-display mt-5 max-w-[20ch] break-words font-semibold text-[#EDEAE3]"
                style={HERO_DISPLAY_STYLE}
              >
                One question.{" "}
                <em className="font-normal italic text-[#2DD4BF]">Parallel</em> AI analysts. Zero
                invented math.
              </motion.h2>

              {/* Plain-English 2-Sentence Explanation */}
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.08, ease: EASE_OUT }}
                className="mt-4 max-w-[66ch] text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[17px]"
              >
                Aegis is a multi-agent research platform for analyzing company debt and financial
                health. Instead of relying on one chatbot, Aegis dispatches specialized AI agents
                in parallel over official SEC and ESEF filings while a deterministic Python engine
                handles every calculation.
              </motion.p>

              {/* Primary & Secondary CTAs */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.24, delay: 0.12, ease: EASE_OUT }}
                className="mt-7 flex flex-wrap items-center justify-center gap-3"
              >
                <Link
                  href="/research"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-5 py-2.5 text-[14px] font-medium text-[#050608] transition-[transform,background-color] duration-150 hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608] active:scale-[0.98]"
                >
                  Launch Research Run
                </Link>
                <Link
                  href="/harness"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#050608]/88 px-4 py-2.5 text-[14px] font-medium text-[#EDEAE3] backdrop-blur-xl transition-[transform,border-color,background-color] duration-150 hover:border-[#2DD4BF]/60 hover:bg-[#111317] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608] active:scale-[0.98]"
                >
                  Open Multi-Agent Harness
                </Link>
                <Link
                  href="/issuers"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#050608]/88 px-4 py-2.5 text-[14px] font-medium text-[#EDEAE3] backdrop-blur-xl transition-[transform,border-color,background-color] duration-150 hover:border-[#EDEAE3]/55 hover:bg-[#111317] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608] active:scale-[0.98]"
                >
                  Explore Companies
                </Link>
              </motion.div>

              {/* Hero Live Multi-Agent Orchestration Strip + Live Platform Counters */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25, delay: 0.16, ease: EASE_OUT }}
                aria-label="Multi-agent orchestration flow and live platform metrics"
                className="mt-8 w-full max-w-[940px] rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608]/88 text-left shadow-[0_24px_70px_rgba(0,0,0,0.68)] backdrop-blur-xl"
              >
                {/* Top half: Compact horizontal multi-agent fan-out diagram */}
                <div className="border-b border-[rgba(237,234,227,0.12)] px-4 py-3.5 sm:px-5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[#2DD4BF]">
                      LIVE ORCHESTRATION TOPOLOGY
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                      PARALLEL FAN-OUT · DETERMINISTIC VERIFICATION
                    </span>
                  </div>

                  <div className="flex flex-col items-stretch gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                    {/* Node 1: Planner */}
                    <div className="flex items-center gap-2 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#111317]/90 px-3 py-2">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full bg-[#EDEAE3]"
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-medium text-[#EDEAE3]">
                          Planner
                        </div>
                        <div className="font-mono text-[9.5px] text-[#8B929C]">
                          Cutoff + split
                        </div>
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className="hidden font-mono text-xs text-[#2DD4BF] lg:inline"
                    >
                      →
                    </span>

                    {/* Node 2: Parallel Analyst Fan-Out */}
                    <div className="grid flex-1 grid-cols-1 gap-2 rounded-[2px] border border-[#2DD4BF]/30 bg-[#111317]/75 p-2 sm:grid-cols-3">
                      {PARALLEL_ANALYSTS.map((analyst, idx) => (
                        <div
                          key={analyst.ticker}
                          className="flex items-center justify-between gap-2 rounded-[2px] border border-[rgba(237,234,227,0.12)] bg-[#050608]/90 px-2.5 py-1.5"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <motion.span
                              aria-hidden="true"
                              animate={{ opacity: [0.45, 1, 0.45] }}
                              transition={{
                                duration: 2.2,
                                delay: idx * 0.35,
                                repeat: Infinity,
                                ease: "easeInOut",
                              }}
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: analyst.accent }}
                            />
                            <span className="truncate font-mono text-[11px] font-semibold text-[#EDEAE3]">
                              {analyst.ticker}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-[9.5px] text-[#8B929C]">
                            {analyst.role}
                          </span>
                        </div>
                      ))}
                    </div>

                    <span
                      aria-hidden="true"
                      className="hidden font-mono text-xs text-[#2DD4BF] lg:inline"
                    >
                      →
                    </span>

                    {/* Node 3: 9-Check Python Verifier */}
                    <div className="flex items-center gap-2 rounded-[2px] border border-[#2DD4BF]/35 bg-[#111317]/90 px-3 py-2">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-medium text-[#EDEAE3]">
                          9-Check Python Verifier
                        </div>
                        <div className="font-mono text-[9.5px] text-[#2DD4BF]">
                          Exact Decimal audit
                        </div>
                      </div>
                    </div>

                    <span
                      aria-hidden="true"
                      className="hidden font-mono text-xs text-[#F59E0B] lg:inline"
                    >
                      →
                    </span>

                    {/* Node 4: Human Sign-Off */}
                    <div className="flex items-center gap-2 rounded-[2px] border border-[#F59E0B]/35 bg-[#111317]/90 px-3 py-2">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]"
                      />
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] font-medium text-[#EDEAE3]">
                          Human Sign-Off
                        </div>
                        <div className="font-mono text-[9.5px] text-[#F59E0B]">
                          SHA-256 seal
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bottom half: 4-cell live platform counters */}
                <div className="grid grid-cols-2 divide-y divide-[rgba(237,234,227,0.12)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="min-w-0 px-4 py-3">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                      Covered Companies
                    </div>
                    <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#EDEAE3]">
                      8
                    </div>
                  </div>
                  <div className="min-w-0 px-4 py-3">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                      Recorded Runs
                    </div>
                    <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#EDEAE3]">
                      {totalCount === null ? "n/a" : totalCount}
                    </div>
                  </div>
                  <div className="min-w-0 px-4 py-3">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                      Published
                    </div>
                    <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#2DD4BF]">
                      {publishedCount === null ? "n/a" : publishedCount}
                    </div>
                  </div>
                  <div className="min-w-0 px-4 py-3">
                    <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8B929C]">
                      Active Model
                    </div>
                    <div
                      className="mt-1 truncate font-mono text-sm font-medium leading-7 text-[#EDEAE3]"
                      title={latestModel ?? "API unreachable"}
                    >
                      {latestModel ?? "n/a"}
                    </div>
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Subtle Animated Scroll Indicator */}
            <motion.a
              href="#why-aegis"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.25, delay: 0.25, ease: EASE_OUT }}
              className="mt-6 inline-flex flex-col items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#8B929C] transition-colors hover:text-[#EDEAE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
            >
              <span>Scroll to explore</span>
              <motion.span
                aria-hidden="true"
                animate={{ y: [0, 5, 0] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                className="block h-5 w-[1px] bg-gradient-to-b from-[#2DD4BF] to-transparent"
              />
            </motion.a>
          </section>

          {/* ==============================================================
              SECTION 2: WHY MULTI-AGENT ORCHESTRATION + DETERMINISTIC PYTHON
             ============================================================== */}
          <motion.section
            id="why-aegis"
            aria-labelledby="why-aegis-heading"
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="max-w-[780px]">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]">
                MULTI-AGENT ORCHESTRATION
              </p>
              <h2
                id="why-aegis-heading"
                className="font-display mt-3 font-semibold text-[#EDEAE3]"
                style={SECTION_HEADING_STYLE}
              >
                Why a single chatbot fails on financial filings, and how an{" "}
                <em className="font-normal italic text-[#2DD4BF]">orchestrated agent team</em>{" "}
                solves it.
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[16px]">
                Evaluating corporate debt demands exact ratios, strict cutoff dates, and
                verifiable sources. One general prompt blurs companies together and guesses math in
                prose; a coordinated multi-agent system separates every step and proves every line.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Left Card: Single-Prompt Chatbot */}
              <div className="flex min-w-0 flex-col justify-between rounded-[2px] border border-[#F87171]/30 bg-[#050608]/88 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.14)] pb-4">
                    <h3 className="font-display text-xl font-semibold text-[#EDEAE3]">
                      Single-Prompt Chatbot
                    </h3>
                    <span className="rounded-[2px] border border-[#F87171]/40 bg-[#F87171]/12 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F87171]">
                      UNVERIFIED PROSE
                    </span>
                  </div>

                  <ul className="mt-5 space-y-4">
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F87171]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#EDEAE3]">
                          Mixes multiple companies in one crowded context
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Asking one prompt to compare US-GAAP and IFRS issuers causes lease
                          rules, currencies, and debt definitions to bleed across companies.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F87171]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#EDEAE3]">
                          Approximates financial ratios in free text
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Language models estimate division and rounding in prose, so leverage and
                          interest coverage drift silently from the official filings.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F87171]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#EDEAE3]">
                          Leaks future dates and hides source passages
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Without a hard date cutoff or click-through proof, reviewers cannot tell
                          when a fact was published or which filing page supports it.
                        </p>
                      </div>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Right Card: Aegis Multi-Agent System */}
              <div className="flex min-w-0 flex-col justify-between rounded-[2px] border border-[#2DD4BF]/35 bg-[#050608]/88 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.68)] backdrop-blur-xl sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.14)] pb-4">
                    <h3 className="font-display text-xl font-semibold text-[#EDEAE3]">
                      Aegis Multi-Agent System
                    </h3>
                    <span className="rounded-[2px] border border-[#2DD4BF]/40 bg-[#2DD4BF]/12 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#2DD4BF]">
                      ORCHESTRATED + PYTHON
                    </span>
                  </div>

                  <ul className="mt-5 space-y-4">
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#EDEAE3]">
                          Parallel isolation for every company
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          A planner fans out one dedicated analyst branch per issuer so US-GAAP
                          and IFRS filings stay cleanly isolated from start to finish.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#EDEAE3]">
                          Exact Python Decimal math and strict date cutoffs
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Every ratio runs in a deterministic Python engine under a locked
                          point-in-time boundary that blocks post-cutoff filings automatically.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#EDEAE3]">
                          Click-any-number filing provenance
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Click any figure in a generated memo to inspect the exact formula, raw
                          inputs, and verbatim excerpt from the underlying SEC or ESEF filing.
                        </p>
                      </div>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </motion.section>

          {/* ==============================================================
              SECTION 3: INTERACTIVE 5-STAGE ORCHESTRATION PIPELINE
             ============================================================== */}
          <motion.section
            id="how-it-works"
            aria-labelledby="how-it-works-heading"
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="max-w-[760px]">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]">
                ORCHESTRATION PIPELINE
              </p>
              <h2
                id="how-it-works-heading"
                className="font-display mt-3 font-semibold text-[#EDEAE3]"
                style={SECTION_HEADING_STYLE}
              >
                Five stages from raw filings to{" "}
                <em className="font-normal italic text-[#2DD4BF]">signed-off</em> memo.
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[16px]">
                Select any stage below to inspect how Aegis coordinates parallel AI analysts,
                deterministic Python checks, and human review in one auditable run.
              </p>
            </div>

            {/* Horizontal 5-Stage Pill Bar */}
            <div
              role="tablist"
              aria-label="Aegis five-stage orchestration pipeline"
              className="mt-7 flex flex-wrap items-center gap-2 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608]/88 p-2 backdrop-blur-xl"
            >
              {ARCH_STEPS.map((step) => {
                const isSelected = step.index === selectedStep;
                return (
                  <button
                    key={step.num}
                    type="button"
                    role="tab"
                    id={`arch-tab-${step.num}`}
                    aria-selected={isSelected}
                    aria-controls={`arch-panel-${step.num}`}
                    data-testid={`arch-step-${step.num}`}
                    onClick={() => handleSelectStep(step.index)}
                    className={`relative inline-flex items-center gap-2 rounded-[2px] px-3 py-2 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608] sm:px-3.5 sm:text-xs ${
                      isSelected
                        ? "font-semibold text-[#050608]"
                        : "text-[#C4C9D1] hover:bg-[#111317]/90 hover:text-[#EDEAE3]"
                    }`}
                  >
                    {isSelected ? (
                      <motion.span
                        layoutId="arch-step-pill"
                        aria-hidden="true"
                        transition={{ duration: 0.22, ease: EASE_OUT }}
                        className="absolute inset-0 rounded-[2px] bg-[#EDEAE3] shadow-[0_1px_14px_rgba(237,234,227,0.22)]"
                      />
                    ) : null}
                    <span className="relative z-10 inline-flex items-center gap-1.5">
                      <span className="tabular-nums opacity-80">{step.num}</span>
                      <span>{step.tabLabel}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 12-Column Synchronized Split Panel */}
            <div className="mt-5 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608]/88 shadow-[0_28px_80px_rgba(0,0,0,0.72)] backdrop-blur-xl">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeStep.num}
                  role="tabpanel"
                  id={`arch-panel-${activeStep.num}`}
                  aria-labelledby={`arch-tab-${activeStep.num}`}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: EASE_OUT }}
                  className="grid grid-cols-1 items-stretch divide-y divide-[rgba(237,234,227,0.14)] lg:grid-cols-12 lg:divide-x lg:divide-y-0"
                >
                  {/* Left: Plain-English Explanation + Concrete Example */}
                  <div className="flex min-w-0 flex-col justify-between p-6 sm:p-7 lg:col-span-5">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#2DD4BF]">
                        {activeStep.eyebrow}
                      </p>
                      <h3 className="font-display mt-2.5 text-2xl font-semibold leading-tight text-[#EDEAE3]">
                        {activeStep.title}
                      </h3>
                      <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD]">
                        {activeStep.explanation}
                      </p>

                      {/* Concrete Example Callout */}
                      <div className="mt-5 rounded-[2px] border border-[rgba(237,234,227,0.14)] bg-[#111317]/95 p-4">
                        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#2DD4BF]">
                          {activeStep.exampleLabel}
                        </div>
                        <p className="mt-1.5 text-[13.5px] leading-[1.6] text-[#D8D5CD]">
                          {activeStep.exampleText}
                        </p>
                      </div>
                    </div>

                    {/* 2-Cell Key Spec Strip */}
                    <div className="mt-6 grid grid-cols-2 divide-x divide-[rgba(237,234,227,0.14)] rounded-[2px] border border-[rgba(237,234,227,0.14)] bg-[#111317]/95">
                      <div className="min-w-0 px-3.5 py-3">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          {activeStep.specA.label}
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#EDEAE3]">
                          {activeStep.specA.value}
                        </div>
                      </div>
                      <div className="min-w-0 px-3.5 py-3">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8B929C]">
                          {activeStep.specB.label}
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#2DD4BF]">
                          {activeStep.specB.value}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right: Synchronized ChapterBlueprint SVG */}
                  <figure className="flex min-w-0 flex-col justify-between lg:col-span-7">
                    <div className="flex flex-1 items-center p-3 sm:p-4">
                      <ChapterBlueprint chapter={selectedStep} />
                    </div>
                    <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.14)] bg-[#050608]/92 px-4 py-2.5 font-mono text-[11px]">
                      <span className="text-[#D8D5CD]">{activeStep.blueprintCaption}</span>
                      <span className="rounded-[2px] border border-[#F59E0B]/40 bg-[#F59E0B]/12 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.12em] text-[#F59E0B]">
                        {activeStep.blueprintTag}
                      </span>
                    </figcaption>
                  </figure>
                </motion.div>
              </AnimatePresence>
            </div>
          </motion.section>

          {/* ==============================================================
              SECTION 4: EXPLORE THE PLATFORM (6-Card Workspace Showcase)
             ============================================================== */}
          <motion.section
            id="workspaces"
            aria-labelledby="workspaces-heading"
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="max-w-[760px]">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]">
                EXPLORE THE PLATFORM
              </p>
              <h2
                id="workspaces-heading"
                className="font-display mt-3 font-semibold text-[#EDEAE3]"
                style={SECTION_HEADING_STYLE}
              >
                Six workspaces for every step of{" "}
                <em className="font-normal italic text-[#2DD4BF]">credit analysis</em>.
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[16px]">
                Every workspace runs on the same deterministic filing and calculation layer. Open
                any desk below to run parallel comparisons, extract covenants, or audit signed
                memos.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {WORKSPACE_CARDS.map((card) => (
                <div
                  key={card.num}
                  className="group flex min-w-0 flex-col justify-between rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608]/88 p-5 shadow-[0_20px_56px_rgba(0,0,0,0.64)] backdrop-blur-xl transition-colors duration-150 hover:border-[rgba(237,234,227,0.34)] sm:p-6"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono text-[11px] font-medium tabular-nums"
                        style={{ color: card.accentColor }}
                      >
                        {card.num}
                      </span>
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: card.accentColor }}
                      />
                    </div>
                    <h3 className="font-display mt-3 text-lg font-semibold text-[#EDEAE3]">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.62] text-[#D8D5CD]">
                      {card.description}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[rgba(237,234,227,0.12)] pt-4">
                    <Link
                      href={card.href}
                      className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#2DD4BF] transition-colors hover:text-[#5EEAD4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
                    >
                      <span>{card.ctaLabel}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                    {card.secondaryHref && card.secondaryLabel ? (
                      <Link
                        href={card.secondaryHref}
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#D8D5CD] transition-colors hover:text-[#EDEAE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608]"
                      >
                        <span>{card.secondaryLabel}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </motion.section>

          {/* ==============================================================
              SECTION 5: LIVE WORKBENCH ACTIVITY & CLOSING CTA
             ============================================================== */}
          <motion.section
            id="recent-runs"
            aria-labelledby="recent-runs-heading"
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            {/* Live Recent Runs Table Card */}
            <div className="rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608]/88 shadow-[0_24px_70px_rgba(0,0,0,0.68)] backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(237,234,227,0.14)] px-5 py-4 sm:px-6">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#2DD4BF]">
                    LIVE WORKBENCH ACTIVITY
                  </p>
                  <h2
                    id="recent-runs-heading"
                    className="font-display mt-1 text-xl font-semibold text-[#EDEAE3]"
                  >
                    Recent research runs
                  </h2>
                </div>
                <Link
                  href="/traces"
                  className="font-mono text-xs text-[#2DD4BF] transition-colors hover:text-[#5EEAD4] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF]"
                >
                  Inspect all traces →
                </Link>
              </div>

              {!apiOnline ? (
                <div className="px-5 py-6 font-mono text-xs text-[#D8D5CD] sm:px-6">
                  API offline. Start the Aegis backend to view live runs and status updates.
                </div>
              ) : recentRuns.length === 0 ? (
                <div className="px-5 py-6 font-mono text-xs text-[#D8D5CD] sm:px-6">
                  No runs recorded yet. Launch a peer comparison from the Research Workbench.
                </div>
              ) : (
                <ul className="divide-y divide-[rgba(237,234,227,0.12)]">
                  {recentRuns.map((run) => (
                    <li key={run.run_id}>
                      <Link
                        href={`/research/${run.run_id}`}
                        className="flex flex-col justify-between gap-2 px-5 py-3.5 transition-colors hover:bg-[#111317]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF] sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#2DD4BF]">
                              {run.issuer_ids.join(" · ")}
                            </span>
                            <span className="truncate text-[14px] font-medium text-[#EDEAE3]">
                              {run.question}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-[#D8D5CD]">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full ${statusDotClass(run.status)}`}
                          />
                          <span>{statusLabel(run.status)}</span>
                          <span className="text-[#8B929C]">· {fmtTime(run.created_at)}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Closing CTA Panel */}
            <div className="mt-8 flex flex-col items-start justify-between gap-6 rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608]/90 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.72)] backdrop-blur-xl sm:p-8 lg:flex-row lg:items-center">
              <div className="max-w-[600px]">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#2DD4BF]">
                  GET STARTED
                </p>
                <h2 className="font-display mt-2 text-2xl font-semibold text-[#EDEAE3] sm:text-3xl">
                  Orchestrate your first{" "}
                  <em className="font-normal italic text-[#2DD4BF]">parallel</em> credit run.
                </h2>
                <p className="mt-2 text-[14px] leading-[1.65] text-[#D8D5CD] sm:text-[15px]">
                  Select peer companies, lock a point-in-time filing cutoff, and inspect every
                  Python-verified ratio before signing off on the memo.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/research"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[#EDEAE3] bg-[#EDEAE3] px-5 py-2.5 text-[14px] font-medium text-[#050608] transition-[transform,background-color] duration-150 hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608] active:scale-[0.98]"
                >
                  Launch Research Run
                </Link>
                <Link
                  href="/harness"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.24)] bg-[#111317] px-4 py-2.5 text-[14px] font-medium text-[#EDEAE3] transition-[transform,border-color,background-color] duration-150 hover:border-[#2DD4BF]/55 hover:bg-[#16191E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#050608] active:scale-[0.98]"
                >
                  Open Multi-Agent Harness
                </Link>
              </div>
            </div>
          </motion.section>
        </div>
      </div>
    </MotionConfig>
  );
}
