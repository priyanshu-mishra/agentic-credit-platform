"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, MotionConfig, motion, useScroll } from "motion/react";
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

const EASE_OUT: readonly [number, number, number, number] = [0.23, 1, 0.32, 1];
const VIEWPORT_ONCE = { once: true, amount: 0.15 } as const;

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
    title: "Official company filings, locked to a single date.",
    explanation:
      "Every run starts with verified corporate reports from SEC EDGAR and European ESEF filings. Before any AI agent reads a line, Aegis locks the run to a point-in-time cutoff date so future earnings or later news can never leak into the analysis.",
    exampleLabel: "Concrete example",
    exampleText:
      "If you ask Aegis to evaluate UPS as of December 31, 2025, any filing published in 2026 is blocked at the tool boundary before an agent ever sees it.",
    specA: { label: "Math engine", value: "Python Decimal" },
    specB: { label: "Source records", value: "SEC & ESEF filings" },
    blueprintCaption: "Illustrative example: temporal cutoff gate and Python Decimal kernel",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 1,
    num: "02",
    tabLabel: "Parallel Analysts",
    eyebrow: "STAGE 02 · CONCURRENT EXECUTION",
    title: "Isolated AI analysts research each company at once.",
    explanation:
      "When you compare multiple companies, a planner dispatches one isolated analyst per company in parallel. Each analyst gathers revenue, debt, cash flow, and accounting notes using only allowlisted tools, then hands structured inputs to Python for ratio calculations.",
    exampleLabel: "Concrete example",
    exampleText:
      "Comparing UPS, Vodafone, and Comcast runs three separate analyst branches simultaneously under one cutoff date, keeping US-GAAP and IFRS figures cleanly separated.",
    specA: { label: "Orchestration", value: "LangGraph parallel fan-out" },
    specB: { label: "Tool access", value: "Strict allowlist only" },
    blueprintCaption: "Illustrative example: LangGraph parallel fan-out and policy gates",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 2,
    num: "03",
    tabLabel: "9-Check Verifier",
    eyebrow: "STAGE 03 · AUTOMATED AUDIT",
    title: "Nine Python checks verify every number before review.",
    explanation:
      "Before a draft memo ever reaches a human reader, nine deterministic Python checks recompute every cited ratio in exact Decimal arithmetic, verify accounting basis disclosures, and confirm that each claim points to a real filing excerpt.",
    exampleLabel: "Concrete example",
    exampleText:
      "If a draft omits a US-GAAP vs. IFRS note or mismatches a computed net-leverage ratio, Aegis triggers a bounded repair loop (max 2 tries) or fails closed rather than publishing an error.",
    specA: { label: "Verification", value: "9 deterministic checks" },
    specB: { label: "Repair policy", value: "Bounded max 2, fail closed" },
    blueprintCaption: "Illustrative example: 9-check deterministic verifier and repair loop",
    blueprintTag: "ILLUSTRATIVE EXAMPLE",
  },
  {
    index: 3,
    num: "04",
    tabLabel: "Credit Studios",
    eyebrow: "STAGE 04 · SPECIALIZED WORKSPACES",
    title: "Covenant extraction, stress testing, and EDGAR in one desk.",
    explanation:
      "Beyond peer memos, Aegis includes focused tools for day-to-day credit work. Upload credit agreements for paragraph-cited covenant extraction, stress-test bond portfolios with USD and EUR books kept strictly separate, or search live SEC filings directly.",
    exampleLabel: "Concrete example",
    exampleText:
      "Upload a bond indenture to Document RAG to pull change-of-control clauses with exact paragraph links, then simulate a +100 bps rate shock in Portfolio Stress.",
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
      "Verified memos wait in the approval queue sealed with a SHA-256 revision hash. A portfolio manager inspects every calculation, formula input, and filing span before approving. If the draft changes mid-review, publication stops with a 409 Conflict.",
    exampleLabel: "Concrete example",
    exampleText:
      "Every published credit memo records who approved it, when they approved it, and the exact cryptographic hash of the document they inspected.",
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
    ctaLabel: "Open Workbench",
    accentColor: "#2DD4BF",
    description:
      "Compare companies side-by-side and watch parallel AI analysts build a verified credit memo in real time.",
  },
  {
    num: "02",
    title: "Multi-Agent Harness",
    href: "/harness",
    ctaLabel: "Open Harness",
    accentColor: "#6C9CFF",
    description:
      "Launch parallel batches of research runs and compare multi-agent vs. single-agent evaluation benchmarks.",
  },
  {
    num: "03",
    title: "Document RAG Studio",
    href: "/rag",
    ctaLabel: "Open RAG Studio",
    accentColor: "#6C9CFF",
    description:
      "Upload credit agreements, memos, or transcripts and extract covenant risks with exact paragraph citations.",
  },
  {
    num: "04",
    title: "Portfolio Risk & Stress",
    href: "/portfolio",
    ctaLabel: "Open Stress Desk",
    accentColor: "#2DD4BF",
    description:
      "Simulate interest-rate and credit-spread shocks on a bond book with USD and EUR totals kept separate.",
  },
  {
    num: "05",
    title: "Issuers & SEC Discovery",
    href: "/issuers",
    ctaLabel: "Explore Companies",
    accentColor: "#F5F2EB",
    description:
      "Inspect 8 covered companies with historical ratios, or search live SEC EDGAR filings for any public US company.",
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
      "Audit every agent step, verify exact SHA-256 report hashes, and approve memos before publication.",
  },
] as const;

const HERO_DISPLAY_STYLE: CSSProperties = {
  fontSize: "clamp(34px, 5vw, 64px)",
  lineHeight: 1.04,
  letterSpacing: "-0.03em",
  fontVariationSettings: '"wdth" 114',
};

const SECTION_HEADING_STYLE: CSSProperties = {
  fontSize: "clamp(26px, 3.2vw, 42px)",
  lineHeight: 1.08,
  letterSpacing: "-0.025em",
  fontVariationSettings: '"wdth" 112',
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

export function LandingExperience({
  runs,
  apiOnline,
}: {
  runs: RunRecord[];
  apiOnline: boolean;
}) {
  const progressRef = useRef(0);
  const [selectedStep, setSelectedStep] = useState<BlueprintChapter>(0);
  const { scrollYProgress } = useScroll();

  // Drive the fixed 3D nebula camera smoothly from continuous page scroll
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
        className="relative min-h-screen w-full overflow-x-clip bg-[#06080C] pb-16 pt-14 text-[#F5F2EB]"
      >
        {/* Fixed 3D Morphing Particle Nebula Backdrop */}
        <NetworkStage progressRef={progressRef} />

        {/* Subtle radial + vertical readability vignette over the 3D nebula */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[1]"
          style={{
            background:
              "radial-gradient(ellipse 88% 74% at 50% 40%, rgba(6,8,12,0.52) 0%, rgba(6,8,12,0.88) 100%), linear-gradient(180deg, rgba(6,8,12,0.38) 0%, rgba(6,8,12,0.22) 35%, rgba(6,8,12,0.72) 100%)",
          }}
        />

        {/* Continuous Scroll Progress Hairline under the fixed 52px navbar */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 right-0 top-[52px] z-20 h-[2px] bg-[rgba(237,234,227,0.1)]"
        >
          <motion.div
            className="h-full w-full origin-left bg-gradient-to-r from-[#2DD4BF] via-[#5EEAD4] to-[#F5F2EB]"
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
            className="flex min-h-[calc(100vh-4rem)] flex-col items-center justify-between py-10 text-center sm:py-14"
          >
            <div className="my-auto flex w-full max-w-[920px] flex-col items-center">
              {/* Top Status Pill */}
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: EASE_OUT }}
                className="inline-flex max-w-full items-center gap-2 rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#06080C]/88 px-3.5 py-1.5 backdrop-blur-xl"
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF] shadow-[0_0_8px_rgba(45,212,191,0.8)]"
                />
                <span className="truncate font-mono text-[10px] uppercase tracking-[0.16em] text-[#E2DFD7] sm:text-[11px]">
                  AEGIS v0.1.0 · MULTI-AGENT CREDIT RESEARCH PLATFORM
                </span>
              </motion.div>

              {/* Central Display Headline (h2; navbar holds sole h1) */}
              <motion.h2
                id="landing-hero-heading"
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, delay: 0.05, ease: EASE_OUT }}
                className="font-display mt-6 max-w-[19ch] break-words font-semibold text-[#F5F2EB]"
                style={HERO_DISPLAY_STYLE}
              >
                Analyze company debt with AI speed and Python certainty.
              </motion.h2>

              {/* Plain-English 2-Sentence Explanation */}
              <motion.p
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, delay: 0.1, ease: EASE_OUT }}
                className="mt-5 max-w-[66ch] text-[15px] leading-[1.7] text-[#E2DFD7] sm:text-[17px]"
              >
                Aegis is a research platform for evaluating corporate debt and financial health.
                Parallel AI agents read official company filings while a deterministic Python
                engine performs every calculation, so numbers are never guessed and every figure
                links back to its exact source.
              </motion.p>

              {/* Primary & Secondary CTAs */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.32, delay: 0.15, ease: EASE_OUT }}
                className="mt-8 flex flex-wrap items-center justify-center gap-3"
              >
                <Link
                  href="/research"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[#F5F2EB] bg-[#F5F2EB] px-5 py-2.5 text-[14px] font-medium text-[#06080C] transition-[transform,background-color] duration-150 hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                >
                  Open Research Workbench
                </Link>
                <Link
                  href="/issuers"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#06080C]/90 px-4 py-2.5 text-[14px] font-medium text-[#F5F2EB] backdrop-blur-xl transition-[transform,border-color,background-color] duration-150 hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                >
                  Explore Companies
                </Link>
                <Link
                  href="/portfolio"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.22)] bg-[#06080C]/90 px-4 py-2.5 text-[14px] font-medium text-[#F5F2EB] backdrop-blur-xl transition-[transform,border-color,background-color] duration-150 hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                >
                  Try Portfolio Stress
                </Link>
              </motion.div>

              {/* 4-Cell Live Platform Metrics Strip */}
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.34, delay: 0.2, ease: EASE_OUT }}
                aria-label="Live platform metrics"
                className="mt-10 grid w-full max-w-[820px] grid-cols-2 divide-y divide-[rgba(237,234,227,0.14)] rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#06080C]/90 text-left shadow-[0_24px_70px_rgba(0,0,0,0.72)] backdrop-blur-xl sm:grid-cols-4 sm:divide-x sm:divide-y-0"
              >
                <div className="min-w-0 px-4 py-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA2AC]">
                    Covered companies
                  </div>
                  <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#F5F2EB]">
                    8
                  </div>
                </div>
                <div className="min-w-0 px-4 py-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA2AC]">
                    Recorded runs
                  </div>
                  <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#F5F2EB]">
                    {totalCount === null ? "n/a" : totalCount}
                  </div>
                </div>
                <div className="min-w-0 px-4 py-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA2AC]">
                    Published memos
                  </div>
                  <div className="mt-1 font-mono text-lg font-medium tabular-nums text-[#2DD4BF]">
                    {publishedCount === null ? "n/a" : publishedCount}
                  </div>
                </div>
                <div className="min-w-0 px-4 py-3.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#9BA2AC]">
                    Active model
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-sm font-medium leading-7 text-[#F5F2EB]"
                    title={latestModel ?? "API unreachable"}
                  >
                    {latestModel ?? "n/a"}
                  </div>
                </div>
              </motion.div>
            </div>

            {/* Subtle Animated Scroll Indicator */}
            <motion.a
              href="#why-aegis"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.4, delay: 0.35, ease: EASE_OUT }}
              className="mt-8 inline-flex flex-col items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-[#9BA2AC] transition-colors hover:text-[#F5F2EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C]"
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
              SECTION 2: PLAIN-ENGLISH "WHY AEGIS EXISTS" (Problem vs Solution)
             ============================================================== */}
          <motion.section
            id="why-aegis"
            aria-labelledby="why-aegis-heading"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.36, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="max-w-[740px]">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]">
                WHY AEGIS EXISTS
              </p>
              <h2
                id="why-aegis-heading"
                className="font-display mt-3 font-semibold text-[#F5F2EB]"
                style={SECTION_HEADING_STYLE}
              >
                Why standard AI chatbots fail on financial documents
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[16px]">
                Lending money to a company requires exact numbers and verifiable dates. General
                chatbots write confident prose, but they are not built for audited financial math.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              {/* Left Card: Standard AI Chatbots (Muted Vermilion Accent) */}
              <div className="flex min-w-0 flex-col justify-between rounded-[2px] border border-[#F87171]/30 bg-[#06080C]/90 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.72)] backdrop-blur-xl sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.14)] pb-4">
                    <h3 className="font-display text-xl font-semibold text-[#F5F2EB]">
                      Standard AI Chatbots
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
                        <p className="text-[15px] font-medium text-[#F5F2EB]">
                          Guesses ratios in free text
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Language models approximate division and rounding in prose, causing debt
                          and coverage ratios to drift silently from the actual filings.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F87171]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#F5F2EB]">
                          Mixes up filing dates (future leakage)
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Without a hard date gate, chatbots blend later earnings or news into
                          historical reviews, invalidating point-in-time credit checks.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F87171]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#F5F2EB]">
                          No click-through proof
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          When a memo cites a leverage figure, reviewers have to hunt through
                          hundreds of pages manually to confirm where the number came from.
                        </p>
                      </div>
                    </li>
                  </ul>
                </div>
              </div>

              {/* Right Card: The Aegis Approach (Mint Accent) */}
              <div className="flex min-w-0 flex-col justify-between rounded-[2px] border border-[#2DD4BF]/35 bg-[#06080C]/90 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.72)] backdrop-blur-xl sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.14)] pb-4">
                    <h3 className="font-display text-xl font-semibold text-[#F5F2EB]">
                      The Aegis Approach
                    </h3>
                    <span className="rounded-[2px] border border-[#2DD4BF]/40 bg-[#2DD4BF]/12 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#2DD4BF]">
                      DETERMINISTIC ENGINE
                    </span>
                  </div>

                  <ul className="mt-5 space-y-4">
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#F5F2EB]">
                          Computes every metric in Python Decimal
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Every ratio is calculated in an isolated Python engine directly from
                          official SEC and ESEF filings, never approximated by an AI model.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#F5F2EB]">
                          Locks every query to a strict date cutoff
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Every data tool enforces a single point-in-time boundary, physically
                          blocking post-cutoff filings from entering the run.
                        </p>
                      </div>
                    </li>
                    <li className="flex gap-3">
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2DD4BF]"
                      />
                      <div className="min-w-0">
                        <p className="text-[15px] font-medium text-[#F5F2EB]">
                          Links every figure to its exact filing span and formula
                        </p>
                        <p className="mt-1 text-[14px] leading-[1.6] text-[#D8D5CD]">
                          Click any cited number in a memo to inspect the exact formula, raw inputs,
                          and verbatim passage from the underlying company report.
                        </p>
                      </div>
                    </li>
                  </ul>
                </div>
              </div>
            </div>
          </motion.section>

          {/* ==============================================================
              SECTION 3: INTERACTIVE "HOW AEGIS WORKS" 5-STEP EXPLORER
             ============================================================== */}
          <motion.section
            id="how-it-works"
            aria-labelledby="how-it-works-heading"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.36, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="max-w-[760px]">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]">
                HOW AEGIS WORKS
              </p>
              <h2
                id="how-it-works-heading"
                className="font-display mt-3 font-semibold text-[#F5F2EB]"
                style={SECTION_HEADING_STYLE}
              >
                Five stages from raw filings to signed-off memo
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[16px]">
                Select any stage below to see how Aegis coordinates AI agents, Python verification,
                and human review into one auditable workflow.
              </p>
            </div>

            {/* Horizontal 5-Step Pill Selector */}
            <div
              role="tablist"
              aria-label="Aegis five-stage architecture"
              className="mt-7 flex flex-wrap items-center gap-2 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#06080C]/90 p-2 backdrop-blur-xl"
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
                    onClick={() => setSelectedStep(step.index)}
                    className={`relative inline-flex items-center gap-2 rounded-[2px] px-3 py-2 font-mono text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] sm:px-3.5 sm:text-xs ${
                      isSelected
                        ? "font-semibold text-[#06080C]"
                        : "text-[#C4C9D1] hover:bg-[#141A24]/80 hover:text-[#F5F2EB]"
                    }`}
                  >
                    {isSelected ? (
                      <motion.span
                        layoutId="arch-step-pill"
                        aria-hidden="true"
                        transition={{ duration: 0.24, ease: EASE_OUT }}
                        className="absolute inset-0 rounded-[2px] bg-[#F5F2EB] shadow-[0_1px_14px_rgba(245,242,235,0.2)]"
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
            <div className="mt-5 rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#06080C]/90 shadow-[0_28px_80px_rgba(0,0,0,0.78)] backdrop-blur-xl">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeStep.num}
                  role="tabpanel"
                  id={`arch-panel-${activeStep.num}`}
                  aria-labelledby={`arch-tab-${activeStep.num}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.22, ease: EASE_OUT }}
                  className="grid grid-cols-1 items-stretch divide-y divide-[rgba(237,234,227,0.14)] lg:grid-cols-12 lg:divide-x lg:divide-y-0"
                >
                  {/* Left: Plain-English Explanation + Concrete Example */}
                  <div className="flex min-w-0 flex-col justify-between p-6 sm:p-7 lg:col-span-5">
                    <div>
                      <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#2DD4BF]">
                        {activeStep.eyebrow}
                      </p>
                      <h3 className="font-display mt-2.5 text-2xl font-semibold leading-tight text-[#F5F2EB]">
                        {activeStep.title}
                      </h3>
                      <p className="mt-3.5 text-[15px] leading-[1.68] text-[#E2DFD7]">
                        {activeStep.explanation}
                      </p>

                      {/* Concrete Example Callout */}
                      <div className="mt-5 rounded-[2px] border border-[rgba(237,234,227,0.14)] bg-[#0B0E14]/95 p-4">
                        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#2DD4BF]">
                          {activeStep.exampleLabel}
                        </div>
                        <p className="mt-1.5 text-[13.5px] leading-[1.6] text-[#D8D5CD]">
                          {activeStep.exampleText}
                        </p>
                      </div>
                    </div>

                    {/* 2-Cell Key Spec Strip */}
                    <div className="mt-6 grid grid-cols-2 divide-x divide-[rgba(237,234,227,0.14)] rounded-[2px] border border-[rgba(237,234,227,0.14)] bg-[#0B0E14]/95">
                      <div className="min-w-0 px-3.5 py-3">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA2AC]">
                          {activeStep.specA.label}
                        </div>
                        <div className="mt-1 truncate font-mono text-xs font-medium text-[#F5F2EB]">
                          {activeStep.specA.value}
                        </div>
                      </div>
                      <div className="min-w-0 px-3.5 py-3">
                        <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#9BA2AC]">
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
                    <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(237,234,227,0.14)] bg-[#06080C]/95 px-4 py-2.5 font-mono text-[11px]">
                      <span className="text-[#E2DFD7]">{activeStep.blueprintCaption}</span>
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
              SECTION 4: EXPLORE THE PLATFORM (6-Card Workspace Directory)
             ============================================================== */}
          <motion.section
            id="workspaces"
            aria-labelledby="workspaces-heading"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.36, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            <div className="max-w-[760px]">
              <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#2DD4BF]">
                EXPLORE THE PLATFORM
              </p>
              <h2
                id="workspaces-heading"
                className="font-display mt-3 font-semibold text-[#F5F2EB]"
                style={SECTION_HEADING_STYLE}
              >
                Six workspaces for every step of credit analysis
              </h2>
              <p className="mt-3.5 text-[15px] leading-[1.68] text-[#D8D5CD] sm:text-[16px]">
                Every workspace runs on the same deterministic data layer. Pick a desk below to
                explore live filings, run comparisons, or audit completed memos.
              </p>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {WORKSPACE_CARDS.map((card) => (
                <div
                  key={card.num}
                  className="group flex min-w-0 flex-col justify-between rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#06080C]/90 p-5 shadow-[0_20px_56px_rgba(0,0,0,0.68)] backdrop-blur-xl transition-colors duration-150 hover:border-[rgba(237,234,227,0.34)] sm:p-6"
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
                    <h3 className="font-display mt-3 text-lg font-semibold text-[#F5F2EB]">
                      {card.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[1.62] text-[#D8D5CD]">
                      {card.description}
                    </p>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[rgba(237,234,227,0.12)] pt-4">
                    <Link
                      href={card.href}
                      className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#2DD4BF] transition-colors hover:text-[#5EEAD4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C]"
                    >
                      <span>{card.ctaLabel}</span>
                      <span aria-hidden="true">→</span>
                    </Link>
                    {card.secondaryHref && card.secondaryLabel ? (
                      <Link
                        href={card.secondaryHref}
                        className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-[#E2DFD7] transition-colors hover:text-[#F5F2EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C]"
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
              SECTION 5: LIVE RECENT RUNS & BOTTOM CTA FOOTER
             ============================================================== */}
          <motion.section
            id="recent-runs"
            aria-labelledby="recent-runs-heading"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.36, ease: EASE_OUT }}
            className="scroll-mt-20 py-16 sm:py-24"
          >
            {/* Live Recent Runs Table Card */}
            <div className="rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#06080C]/90 shadow-[0_24px_70px_rgba(0,0,0,0.72)] backdrop-blur-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(237,234,227,0.14)] px-5 py-4 sm:px-6">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#2DD4BF]">
                    LIVE WORKBENCH ACTIVITY
                  </p>
                  <h2
                    id="recent-runs-heading"
                    className="font-display mt-1 text-xl font-semibold text-[#F5F2EB]"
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
                        className="flex flex-col justify-between gap-2 px-5 py-3.5 transition-colors hover:bg-[#141A24]/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2DD4BF] sm:flex-row sm:items-center sm:gap-4 sm:px-6"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#2DD4BF]">
                              {run.issuer_ids.join(" · ")}
                            </span>
                            <span className="truncate text-[14px] font-medium text-[#F5F2EB]">
                              {run.question}
                            </span>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums text-[#E2DFD7]">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 rounded-full ${statusDotClass(run.status)}`}
                          />
                          <span>{statusLabel(run.status)}</span>
                          <span className="text-[#9BA2AC]">· {fmtTime(run.created_at)}</span>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Bottom CTA Footer Card */}
            <div className="mt-8 flex flex-col items-start justify-between gap-6 rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#06080C]/92 p-6 shadow-[0_28px_80px_rgba(0,0,0,0.78)] backdrop-blur-xl sm:p-8 lg:flex-row lg:items-center">
              <div className="max-w-[600px]">
                <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#2DD4BF]">
                  GET STARTED
                </p>
                <h2 className="font-display mt-2 text-2xl font-semibold text-[#F5F2EB] sm:text-3xl">
                  Run your first verified credit comparison.
                </h2>
                <p className="mt-2 text-[14px] leading-[1.65] text-[#D8D5CD] sm:text-[15px]">
                  Select peer companies, lock a point-in-time filing date, and inspect every
                  Python-verified ratio before signing off on the memo.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/research"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[#F5F2EB] bg-[#F5F2EB] px-5 py-2.5 text-[14px] font-medium text-[#06080C] transition-[transform,background-color] duration-150 hover:bg-[#FFFFFF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                >
                  Start a Research Run
                </Link>
                <Link
                  href="/approvals"
                  className="inline-flex items-center justify-center rounded-[2px] border border-[rgba(237,234,227,0.24)] bg-[#0B0E14] px-4 py-2.5 text-[14px] font-medium text-[#F5F2EB] transition-[transform,border-color,background-color] duration-150 hover:border-[#F5F2EB]/55 hover:bg-[#141A24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#06080C] active:scale-[0.98]"
                >
                  View Approval Queue
                </Link>
              </div>
            </div>
          </motion.section>
        </div>
      </div>
    </MotionConfig>
  );
}
