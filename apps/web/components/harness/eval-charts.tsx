"use client";
// Dynamic tree-shaken ECharts canvas charts for Harness analytics. No external fonts or network calls.
import { useEffect, useMemo, useRef, useState } from "react";
import type { RunDetail, RunRecord } from "@/lib/types";

type EChartsInstance = {
  setOption: (option: Record<string, unknown>, opts?: { notMerge?: boolean }) => void;
  dispose: () => void;
  resize: () => void;
};

type EChartsCoreModule = {
  use: (extensions: unknown[]) => void;
  init: (el: HTMLElement) => EChartsInstance;
};

export type EvalChartsProps = {
  runs: RunRecord[];
  detailsByRunId: Record<string, RunDetail>;
};

type ModeOutcomeRow = {
  modeLabel: string;
  published: number;
  waitingApproval: number;
  active: number;
  failed: number;
  cancelledOrRejected: number;
  total: number;
};

type VerificationTelemetryRow = {
  runId: string;
  shortId: string;
  passedChecks: number;
  failedChecks: number;
  maxModelCalls: number;
  repairCycles: number;
};

function computeModeOutcomes(runs: RunRecord[]): ModeOutcomeRow[] {
  const buckets: Record<"live" | "fixture", ModeOutcomeRow> = {
    live: {
      modeLabel: "Live model",
      published: 0,
      waitingApproval: 0,
      active: 0,
      failed: 0,
      cancelledOrRejected: 0,
      total: 0,
    },
    fixture: {
      modeLabel: "Fixture mode",
      published: 0,
      waitingApproval: 0,
      active: 0,
      failed: 0,
      cancelledOrRejected: 0,
      total: 0,
    },
  };

  for (const r of runs) {
    const row = buckets[r.mode];
    row.total += 1;
    if (r.status === "published") row.published += 1;
    else if (r.status === "waiting_approval") row.waitingApproval += 1;
    else if (r.status === "queued" || r.status === "running" || r.status === "cancel_requested") row.active += 1;
    else if (r.status === "failed") row.failed += 1;
    else row.cancelledOrRejected += 1;
  }

  return [buckets.live, buckets.fixture];
}

function computeVerificationTelemetry(
  runs: RunRecord[],
  detailsByRunId: Record<string, RunDetail>,
): VerificationTelemetryRow[] {
  const rows: VerificationTelemetryRow[] = [];
  for (const run of runs.slice(0, 10)) {
    const detail = detailsByRunId[run.run_id];
    const checks = detail?.revision?.verification.checks ?? [];
    const passedChecks = checks.filter((c) => c.passed).length;
    const failedChecks = checks.filter((c) => !c.passed).length;
    rows.push({
      runId: run.run_id,
      shortId: run.run_id.slice(0, 10),
      passedChecks,
      failedChecks,
      maxModelCalls: run.budget.max_model_calls,
      repairCycles: detail?.revision?.verification.repair_cycle ?? 0,
    });
  }
  return rows.reverse();
}

const MONO_FONT = "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";

function buildOutcomesOption(rows: ModeOutcomeRow[]): Record<string, unknown> {
  return {
    animation: false,
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "#16161B",
      borderColor: "#222228",
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: "#F4F4F5", fontSize: 12, fontFamily: MONO_FONT },
    },
    legend: {
      top: 0,
      left: 0,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 8,
      itemGap: 14,
      textStyle: { color: "#A1A1AA", fontSize: 11 },
    },
    grid: { left: 96, right: 20, top: 40, bottom: 26 },
    xAxis: {
      type: "value",
      minInterval: 1,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#1F1F24" } },
      axisLabel: { color: "#71717A", fontSize: 11, fontFamily: MONO_FONT },
    },
    yAxis: {
      type: "category",
      data: rows.map((r) => r.modeLabel),
      axisLine: { lineStyle: { color: "#222228" } },
      axisTick: { show: false },
      axisLabel: { color: "#F4F4F5", fontSize: 12 },
    },
    series: [
      {
        name: "Published",
        type: "bar",
        stack: "outcomes",
        barMaxWidth: 22,
        itemStyle: { color: "#34D399" },
        data: rows.map((r) => r.published),
      },
      {
        name: "Waiting approval",
        type: "bar",
        stack: "outcomes",
        barMaxWidth: 22,
        itemStyle: { color: "#FBBF24" },
        data: rows.map((r) => r.waitingApproval),
      },
      {
        name: "Active",
        type: "bar",
        stack: "outcomes",
        barMaxWidth: 22,
        itemStyle: { color: "#60A5FA" },
        data: rows.map((r) => r.active),
      },
      {
        name: "Failed",
        type: "bar",
        stack: "outcomes",
        barMaxWidth: 22,
        itemStyle: { color: "#F87171" },
        data: rows.map((r) => r.failed),
      },
      {
        name: "Cancelled / rejected",
        type: "bar",
        stack: "outcomes",
        barMaxWidth: 22,
        itemStyle: { color: "#71717A" },
        data: rows.map((r) => r.cancelledOrRejected),
      },
    ],
  };
}

function buildTelemetryOption(rows: VerificationTelemetryRow[]): Record<string, unknown> {
  return {
    animation: false,
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: "#16161B",
      borderColor: "#222228",
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: "#F4F4F5", fontSize: 12, fontFamily: MONO_FONT },
    },
    legend: {
      top: 0,
      left: 0,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 8,
      itemGap: 14,
      textStyle: { color: "#A1A1AA", fontSize: 11 },
    },
    grid: { left: 40, right: 44, top: 40, bottom: 34 },
    xAxis: {
      type: "category",
      data: rows.map((r) => r.shortId),
      axisLine: { lineStyle: { color: "#222228" } },
      axisTick: { show: false },
      axisLabel: { color: "#A1A1AA", fontSize: 10, fontFamily: MONO_FONT, rotate: rows.length > 6 ? 25 : 0 },
    },
    yAxis: [
      {
        type: "value",
        name: "Checks",
        minInterval: 1,
        nameTextStyle: { color: "#71717A", fontSize: 10 },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { lineStyle: { color: "#1F1F24" } },
        axisLabel: { color: "#71717A", fontSize: 11, fontFamily: MONO_FONT },
      },
      {
        type: "value",
        name: "Call cap",
        minInterval: 1,
        nameTextStyle: { color: "#71717A", fontSize: 10 },
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { color: "#71717A", fontSize: 11, fontFamily: MONO_FONT },
      },
    ],
    series: [
      {
        name: "Checks passed",
        type: "bar",
        stack: "checks",
        yAxisIndex: 0,
        barMaxWidth: 18,
        itemStyle: { color: "#34D399" },
        data: rows.map((r) => r.passedChecks),
      },
      {
        name: "Checks failed",
        type: "bar",
        stack: "checks",
        yAxisIndex: 0,
        barMaxWidth: 18,
        itemStyle: { color: "#F87171" },
        data: rows.map((r) => r.failedChecks),
      },
      {
        name: "Model call cap",
        type: "bar",
        yAxisIndex: 1,
        barMaxWidth: 10,
        itemStyle: { color: "#60A5FA", opacity: 0.75 },
        data: rows.map((r) => r.maxModelCalls),
      },
    ],
  };
}

export function EvalCharts({ runs, detailsByRunId }: EvalChartsProps) {
  const outcomesEl = useRef<HTMLDivElement>(null);
  const telemetryEl = useRef<HTMLDivElement>(null);
  const outcomesChart = useRef<EChartsInstance | null>(null);
  const telemetryChart = useRef<EChartsInstance | null>(null);
  const [chartState, setChartState] = useState<"loading" | "ready" | "failed">("loading");

  const outcomeRows = useMemo(() => computeModeOutcomes(runs), [runs]);
  const telemetryRows = useMemo(
    () => computeVerificationTelemetry(runs, detailsByRunId),
    [runs, detailsByRunId],
  );

  useEffect(() => {
    let gone = false;
    const onResize = () => {
      outcomesChart.current?.resize();
      telemetryChart.current?.resize();
    };

    (async () => {
      try {
        const [core, charts, comps, rend] = await Promise.all([
          import("echarts/core"),
          import("echarts/charts"),
          import("echarts/components"),
          import("echarts/renderers"),
        ]);
        if (gone || !outcomesEl.current || !telemetryEl.current) return;

        const typedCore = core as unknown as EChartsCoreModule;
        typedCore.use([
          charts.BarChart,
          comps.GridComponent,
          comps.TooltipComponent,
          comps.LegendComponent,
          rend.CanvasRenderer,
        ]);

        const c1 = typedCore.init(outcomesEl.current);
        const c2 = typedCore.init(telemetryEl.current);
        outcomesChart.current = c1;
        telemetryChart.current = c2;

        c1.setOption(buildOutcomesOption(outcomeRows), { notMerge: true });
        c2.setOption(buildTelemetryOption(telemetryRows), { notMerge: true });
        window.addEventListener("resize", onResize);
        setChartState("ready");
      } catch {
        if (!gone) setChartState("failed");
      }
    })();

    return () => {
      gone = true;
      window.removeEventListener("resize", onResize);
      outcomesChart.current?.dispose();
      telemetryChart.current?.dispose();
      outcomesChart.current = null;
      telemetryChart.current = null;
    };
    // Initialize chart instances once on mount; data updates are pushed in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (chartState !== "ready") return;
    outcomesChart.current?.setOption(buildOutcomesOption(outcomeRows), { notMerge: true });
    telemetryChart.current?.setOption(buildTelemetryOption(telemetryRows), { notMerge: true });
  }, [chartState, outcomeRows, telemetryRows]);

  return (
    <section
      aria-label="Harness evaluation analytics"
      className="space-y-4"
      data-testid="harness-eval-charts"
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-[#222228] bg-[#101013] p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#F4F4F5]">Run outcomes &amp; mode breakdown</h3>
              <p className="text-xs text-[#71717A]">
                Distribution of run states across live model and fixture executions.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
              {runs.length} total
            </span>
          </div>
          {chartState === "failed" ? (
            <p role="status" className="py-6 text-xs text-[#FBBF24]">
              Chart unavailable; refer to the accessible summary table below.
            </p>
          ) : null}
          <div
            ref={outcomesEl}
            role="img"
            aria-label="Horizontal stacked bar chart of run outcomes grouped by live model and fixture mode"
            data-state={chartState}
            className={chartState === "failed" ? "hidden" : "h-52 w-full"}
          />
        </div>

        <div className="rounded-lg border border-[#222228] bg-[#101013] p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium text-[#F4F4F5]">
                Verification &amp; budget telemetry
              </h3>
              <p className="text-xs text-[#71717A]">
                Passed vs. failed verification checks alongside configured model call caps.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
              Latest {telemetryRows.length}
            </span>
          </div>
          {chartState === "failed" ? (
            <p role="status" className="py-6 text-xs text-[#FBBF24]">
              Chart unavailable; refer to the accessible summary table below.
            </p>
          ) : null}
          <div
            ref={telemetryEl}
            role="img"
            aria-label="Bar chart of verification checks passed and failed and model call budget caps for recent runs"
            data-state={chartState}
            className={chartState === "failed" ? "hidden" : "h-52 w-full"}
          />
        </div>
      </div>

      <details className="rounded-lg border border-[#222228] bg-[#101013]">
        <summary className="cursor-pointer px-4 py-2.5 text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]">
          Accessible telemetry summary table
        </summary>
        <div className="overflow-x-auto border-t border-[#222228] p-3">
          <table className="w-full border-collapse text-left text-xs text-[#F4F4F5]">
            <thead>
              <tr className="border-b border-[#222228] text-[#71717A]">
                <th scope="col" className="px-2.5 py-1.5 font-medium">Mode</th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">Published</th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">Waiting approval</th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">Active</th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">Failed</th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">Cancelled / rejected</th>
                <th scope="col" className="px-2.5 py-1.5 font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222228]">
              {outcomeRows.map((row) => (
                <tr key={row.modeLabel}>
                  <td className="px-2.5 py-1.5 text-[#F4F4F5]">{row.modeLabel}</td>
                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-[#34D399]">{row.published}</td>
                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-[#FBBF24]">{row.waitingApproval}</td>
                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-[#60A5FA]">{row.active}</td>
                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-[#F87171]">{row.failed}</td>
                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-[#A1A1AA]">{row.cancelledOrRejected}</td>
                  <td className="px-2.5 py-1.5 font-mono tabular-nums text-[#F4F4F5]">{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
