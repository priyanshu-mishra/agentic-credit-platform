"use client";

// ECharts is loaded on the client only (dynamic import, tree-shaken modules, canvas renderer).
// No CDN or network fonts. Accessible summary table fallback renders if the canvas fails to initialize.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatCompactMoney,
  formatMoney,
  pnlColorClass,
  toNum,
  type IssuerExposureSummary,
  type PositionStressResult,
} from "@/components/portfolio/types";
import { cn } from "@/lib/utils";

type StressChartView = "issuer" | "position";

const VIEWS: ReadonlyArray<{ id: StressChartView; label: string }> = [
  { id: "issuer", label: "By Issuer" },
  { id: "position", label: "By Bond Position" },
];

type EChartsInstance = {
  setOption: (option: Record<string, unknown>, opts?: { notMerge?: boolean }) => void;
  dispose: () => void;
  resize: () => void;
};

type EChartsCoreModule = {
  use: (extensions: unknown[]) => void;
  init: (el: HTMLElement) => EChartsInstance;
};

type ChartDatum = {
  key: string;
  label: string;
  sublabel: string;
  pnl: number | null;
  dv01: number | null;
  marketValue: number | null;
  currency: string;
};

const MONO_FONT = '"Martian Mono Variable", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function buildChartOption(rows: ChartDatum[], view: StressChartView): Record<string, unknown> {
  const ordered = [...rows].sort((a, b) => (a.pnl ?? Number.POSITIVE_INFINITY) - (b.pnl ?? Number.POSITIVE_INFINITY));
  const categories = ordered.map((row) => row.label);
  const values = ordered.map((row) => ({
    value: row.pnl,
    itemStyle: {
      color: row.pnl !== null && row.pnl >= 0 ? "#45E0BC" : "#FF5A45",
      borderRadius: row.pnl !== null && row.pnl >= 0 ? [0, 2, 2, 0] : [2, 0, 0, 2],
    },
  }));

  const maxAbs = ordered.reduce((acc, row) => Math.max(acc, row.pnl !== null ? Math.abs(row.pnl) : 0), 0);
  const xMin = maxAbs === 0 ? -1000 : undefined;
  const xMax = maxAbs === 0 ? 1000 : undefined;

  return {
    animation: false,
    backgroundColor: "transparent",
    grid: {
      left: view === "position" ? 132 : 68,
      right: 28,
      top: 16,
      bottom: 30,
      containLabel: false,
    },
    tooltip: {
      trigger: "axis",
      axisPointer: {
        type: "shadow",
        shadowStyle: { color: "rgba(237, 234, 227, 0.04)" },
      },
      backgroundColor: "#0A0C10",
      borderColor: "rgba(237, 234, 227, 0.24)",
      borderWidth: 1,
      padding: [8, 12],
      textStyle: {
        color: "#EDEAE3",
        fontSize: 11,
        fontFamily: MONO_FONT,
      },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const first = list[0] as { dataIndex?: number } | undefined;
        const idx = typeof first?.dataIndex === "number" ? first.dataIndex : -1;
        const item = ordered[idx];
        if (!item) return "";
        const pnlColor =
          item.pnl === null ? "#8C8A84" : item.pnl > 0 ? "#45E0BC" : item.pnl < 0 ? "#FF5A45" : "#EDEAE3";
        return [
          `<div style="color:#EDEAE3;font-weight:600;margin-bottom:4px;">${item.label}</div>`,
          item.sublabel
            ? `<div style="color:#8C8A84;font-size:10px;margin-bottom:6px;">${item.sublabel}</div>`
            : "",
          `<div style="display:flex;justify-content:space-between;gap:14px;">`,
          `<span style="color:#A8A69F;">Stressed P&amp;L</span>`,
          `<span style="color:${pnlColor};font-weight:600;">${formatMoney(item.pnl, { signed: true, currency: item.currency })}</span>`,
          `</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">`,
          `<span style="color:#A8A69F;">DV01</span>`,
          `<span style="color:#EDEAE3;">${formatMoney(item.dv01, { currency: item.currency })}</span>`,
          `</div>`,
          `<div style="display:flex;justify-content:space-between;gap:14px;margin-top:2px;">`,
          `<span style="color:#A8A69F;">Market Value</span>`,
          `<span style="color:#EDEAE3;">${formatCompactMoney(item.marketValue, false, item.currency)}</span>`,
          `</div>`,
        ].join("");
      },
    },
    xAxis: {
      type: "value",
      min: xMin,
      max: xMax,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: {
        show: true,
        lineStyle: { color: "#1F1F24", type: "dashed" },
      },
      axisLabel: {
        color: "#8C8A84",
        fontSize: 10,
        fontFamily: MONO_FONT,
        formatter: (value: number) => formatCompactMoney(value, value !== 0),
      },
    },
    yAxis: {
      type: "category",
      data: categories,
      axisLine: {
        show: true,
        lineStyle: { color: "rgba(237, 234, 227, 0.28)", width: 1 },
      },
      axisTick: { show: false },
      axisLabel: {
        color: "#EDEAE3",
        fontSize: 10.5,
        fontFamily: MONO_FONT,
        width: view === "position" ? 120 : 56,
        overflow: "truncate",
      },
    },
    series: [
      {
        name: "Stressed P&L",
        type: "bar",
        barMaxWidth: view === "position" ? 14 : 20,
        data: values,
        emphasis: {
          itemStyle: {
            borderColor: "#EDEAE3",
            borderWidth: 1,
          },
        },
      },
    ],
  };
}

export type StressChartProps = {
  byIssuer: IssuerExposureSummary[];
  positions: PositionStressResult[];
};

export function StressChart({ byIssuer, positions }: StressChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<EChartsInstance | null>(null);
  const [view, setView] = useState<StressChartView>("issuer");
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const rows = useMemo<ChartDatum[]>(() => {
    if (view === "position") {
      return positions.map((pos) => ({
        key: pos.position_id,
        label: pos.label.length > 20 ? `${pos.label.slice(0, 17)}...` : pos.label,
        sublabel: `${pos.issuer_id} · ${pos.rating_bucket} · ${pos.currency}`,
        pnl: toNum(pos.pnl),
        dv01: toNum(pos.dv01),
        marketValue: toNum(pos.market_value),
        currency: pos.currency || "USD",
      }));
    }
    return byIssuer.map((item) => {
      const weight = toNum(item.weight_pct);
      const posCcy = positions.find((p) => p.issuer_id === item.issuer_id)?.currency ?? "USD";
      return {
        key: item.issuer_id,
        label: item.issuer_id,
        sublabel: `${item.position_count} ${item.position_count === 1 ? "bond" : "bonds"} · ${weight !== null ? `${weight.toFixed(1)}%` : "n/a"} weight · ${posCcy}`,
        pnl: toNum(item.pnl),
        dv01: toNum(item.dv01),
        marketValue: toNum(item.market_value),
        currency: posCcy,
      };
    });
  }, [byIssuer, positions, view]);

  const ariaLabel =
    view === "issuer"
      ? "Diverging bar chart of stressed P&L by issuer; the issuer exposure table alongside contains the same values"
      : "Diverging bar chart of stressed P&L by bond position; the position risk table below contains the same values";

  useEffect(() => {
    let cancelled = false;
    const onResize = () => chartRef.current?.resize();
    let observer: ResizeObserver | null = null;

    (async () => {
      try {
        const [core, charts, comps, rend] = await Promise.all([
          import("echarts/core"),
          import("echarts/charts"),
          import("echarts/components"),
          import("echarts/renderers"),
        ]);
        if (cancelled || !containerRef.current) return;
        const typedCore = core as unknown as EChartsCoreModule;
        typedCore.use([
          charts.BarChart,
          comps.GridComponent,
          comps.TooltipComponent,
          rend.CanvasRenderer,
        ]);
        const instance = typedCore.init(containerRef.current);
        chartRef.current = instance;
        instance.setOption(buildChartOption(rows, view), { notMerge: true });
        window.addEventListener("resize", onResize);
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(onResize);
          observer.observe(containerRef.current);
        }
        setState("ready");
      } catch {
        if (!cancelled) setState("failed");
      }
    })();

    return () => {
      cancelled = true;
      window.removeEventListener("resize", onResize);
      observer?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
    // Chart updates in-place via the effect below when rows or view change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (state !== "ready" || !chartRef.current) return;
    chartRef.current.setOption(buildChartOption(rows, view), { notMerge: true });
    chartRef.current.resize();
  }, [rows, view, state]);

  const heightClass = view === "position" && rows.length > 8 ? "h-80" : "h-72";

  return (
    <section
      aria-label="Stressed P&L visualization"
      className="flex flex-col rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] pb-3">
        <div>
          <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
            Stress P&amp;L Attribution
          </p>
          <h3 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">
            {view === "issuer" ? "Stressed P&L by Issuer" : "Stressed P&L by Bond Position"}
          </h3>
        </div>

        <div
          role="group"
          aria-label="Stress P&L chart grouping"
          className="inline-flex rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608] p-0.5"
        >
          {VIEWS.map((item) => {
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setView(item.id)}
                className={cn(
                  "rounded-[2px] px-2.5 py-1 font-readout text-[11px] transition-[background-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]",
                  active
                    ? "bg-[#EDEAE3] font-medium text-[#050608]"
                    : "text-[#A8A69F] hover:text-[#EDEAE3]",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-2 flex items-center justify-between gap-3 font-readout text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[1px] bg-[#45E0BC]" />
            Gain (+)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-2 w-2 rounded-[1px] bg-[#FF5A45]" />
            Loss (−)
          </span>
        </div>
        <span>Native currency (USD / EUR) · Python kernel</span>
      </div>

      {state === "failed" ? (
        <div
          role="status"
          data-testid="stress-chart-fallback"
          className="space-y-2 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-3"
        >
          <p className="font-readout text-[11px] text-[#FFB020]">
            Interactive chart unavailable; rendering accessible tabular summary.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-readout text-xs">
              <thead>
                <tr className="border-b border-[rgba(237,234,227,0.13)] text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
                  <th className="py-1.5 pr-3">Bucket</th>
                  <th className="py-1.5 pr-3 text-right">DV01</th>
                  <th className="py-1.5 text-right">Stressed P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(237,234,227,0.08)]">
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="py-1.5 pr-3 text-[#EDEAE3]">{row.label}</td>
                    <td className="py-1.5 pr-3 text-right text-[#A8A69F]">
                      {formatMoney(row.dv01)}
                    </td>
                    <td className={cn("py-1.5 text-right", pnlColorClass(row.pnl))}>
                      {formatMoney(row.pnl, { signed: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div
        ref={containerRef}
        role="img"
        aria-label={ariaLabel}
        data-testid="portfolio-stress-chart"
        data-state={state}
        className={cn(state === "failed" ? "hidden" : "w-full", heightClass)}
      />
    </section>
  );
}
