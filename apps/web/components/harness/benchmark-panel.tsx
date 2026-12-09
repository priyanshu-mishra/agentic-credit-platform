"use client";
// Paired Architecture Benchmarks panel: Multi-Agent Parallel vs Single-Agent Baseline.
// Dynamic tree-shaken ECharts canvas chart; zero external fonts or network calls.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { FadeIn, StatusPulse } from "@/components/ui/motion-primitives";
import { DEFAULT_AS_OF, fmtTime } from "@/lib/format";
import type { Issuer } from "@/lib/types";
import { cn } from "@/lib/utils";

type EChartsInstance = {
  setOption: (option: Record<string, unknown>, opts?: { notMerge?: boolean }) => void;
  dispose: () => void;
  resize: () => void;
};

type EChartsCoreModule = {
  use: (extensions: unknown[]) => void;
  init: (el: HTMLElement) => EChartsInstance;
};

export type ArchitectureMetrics = {
  latencyMs: number | null;
  totalTokens: number | null;
  modelCalls: number | null;
  checksPassed: number | null;
  checksTotal: number | null;
  verificationPassed: boolean;
  passRatePct: number | null;
};

export type BenchmarkTrial = {
  benchmarkId: string;
  issuerIds: string[];
  question: string;
  asOf: string;
  createdAt: string;
  multiAgent: ArchitectureMetrics;
  singleAgent: ArchitectureMetrics;
  latencyDeltaMs: number | null;
  latencyDeltaPct: number | null;
  tokenDelta: number | null;
  tokenDeltaPct: number | null;
  verdict: string;
  simulated: boolean;
  disclaimer: string | null;
};

type ComparisonSnapshot = {
  label: string;
  multi: {
    latencyMs: number | null;
    totalTokens: number | null;
    passRatePct: number | null;
  };
  single: {
    latencyMs: number | null;
    totalTokens: number | null;
    passRatePct: number | null;
  };
};

const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const MINT = "#45E0BC";
const MUTED_BONE = "#A8A69F";
const DEFAULT_QUESTION =
  "Compare gross leverage, net leverage, interest coverage, and liquidity headroom across the selected peer cohort with deterministic calculation provenance.";

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function optNumVal(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function strVal(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function parseArchMetrics(raw: unknown): ArchitectureMetrics {
  const r = isRecord(raw) ? raw : {};
  const latencyMs = optNumVal(r.wall_ms ?? r.latency_ms ?? r.duration_ms ?? r.elapsed_ms);
  const totalTokens = optNumVal(r.total_tokens ?? r.tokens);
  const modelCalls = optNumVal(r.model_calls ?? r.calls);
  const checksPassed = optNumVal(r.checks_passed ?? r.passed_checks);
  const checksFailed = optNumVal(r.checks_failed ?? r.failed_checks);
  const checksTotal =
    optNumVal(r.checks_total ?? r.total_checks) ??
    (checksPassed !== null && checksFailed !== null ? checksPassed + checksFailed : null);
  const verificationPassed =
    typeof r.verification_passed === "boolean"
      ? r.verification_passed
      : typeof r.passed === "boolean"
        ? r.passed
        : checksTotal !== null && checksTotal > 0 && checksPassed !== null
          ? checksPassed === checksTotal
          : false;
  const rawRate = optNumVal(r.verification_pass_rate_pct ?? r.pass_rate_pct ?? r.pass_rate);
  let passRatePct: number | null = null;
  if (rawRate !== null) {
    passRatePct = rawRate <= 1 && rawRate > 0 && checksTotal !== null && checksTotal > 0 ? rawRate * 100 : rawRate;
  } else if (checksTotal !== null && checksTotal > 0 && checksPassed !== null) {
    passRatePct = (checksPassed / checksTotal) * 100;
  }

  return {
    latencyMs,
    totalTokens,
    modelCalls,
    checksPassed,
    checksTotal,
    verificationPassed,
    passRatePct:
      passRatePct !== null ? Math.max(0, Math.min(100, Number(passRatePct.toFixed(1)))) : null,
  };
}

function parseTrial(raw: unknown, index: number): BenchmarkTrial | null {
  if (!isRecord(raw)) return null;
  const multiRaw = raw.multi_agent ?? raw.multi_agent_parallel ?? raw.parallel;
  const singleRaw = raw.single_agent ?? raw.single_agent_baseline ?? raw.baseline;
  if (!isRecord(multiRaw) && !isRecord(singleRaw)) return null;

  const multiAgent = parseArchMetrics(multiRaw);
  const singleAgent = parseArchMetrics(singleRaw);
  const deltas = isRecord(raw.deltas) ? raw.deltas : {};

  const latencyDeltaMs =
    optNumVal(deltas.latency_delta_ms ?? raw.latency_delta_ms ?? raw.latency_diff_ms) ??
    (multiAgent.latencyMs !== null && singleAgent.latencyMs !== null
      ? multiAgent.latencyMs - singleAgent.latencyMs
      : null);
  const latencyDeltaPct =
    optNumVal(deltas.latency_delta_pct ?? raw.latency_delta_pct) ??
    (multiAgent.latencyMs !== null && singleAgent.latencyMs !== null && singleAgent.latencyMs > 0
      ? Number((((multiAgent.latencyMs - singleAgent.latencyMs) / singleAgent.latencyMs) * 100).toFixed(1))
      : null);

  const tokenDelta =
    optNumVal(deltas.token_delta ?? raw.token_delta ?? raw.tokens_delta) ??
    (multiAgent.totalTokens !== null && singleAgent.totalTokens !== null
      ? multiAgent.totalTokens - singleAgent.totalTokens
      : null);
  const tokenDeltaPct =
    optNumVal(deltas.token_delta_pct ?? raw.token_delta_pct) ??
    (multiAgent.totalTokens !== null && singleAgent.totalTokens !== null && singleAgent.totalTokens > 0
      ? Number((((multiAgent.totalTokens - singleAgent.totalTokens) / singleAgent.totalTokens) * 100).toFixed(1))
      : null);

  const issuerIds = Array.isArray(raw.issuer_ids)
    ? raw.issuer_ids.filter((x): x is string => typeof x === "string")
    : [];

  return {
    benchmarkId: strVal(raw.benchmark_id ?? raw.trial_id ?? raw.id, `bmk_${index + 1}`),
    issuerIds,
    question: strVal(raw.question, ""),
    asOf: strVal(raw.as_of, DEFAULT_AS_OF),
    createdAt: strVal(raw.created_at ?? raw.timestamp, ""),
    multiAgent,
    singleAgent,
    latencyDeltaMs,
    latencyDeltaPct,
    tokenDelta,
    tokenDeltaPct,
    verdict: strVal(raw.verdict ?? raw.summary_verdict, "completed"),
    simulated: raw.simulated === true,
    disclaimer: typeof raw.disclaimer === "string" && raw.disclaimer.trim() ? raw.disclaimer : null,
  };
}

function parseTrialList(payload: unknown): BenchmarkTrial[] {
  const arr = Array.isArray(payload)
    ? payload
    : isRecord(payload)
      ? (payload.benchmarks ?? payload.trials ?? payload.items ?? [])
      : [];
  if (!Array.isArray(arr)) return [];
  const out: BenchmarkTrial[] = [];
  for (let i = 0; i < arr.length; i += 1) {
    const parsed = parseTrial(arr[i], i);
    if (parsed) out.push(parsed);
  }
  return out;
}

function parseSingleTrialResponse(payload: unknown): BenchmarkTrial | null {
  if (!isRecord(payload)) return null;
  const candidate = payload.benchmark ?? payload.trial ?? payload;
  return parseTrial(candidate, 0);
}

function extractApiErrorMessage(payload: unknown, fallback: string): string {
  if (isRecord(payload)) {
    const msg = strVal(payload.message ?? payload.detail);
    const code = strVal(payload.code);
    if (msg && code) return `${msg} (${code})`;
    if (msg) return msg;
  }
  return fallback;
}

function formatMs(ms: number | null): string {
  if (ms === null) return "n/a";
  return `${Math.round(ms).toLocaleString("en-US")} ms`;
}

function formatSignedDelta(value: number | null, unit: string, pct: number | null): string {
  if (value === null) return "n/a";
  const sign = value > 0 ? "+" : "";
  const formatted = `${sign}${Math.round(value).toLocaleString("en-US")} ${unit}`;
  if (pct === null) return formatted;
  const pctSign = pct > 0 ? "+" : "";
  return `${formatted} (${pctSign}${pct.toFixed(1)}%)`;
}

function meanOrNull(values: Array<number | null>): number | null {
  const valid = values.filter((v): v is number => v !== null);
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function formatVerdictLabel(verdict: string): string {
  return verdict.replace(/_/g, " ");
}

function verdictTone(verdict: string): string {
  const lower = verdict.toLowerCase();
  if (
    lower.includes("multi") ||
    lower.includes("faster") ||
    lower.includes("win") ||
    lower.includes("preferred")
  ) {
    return "border-[#45E0BC]/40 bg-[#45E0BC]/10 text-[#45E0BC]";
  }
  if (lower.includes("fail") || lower.includes("regress") || lower.includes("error")) {
    return "border-[#FF5A45]/40 bg-[#FF5A45]/10 text-[#FF5A45]";
  }
  if (lower.includes("tradeoff") || lower.includes("mixed") || lower.includes("warn")) {
    return "border-[#FFB020]/40 bg-[#FFB020]/10 text-[#FFB020]";
  }
  return "border-[rgba(237,234,227,0.2)] bg-[#050608] text-[#A8A69F]";
}

function buildComparisonChartOption(snapshot: ComparisonSnapshot | null): Record<string, unknown> {
  const multiLatency = snapshot && snapshot.multi.latencyMs !== null ? Math.round(snapshot.multi.latencyMs) : null;
  const singleLatency = snapshot && snapshot.single.latencyMs !== null ? Math.round(snapshot.single.latencyMs) : null;
  const multiTokens = snapshot && snapshot.multi.totalTokens !== null ? Math.round(snapshot.multi.totalTokens) : null;
  const singleTokens = snapshot && snapshot.single.totalTokens !== null ? Math.round(snapshot.single.totalTokens) : null;
  const multiPass = snapshot && snapshot.multi.passRatePct !== null ? Number(snapshot.multi.passRatePct.toFixed(1)) : null;
  const singlePass = snapshot && snapshot.single.passRatePct !== null ? Number(snapshot.single.passRatePct.toFixed(1)) : null;

  return {
    animation: false,
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "#0A0C10",
      borderColor: "rgba(237,234,227,0.18)",
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: "#EDEAE3", fontSize: 12, fontFamily: MONO_FONT },
    },
    legend: {
      top: 0,
      left: 0,
      icon: "rect",
      itemWidth: 10,
      itemHeight: 8,
      itemGap: 18,
      textStyle: { color: "#A8A69F", fontSize: 11, fontFamily: MONO_FONT },
      data: ["Multi-Agent Parallel", "Single-Agent Baseline"],
    },
    grid: [
      { left: "6%", width: "24%", top: 52, bottom: 30 },
      { left: "39%", width: "24%", top: 52, bottom: 30 },
      { left: "72%", width: "24%", top: 52, bottom: 30 },
    ],
    xAxis: [
      {
        type: "category",
        gridIndex: 0,
        data: ["Latency (ms)"],
        axisLine: { lineStyle: { color: "rgba(237,234,227,0.14)" } },
        axisTick: { show: false },
        axisLabel: { color: "#EDEAE3", fontSize: 11, fontFamily: MONO_FONT, margin: 10 },
      },
      {
        type: "category",
        gridIndex: 1,
        data: ["Total Tokens"],
        axisLine: { lineStyle: { color: "rgba(237,234,227,0.14)" } },
        axisTick: { show: false },
        axisLabel: { color: "#EDEAE3", fontSize: 11, fontFamily: MONO_FONT, margin: 10 },
      },
      {
        type: "category",
        gridIndex: 2,
        data: ["Verification Pass (%)"],
        axisLine: { lineStyle: { color: "rgba(237,234,227,0.14)" } },
        axisTick: { show: false },
        axisLabel: { color: "#EDEAE3", fontSize: 11, fontFamily: MONO_FONT, margin: 10 },
      },
    ],
    yAxis: [
      {
        type: "value",
        gridIndex: 0,
        name: "ms",
        nameTextStyle: { color: "#8C8A84", fontSize: 10, fontFamily: MONO_FONT },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "rgba(237,234,227,0.08)" } },
        axisLabel: { color: "#8C8A84", fontSize: 10, fontFamily: MONO_FONT },
      },
      {
        type: "value",
        gridIndex: 1,
        name: "tok",
        nameTextStyle: { color: "#8C8A84", fontSize: 10, fontFamily: MONO_FONT },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "rgba(237,234,227,0.08)" } },
        axisLabel: { color: "#8C8A84", fontSize: 10, fontFamily: MONO_FONT },
      },
      {
        type: "value",
        gridIndex: 2,
        name: "%",
        min: 0,
        max: 100,
        nameTextStyle: { color: "#8C8A84", fontSize: 10, fontFamily: MONO_FONT },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "rgba(237,234,227,0.08)" } },
        axisLabel: { color: "#8C8A84", fontSize: 10, fontFamily: MONO_FONT },
      },
    ],
    series: [
      {
        name: "Multi-Agent Parallel",
        type: "bar",
        xAxisIndex: 0,
        yAxisIndex: 0,
        barMaxWidth: 28,
        barGap: "24%",
        itemStyle: { color: MINT, borderRadius: [2, 2, 0, 0] },
        data: [multiLatency],
      },
      {
        name: "Single-Agent Baseline",
        type: "bar",
        xAxisIndex: 0,
        yAxisIndex: 0,
        barMaxWidth: 28,
        itemStyle: { color: MUTED_BONE, borderRadius: [2, 2, 0, 0] },
        data: [singleLatency],
      },
      {
        name: "Multi-Agent Parallel",
        type: "bar",
        xAxisIndex: 1,
        yAxisIndex: 1,
        barMaxWidth: 28,
        barGap: "24%",
        itemStyle: { color: MINT, borderRadius: [2, 2, 0, 0] },
        data: [multiTokens],
      },
      {
        name: "Single-Agent Baseline",
        type: "bar",
        xAxisIndex: 1,
        yAxisIndex: 1,
        barMaxWidth: 28,
        itemStyle: { color: MUTED_BONE, borderRadius: [2, 2, 0, 0] },
        data: [singleTokens],
      },
      {
        name: "Multi-Agent Parallel",
        type: "bar",
        xAxisIndex: 2,
        yAxisIndex: 2,
        barMaxWidth: 28,
        barGap: "24%",
        itemStyle: { color: MINT, borderRadius: [2, 2, 0, 0] },
        data: [multiPass],
      },
      {
        name: "Single-Agent Baseline",
        type: "bar",
        xAxisIndex: 2,
        yAxisIndex: 2,
        barMaxWidth: 28,
        itemStyle: { color: MUTED_BONE, borderRadius: [2, 2, 0, 0] },
        data: [singlePass],
      },
    ],
  };
}

export function BenchmarkPanel({ issuers }: { issuers: Issuer[] }) {
  const availableIssuerIds = useMemo(
    () => (issuers.length > 0 ? issuers.map((i) => i.issuer_id) : ["UPS", "VOD", "CMCSA"]),
    [issuers],
  );

  const [selectedIssuers, setSelectedIssuers] = useState<string[]>(() =>
    availableIssuerIds.slice(0, Math.min(3, availableIssuerIds.length)),
  );
  const [question, setQuestion] = useState<string>(DEFAULT_QUESTION);
  const [trials, setTrials] = useState<BenchmarkTrial[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [running, setRunning] = useState<boolean>(false);
  const [runFeedback, setRunFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [selectedTrialId, setSelectedTrialId] = useState<string | null>(null);

  const chartEl = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<EChartsInstance | null>(null);
  const [chartState, setChartState] = useState<"loading" | "ready" | "failed">("loading");

  const fetchBenchmarks = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/evals/benchmarks", { cache: "no-store" });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setLoadError(extractApiErrorMessage(body, `Failed to load benchmarks (HTTP ${res.status})`));
        return;
      }
      setTrials(parseTrialList(body));
      setLoadError(null);
    } catch {
      setLoadError("Unable to reach /api/evals/benchmarks");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/evals/benchmarks", { cache: "no-store" });
        const body: unknown = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          setLoadError(
            extractApiErrorMessage(body, `Failed to load benchmarks (HTTP ${res.status})`),
          );
          return;
        }
        setTrials(parseTrialList(body));
        setLoadError(null);
      } catch {
        if (!cancelled) {
          setLoadError("Unable to reach /api/evals/benchmarks");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const comparisonSnapshot = useMemo<ComparisonSnapshot | null>(() => {
    if (trials.length === 0) return null;
    if (selectedTrialId) {
      const found = trials.find((t) => t.benchmarkId === selectedTrialId);
      if (found) {
        return {
          label: `Trial ${found.benchmarkId.slice(0, 12)} (${found.issuerIds.join(" · ")})`,
          multi: {
            latencyMs: found.multiAgent.latencyMs,
            totalTokens: found.multiAgent.totalTokens,
            passRatePct: found.multiAgent.passRatePct,
          },
          single: {
            latencyMs: found.singleAgent.latencyMs,
            totalTokens: found.singleAgent.totalTokens,
            passRatePct: found.singleAgent.passRatePct,
          },
        };
      }
    }
    const n = trials.length;
    return {
      label: n === 1 ? `Latest trial (${trials[0].benchmarkId.slice(0, 12)})` : `Mean across ${n} paired trials`,
      multi: {
        latencyMs: meanOrNull(trials.map((t) => t.multiAgent.latencyMs)),
        totalTokens: meanOrNull(trials.map((t) => t.multiAgent.totalTokens)),
        passRatePct: meanOrNull(trials.map((t) => t.multiAgent.passRatePct)),
      },
      single: {
        latencyMs: meanOrNull(trials.map((t) => t.singleAgent.latencyMs)),
        totalTokens: meanOrNull(trials.map((t) => t.singleAgent.totalTokens)),
        passRatePct: meanOrNull(trials.map((t) => t.singleAgent.passRatePct)),
      },
    };
  }, [trials, selectedTrialId]);

  useEffect(() => {
    let gone = false;
    const onResize = () => {
      chartInstance.current?.resize();
    };

    (async () => {
      try {
        const [core, charts, comps, rend] = await Promise.all([
          import("echarts/core"),
          import("echarts/charts"),
          import("echarts/components"),
          import("echarts/renderers"),
        ]);
        if (gone || !chartEl.current) return;

        const typedCore = core as unknown as EChartsCoreModule;
        typedCore.use([
          charts.BarChart,
          comps.GridComponent,
          comps.TooltipComponent,
          comps.LegendComponent,
          rend.CanvasRenderer,
        ]);

        const instance = typedCore.init(chartEl.current);
        chartInstance.current = instance;
        instance.setOption(buildComparisonChartOption(comparisonSnapshot), { notMerge: true });
        window.addEventListener("resize", onResize);
        setChartState("ready");
      } catch {
        if (!gone) setChartState("failed");
      }
    })();

    return () => {
      gone = true;
      window.removeEventListener("resize", onResize);
      chartInstance.current?.dispose();
      chartInstance.current = null;
    };
    // Initialize ECharts once on mount; data updates are synced in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (chartState !== "ready") return;
    chartInstance.current?.setOption(buildComparisonChartOption(comparisonSnapshot), {
      notMerge: true,
    });
  }, [chartState, comparisonSnapshot]);

  function toggleIssuer(issuerId: string) {
    setSelectedIssuers((prev) => {
      if (prev.includes(issuerId)) {
        return prev.filter((id) => id !== issuerId);
      }
      if (prev.length >= 5) return prev;
      return [...prev, issuerId];
    });
  }

  async function runPairedBenchmark() {
    if (selectedIssuers.length < 1) {
      setRunFeedback({ kind: "error", text: "Select at least 1 issuer to launch a paired trial." });
      return;
    }
    if (question.trim().length < 5) {
      setRunFeedback({
        kind: "error",
        text: "Provide a research prompt (at least 5 characters) for the paired trial.",
      });
      return;
    }

    setRunning(true);
    setRunFeedback(null);

    try {
      const res = await fetch("/api/evals/benchmarks", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          issuer_ids: selectedIssuers,
          question: question.trim(),
          as_of: DEFAULT_AS_OF,
        }),
      });
      const body: unknown = await res.json().catch(() => null);
      if (!res.ok) {
        setRunFeedback({
          kind: "error",
          text: extractApiErrorMessage(body, `Paired benchmark failed (HTTP ${res.status})`),
        });
        return;
      }
      const created = parseSingleTrialResponse(body);
      if (created) {
        setTrials((prev) => [
          created,
          ...prev.filter((t) => t.benchmarkId !== created.benchmarkId),
        ]);
        setSelectedTrialId(created.benchmarkId);
        setRunFeedback({
          kind: "ok",
          text: `Completed paired trial ${created.benchmarkId.slice(0, 12)} (${created.issuerIds.join(" · ")}) — verdict: ${formatVerdictLabel(created.verdict)}.`,
        });
      } else {
        setRunFeedback({
          kind: "ok",
          text: "Paired benchmark completed. Refreshing benchmark history.",
        });
        await fetchBenchmarks();
      }
    } catch {
      setRunFeedback({
        kind: "error",
        text: "Network error while dispatching paired benchmark trial.",
      });
    } finally {
      setRunning(false);
    }
  }

  const hasSimulated = trials.some((t) => t.simulated);
  const activeDisclaimer =
    trials.find((t) => t.simulated && t.disclaimer)?.disclaimer ??
    "PLACEHOLDER SIMULATION: illustrative benchmark baseline kept until live paired graph runs are recorded. Do not cite as measured model performance.";

  return (
    <div className="space-y-5" data-testid="architecture-benchmarks-panel">
      {hasSimulated ? (
        <div
          role="status"
          data-testid="benchmark-simulated-banner"
          className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#FFB020]/45 bg-[#FFB020]/10 px-4 py-2.5 text-xs text-[#FFD17A]"
        >
          <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#FFB020]">
            PLACEHOLDER SIMULATION
          </span>
          <span className="text-[#EDEAE3]/90">{activeDisclaimer}</span>
        </div>
      ) : null}
      {/* Paired Trial Launcher */}
      <FadeIn>
        <section
          aria-label="Paired architecture benchmark launcher"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] border-t-2 border-t-[#38BDF8]/55 bg-[#0A0C10]"
          data-testid="paired-trial-launcher"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(237,234,227,0.13)] px-4 py-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#38BDF8]">
                Paired Trial Launcher
              </p>
              <h2 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">
                Multi-Agent Parallel vs. Single-Agent Baseline
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => void fetchBenchmarks()}
                disabled={loading || running}
              >
                {loading ? "Refreshing…" : "Refresh"}
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => void runPairedBenchmark()}
                disabled={running || selectedIssuers.length === 0}
                data-testid="run-paired-benchmark-button"
              >
                {running ? "Running paired trial…" : "Run paired benchmark"}
              </Button>
            </div>
          </div>

          <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
                  Issuer cohort ({selectedIssuers.length}/5)
                </span>
                <span className="font-mono text-[10px] text-[#8C8A84]">
                  Same prompt &amp; as-of cutoff
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {availableIssuerIds.map((issuerId) => {
                  const selected = selectedIssuers.includes(issuerId);
                  return (
                    <button
                      key={issuerId}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleIssuer(issuerId)}
                      className={cn(
                        "rounded-[3px] border px-2.5 py-1 font-mono text-xs transition-[background-color,border-color,color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]",
                        selected
                          ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 font-semibold text-[#EDEAE3]"
                          : "border-[rgba(237,234,227,0.16)] bg-[#050608] text-[#A8A69F] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]",
                      )}
                    >
                      {issuerId}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] leading-relaxed text-[#8C8A84]">
                Executes an identical credit analysis request through the parallel multi-agent DAG
                and a sequential single-agent baseline to measure wall-clock latency, token
                consumption, and verification pass rate.
              </p>
            </div>

            <label className="block space-y-1.5">
              <span className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
                Benchmark prompt
              </span>
              <textarea
                rows={3}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                className="w-full rounded-[3px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-3 py-2 text-xs leading-relaxed text-[#EDEAE3] placeholder:text-[#8C8A84] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.32)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
              />
            </label>
          </div>

          {runFeedback ? (
            <div className="border-t border-[rgba(237,234,227,0.13)] px-4 py-3">
              <p
                role={runFeedback.kind === "error" ? "alert" : "status"}
                data-testid="benchmark-launch-feedback"
                className={cn(
                  "rounded-[2px] border px-3 py-2 text-xs",
                  runFeedback.kind === "error"
                    ? "border-[#FF5A45]/40 bg-[#FF5A45]/10 text-[#FF5A45]"
                    : "border-[#45E0BC]/40 bg-[#45E0BC]/10 text-[#45E0BC]",
                )}
              >
                {runFeedback.text}
              </p>
            </div>
          ) : null}

          {loadError ? (
            <div className="border-t border-[rgba(237,234,227,0.13)] px-4 py-3">
              <p
                role="alert"
                className="rounded-[2px] border border-[#FFB020]/35 bg-[#FFB020]/10 px-3 py-2 text-xs text-[#FFB020]"
              >
                Benchmark telemetry warning: {loadError}
              </p>
            </div>
          ) : null}
        </section>
      </FadeIn>

      {/* Side-by-Side ECharts Comparison + Accessible Summary Table */}
      <FadeIn delay={0.04}>
        <section
          aria-label="Architecture side-by-side comparison chart"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] border-t-2 border-t-[#45E0BC]/50 bg-[#0A0C10]"
          data-testid="benchmark-comparison-chart"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(237,234,227,0.13)] px-4 py-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#45E0BC]">
                Side-by-Side Telemetry
              </p>
              <h2 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">
                Latency, token footprint &amp; verification pass rate
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedTrialId ? (
                <button
                  type="button"
                  onClick={() => setSelectedTrialId(null)}
                  className="rounded-[3px] border border-[#38BDF8]/45 bg-[#38BDF8]/10 px-2.5 py-0.5 font-mono text-[10px] text-[#38BDF8] transition-colors hover:border-[#38BDF8]/75 hover:bg-[#38BDF8]/15"
                >
                  Show aggregate mean
                </button>
              ) : null}
              <span className="font-readout font-mono text-[11px] tabular-nums text-[#A8A69F]">
                {comparisonSnapshot ? comparisonSnapshot.label : "No trials recorded"}
              </span>
            </div>
          </div>

          <div className="p-4">
            {chartState === "failed" ? (
              <p role="status" className="py-6 text-xs text-[#FFB020]">
                Chart unavailable; refer to the accessible comparison summary table below.
              </p>
            ) : null}
            <div
              ref={chartEl}
              role="img"
              aria-label="Side-by-side bar chart comparing Multi-Agent Parallel versus Single-Agent Baseline across Latency in milliseconds, Total Tokens, and Verification Pass Rate percentage"
              data-state={chartState}
              className={chartState === "failed" ? "hidden" : "h-60 w-full"}
            />

            <details
              open
              className="mt-4 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608]"
            >
              <summary className="cursor-pointer px-3 py-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#A8A69F] transition-colors hover:text-[#EDEAE3]">
                Accessible comparison summary table
              </summary>
              <div className="overflow-x-auto border-t border-[rgba(237,234,227,0.13)]">
                <table className="w-full border-collapse text-left text-xs text-[#EDEAE3]">
                  <thead>
                    <tr className="border-b border-[rgba(237,234,227,0.13)] font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
                      <th scope="col" className="px-3 py-2 font-medium">
                        Architecture
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Latency (ms)
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Total Tokens
                      </th>
                      <th scope="col" className="px-3 py-2 font-medium">
                        Verification Pass Rate (%)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(237,234,227,0.1)]">
                    <tr>
                      <td className="px-3 py-2 font-medium text-[#45E0BC]">
                        Multi-Agent Parallel
                      </td>
                      <td className="font-readout px-3 py-2 font-mono tabular-nums text-[#EDEAE3]">
                        {comparisonSnapshot ? formatMs(comparisonSnapshot.multi.latencyMs) : "n/a"}
                      </td>
                      <td className="font-readout px-3 py-2 font-mono tabular-nums text-[#EDEAE3]">
                        {comparisonSnapshot && comparisonSnapshot.multi.totalTokens !== null
                          ? Math.round(comparisonSnapshot.multi.totalTokens).toLocaleString("en-US")
                          : "n/a"}
                      </td>
                      <td className="font-readout px-3 py-2 font-mono tabular-nums text-[#45E0BC]">
                        {comparisonSnapshot && comparisonSnapshot.multi.passRatePct !== null
                          ? `${comparisonSnapshot.multi.passRatePct.toFixed(1)}%`
                          : "n/a"}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-[#A8A69F]">
                        Single-Agent Baseline
                      </td>
                      <td className="font-readout px-3 py-2 font-mono tabular-nums text-[#EDEAE3]">
                        {comparisonSnapshot ? formatMs(comparisonSnapshot.single.latencyMs) : "n/a"}
                      </td>
                      <td className="font-readout px-3 py-2 font-mono tabular-nums text-[#EDEAE3]">
                        {comparisonSnapshot && comparisonSnapshot.single.totalTokens !== null
                          ? Math.round(comparisonSnapshot.single.totalTokens).toLocaleString(
                              "en-US",
                            )
                          : "n/a"}
                      </td>
                      <td className="font-readout px-3 py-2 font-mono tabular-nums text-[#A8A69F]">
                        {comparisonSnapshot && comparisonSnapshot.single.passRatePct !== null
                          ? `${comparisonSnapshot.single.passRatePct.toFixed(1)}%`
                          : "n/a"}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </details>
          </div>
        </section>
      </FadeIn>

      {/* Paired Benchmark History Table */}
      <FadeIn delay={0.08}>
        <section
          aria-label="Paired benchmark history table"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] bg-[#0A0C10]"
          data-testid="benchmark-history-table"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <StatusPulse color={running ? "teal" : "muted"} active={running} />
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#38BDF8]">
                  Paired Benchmark History
                </p>
                <h2 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">
                  Recorded architecture comparison trials
                </h2>
              </div>
            </div>
            <span className="font-readout font-mono text-xs tabular-nums text-[#8C8A84]">
              {loading
                ? "Syncing history…"
                : `${trials.length} trial${trials.length === 1 ? "" : "s"}`}
            </span>
          </div>

          {trials.length === 0 ? (
            <p className="px-4 py-6 text-xs text-[#8C8A84]">
              {loading
                ? "Loading paired benchmark history…"
                : "No paired architecture benchmarks recorded yet. Select an issuer cohort and click Run paired benchmark to compare Multi-Agent Parallel against the Single-Agent Baseline."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs text-[#EDEAE3]">
                <thead>
                  <tr className="border-b border-[rgba(237,234,227,0.13)] bg-[#050608] font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
                    <th scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                      Benchmark ID
                    </th>
                    <th scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                      Issuers
                    </th>
                    <th scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                      Multi-Agent (Lat / Calls / Checks / Pass)
                    </th>
                    <th scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                      Single-Agent (Lat / Calls / Checks / Pass)
                    </th>
                    <th scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                      Latency &amp; Token Deltas
                    </th>
                    <th scope="col" className="whitespace-nowrap px-3 py-2.5 font-medium">
                      Verdict
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(237,234,227,0.1)]">
                  {trials.map((trial) => {
                    const isFocused = selectedTrialId === trial.benchmarkId;
                    const fasterMulti = trial.latencyDeltaMs !== null && trial.latencyDeltaMs < 0;
                    const fewerTokensMulti = trial.tokenDelta !== null && trial.tokenDelta < 0;
                    return (
                      <tr
                        key={trial.benchmarkId}
                        onClick={() =>
                          setSelectedTrialId((prev) =>
                            prev === trial.benchmarkId ? null : trial.benchmarkId,
                          )
                        }
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-[#10141C]",
                          isFocused ? "bg-[#38BDF8]/[0.08]" : "",
                        )}
                      >
                        <td className="whitespace-nowrap px-3 py-2.5 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs text-[#EDEAE3]">
                              {trial.benchmarkId.slice(0, 12)}
                            </span>
                            {trial.simulated ? (
                              <span className="rounded-[2px] border border-[#FFB020]/45 bg-[#FFB020]/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#FFB020]">
                                SIMULATED
                              </span>
                            ) : null}
                            <span
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center"
                            >
                              <CopyButton value={trial.benchmarkId} label="Copy ID" />
                            </span>
                          </div>
                          {trial.createdAt ? (
                            <p className="mt-0.5 font-mono text-[10px] tabular-nums text-[#8C8A84]">
                              {fmtTime(trial.createdAt)}
                            </p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 align-top font-mono text-[#EDEAE3]">
                          {trial.issuerIds.length > 0 ? trial.issuerIds.join(" · ") : "n/a"}
                        </td>
                        <td className="font-readout whitespace-nowrap px-3 py-2.5 align-top font-mono tabular-nums">
                          <div className="text-[#45E0BC]">
                            {formatMs(trial.multiAgent.latencyMs)}
                            <span className="text-[#8C8A84]"> · </span>
                            <span className="text-[#EDEAE3]">
                              {trial.multiAgent.modelCalls !== null ? `${trial.multiAgent.modelCalls} calls` : "n/a"}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#A8A69F]">
                            {trial.multiAgent.checksPassed !== null && trial.multiAgent.checksTotal !== null
                              ? `${trial.multiAgent.checksPassed}/${trial.multiAgent.checksTotal} checks`
                              : "n/a"}
                            <span className="text-[#8C8A84]"> · </span>
                            <span
                              className={
                                trial.multiAgent.verificationPassed
                                  ? "text-[#45E0BC]"
                                  : "text-[#FF5A45]"
                              }
                            >
                              {trial.multiAgent.verificationPassed ? "PASS" : "FAIL"} (
                              {trial.multiAgent.passRatePct !== null
                                ? `${trial.multiAgent.passRatePct.toFixed(0)}%`
                                : "n/a"}
                              )
                            </span>
                          </div>
                        </td>
                        <td className="font-readout whitespace-nowrap px-3 py-2.5 align-top font-mono tabular-nums">
                          <div className="text-[#A8A69F]">
                            {formatMs(trial.singleAgent.latencyMs)}
                            <span className="text-[#8C8A84]"> · </span>
                            <span className="text-[#EDEAE3]">
                              {trial.singleAgent.modelCalls !== null ? `${trial.singleAgent.modelCalls} calls` : "n/a"}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8C8A84]">
                            {trial.singleAgent.checksPassed !== null && trial.singleAgent.checksTotal !== null
                              ? `${trial.singleAgent.checksPassed}/${trial.singleAgent.checksTotal} checks`
                              : "n/a"}
                            <span className="text-[#8C8A84]"> · </span>
                            <span
                              className={
                                trial.singleAgent.verificationPassed
                                  ? "text-[#A8A69F]"
                                  : "text-[#FF5A45]"
                              }
                            >
                              {trial.singleAgent.verificationPassed ? "PASS" : "FAIL"} (
                              {trial.singleAgent.passRatePct !== null
                                ? `${trial.singleAgent.passRatePct.toFixed(0)}%`
                                : "n/a"}
                              )
                            </span>
                          </div>
                        </td>
                        <td className="font-readout whitespace-nowrap px-3 py-2.5 align-top font-mono tabular-nums">
                          <div
                            className={
                              fasterMulti
                                ? "text-[#45E0BC]"
                                : trial.latencyDeltaMs !== null && trial.latencyDeltaMs > 0
                                  ? "text-[#FFB020]"
                                  : "text-[#A8A69F]"
                            }
                          >
                            {formatSignedDelta(trial.latencyDeltaMs, "ms", trial.latencyDeltaPct)}
                          </div>
                          <div
                            className={cn(
                              "mt-0.5 text-[11px]",
                              fewerTokensMulti ? "text-[#45E0BC]" : "text-[#A8A69F]",
                            )}
                          >
                            {formatSignedDelta(trial.tokenDelta, "tok", trial.tokenDeltaPct)}
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 align-top">
                          <span
                            className={cn(
                              "inline-flex items-center rounded-[2px] border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em]",
                              verdictTone(trial.verdict),
                            )}
                          >
                            {formatVerdictLabel(trial.verdict)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </FadeIn>
    </div>
  );
}
