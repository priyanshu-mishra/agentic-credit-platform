"use client";
// ECharts is loaded on the client only (dynamic import, tree-shaken modules, canvas renderer). No CDN or network fonts.
// The metrics table below the chart is the accessible alternative; a load failure falls back to it.
import { useEffect, useMemo, useRef, useState } from "react";
import { formatValue } from "@/lib/format";
import type { PeriodMetrics } from "@/lib/types";
import { cn } from "@/lib/utils";

type ChartView = "leverage" | "coverage" | "fcf";

const VIEWS: ReadonlyArray<{ id: ChartView; label: string }> = [
  { id: "leverage", label: "Leverage (x)" },
  { id: "coverage", label: "Interest Coverage (x)" },
  { id: "fcf", label: "Free Cash Flow" },
];

const toPlotNum = (v: string | null): number | null =>
  v === null ? null : Number.isFinite(Number(v)) ? Number(v) : null;

type EChartsInstance = {
  setOption: (option: Record<string, unknown>, opts?: { notMerge?: boolean }) => void;
  dispose: () => void;
  resize: () => void;
};

type EChartsCoreModule = {
  use: (extensions: unknown[]) => void;
  init: (el: HTMLElement) => EChartsInstance;
  graphic: {
    LinearGradient: new (
      x: number,
      y: number,
      x2: number,
      y2: number,
      colorStops: Array<{ offset: number; color: string }>,
    ) => unknown;
  };
};

function buildOption(
  core: EChartsCoreModule,
  periods: PeriodMetrics[],
  view: ChartView,
): Record<string, unknown> {
  const asc = [...periods].reverse();
  const labels = asc.map((p) => p.period_label);

  const tealGradient = new core.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: "rgba(45, 212, 191, 0.20)" },
    { offset: 1, color: "rgba(45, 212, 191, 0.00)" },
  ]);
  const indigoGradient = new core.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: "rgba(129, 140, 248, 0.16)" },
    { offset: 1, color: "rgba(129, 140, 248, 0.00)" },
  ]);

  const fcfUnit =
    asc.find((p) => p.metrics.fcf_ltm?.unit)?.metrics.fcf_ltm?.unit ?? "";

  const baseAxisLabel = {
    color: "#8B929C",
    fontSize: 11,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  };

  const baseOption = {
    animation: false,
    backgroundColor: "transparent",
    tooltip: {
      trigger: "axis",
      backgroundColor: "#16191E",
      borderColor: "#23272E",
      borderWidth: 1,
      padding: [8, 12],
      textStyle: {
        color: "#E6E8EB",
        fontSize: 12,
        fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
      },
      axisPointer: {
        type: "line",
        lineStyle: { color: "#2DD4BF", opacity: 0.35, width: 1 },
      },
      valueFormatter: (value: unknown) => {
        if (value === null || value === undefined || typeof value !== "number") return "n/a";
        const unit = view === "fcf" ? fcfUnit : "x";
        return formatValue(String(value), unit).text;
      },
    },
    legend: {
      top: 0,
      right: 4,
      icon: "roundRect",
      itemWidth: 10,
      itemHeight: 3,
      textStyle: { color: "#8B929C", fontSize: 11 },
    },
    grid: { left: 56, right: 18, top: 34, bottom: 28 },
    xAxis: {
      type: "category",
      data: labels,
      axisLine: { lineStyle: { color: "#23272E" } },
      axisTick: { show: false },
      axisLabel: baseAxisLabel,
    },
    yAxis: {
      type: "value",
      scale: true,
      name: view === "fcf" ? (fcfUnit || undefined) : "x",
      nameTextStyle: { color: "#8B929C", fontSize: 10, padding: [0, 0, 0, -10] },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: "#23272E", type: "dashed" } },
      axisLabel: {
        ...baseAxisLabel,
        formatter: (value: number) => {
          if (view === "fcf") {
            return formatValue(String(value), fcfUnit).text;
          }
          return `${value.toFixed(1)}x`;
        },
      },
    },
  };

  if (view === "coverage") {
    return {
      ...baseOption,
      color: ["#2DD4BF"],
      legend: { ...baseOption.legend, data: ["Interest coverage (x)"] },
      series: [
        {
          name: "Interest coverage (x)",
          type: "line",
          smooth: 0.25,
          connectNulls: false,
          symbol: "circle",
          symbolSize: 6,
          lineStyle: { width: 2, color: "#2DD4BF" },
          itemStyle: { color: "#2DD4BF", borderColor: "#0A0B0D", borderWidth: 1.5 },
          areaStyle: { color: tealGradient },
          data: asc.map((p) => toPlotNum(p.metrics.interest_coverage?.value ?? null)),
        },
      ],
    };
  }

  if (view === "fcf") {
    const seriesName = fcfUnit ? `Free cash flow LTM (${fcfUnit})` : "Free cash flow LTM";
    return {
      ...baseOption,
      color: ["#2DD4BF"],
      legend: { ...baseOption.legend, data: [seriesName] },
      series: [
        {
          name: seriesName,
          type: "line",
          smooth: 0.25,
          connectNulls: false,
          symbol: "circle",
          symbolSize: 6,
          lineStyle: { width: 2, color: "#2DD4BF" },
          itemStyle: { color: "#2DD4BF", borderColor: "#0A0B0D", borderWidth: 1.5 },
          areaStyle: { color: tealGradient },
          data: asc.map((p) => toPlotNum(p.metrics.fcf_ltm?.value ?? null)),
        },
      ],
    };
  }

  return {
    ...baseOption,
    color: ["#2DD4BF", "#818CF8"],
    legend: { ...baseOption.legend, data: ["Gross leverage (x)", "Net leverage (x)"] },
    series: [
      {
        name: "Gross leverage (x)",
        type: "line",
        smooth: 0.25,
        connectNulls: false,
        symbol: "circle",
        symbolSize: 6,
        lineStyle: { width: 2, color: "#2DD4BF" },
        itemStyle: { color: "#2DD4BF", borderColor: "#0A0B0D", borderWidth: 1.5 },
        areaStyle: { color: tealGradient },
        data: asc.map((p) => toPlotNum(p.metrics.gross_leverage?.value ?? null)),
      },
      {
        name: "Net leverage (x)",
        type: "line",
        smooth: 0.25,
        connectNulls: false,
        symbol: "diamond",
        symbolSize: 6,
        lineStyle: { width: 2, type: "dashed", color: "#818CF8" },
        itemStyle: { color: "#818CF8", borderColor: "#0A0B0D", borderWidth: 1.5 },
        areaStyle: { color: indigoGradient },
        data: asc.map((p) => toPlotNum(p.metrics.net_leverage?.value ?? null)),
      },
    ],
  };
}

export function LeverageChart({ periods }: { periods: PeriodMetrics[] }) {
  const el = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsInstance | null>(null);
  const coreRef = useRef<EChartsCoreModule | null>(null);
  const [view, setView] = useState<ChartView>("leverage");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const ariaLabel = useMemo(() => {
    if (view === "coverage") {
      return "Line chart of interest coverage by period; the metrics table below has the same values";
    }
    if (view === "fcf") {
      return "Line chart of free cash flow LTM by period; the metrics table below has the same values";
    }
    return "Line chart of gross and net leverage by period; the metrics table below has the same values";
  }, [view]);

  useEffect(() => {
    let gone = false;
    const onResize = () => chartRef.current?.resize();
    (async () => {
      try {
        const [core, charts, comps, rend] = await Promise.all([
          import("echarts/core"),
          import("echarts/charts"),
          import("echarts/components"),
          import("echarts/renderers"),
        ]);
        if (gone || !el.current) return;
        const typedCore = core as unknown as EChartsCoreModule;
        typedCore.use([
          charts.LineChart,
          comps.GridComponent,
          comps.TooltipComponent,
          comps.LegendComponent,
          rend.CanvasRenderer,
        ]);
        coreRef.current = typedCore;
        const c = typedCore.init(el.current);
        chartRef.current = c;
        c.setOption(buildOption(typedCore, periods, view), { notMerge: true });
        window.addEventListener("resize", onResize);
        setState("ready");
      } catch {
        if (!gone) setState("failed");
      }
    })();
    return () => {
      gone = true;
      window.removeEventListener("resize", onResize);
      chartRef.current?.dispose();
      chartRef.current = null;
    };
    // Only re-initialize chart instance when periods reference changes; view switches update in-place below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periods]);

  useEffect(() => {
    if (state !== "ready" || !chartRef.current || !coreRef.current) return;
    chartRef.current.setOption(buildOption(coreRef.current, periods, view), { notMerge: true });
  }, [view, periods, state]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Chart metric view"
          className="inline-flex rounded-md border border-[#23272E] bg-[#0A0B0D] p-0.5"
        >
          {VIEWS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={cn(
                  "rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2DD4BF]",
                  active
                    ? "bg-[#16191E] text-[#2DD4BF] shadow-[inset_0_0_0_1px_rgba(45,212,191,0.3)]"
                    : "text-[#8B929C] hover:text-[#E6E8EB]",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        <span className="font-mono text-[11px] text-[#8B929C]">
          Null values render as gaps · source: kernel calculations
        </span>
      </div>

      {state === "failed" ? (
        <p role="status" className="text-xs text-[#FBBF24]" data-testid="chart-fallback">
          Chart unavailable; use the metrics table below.
        </p>
      ) : null}

      <div
        ref={el}
        role="img"
        aria-label={ariaLabel}
        data-testid="leverage-chart"
        data-state={state}
        className={state === "failed" ? "hidden" : "h-64 w-full"}
      />
    </div>
  );
}
