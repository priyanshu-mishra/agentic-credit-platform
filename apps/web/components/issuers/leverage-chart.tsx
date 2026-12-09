"use client";
// ECharts is loaded on the client only (dynamic import, tree-shaken modules, canvas renderer). No CDN or network fonts.
// The metrics table below the chart is the accessible alternative; a load failure falls back to it.
import { useEffect, useRef, useState } from "react";
import type { PeriodMetrics } from "@/lib/types";

const num = (v: string | null) => (v === null ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function LeverageChart({ periods }: { periods: PeriodMetrics[] }) {
  const el = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  useEffect(() => {
    let chart: { dispose: () => void; resize: () => void } | null = null;
    let gone = false;
    const onResize = () => chart?.resize();
    (async () => {
      try {
        const [core, charts, comps, rend] = await Promise.all([import("echarts/core"), import("echarts/charts"), import("echarts/components"), import("echarts/renderers")]);
        if (gone || !el.current) return;
        core.use([charts.LineChart, comps.GridComponent, comps.TooltipComponent, comps.LegendComponent, rend.CanvasRenderer]);
        const asc = [...periods].reverse();
        const c = core.init(el.current);
        chart = c;
        c.setOption({
          animation: false,
          color: ["#0f766e", "#475569"],
          tooltip: { trigger: "axis" },
          legend: { data: ["Gross leverage (x)", "Net leverage (x)"] },
          grid: { left: 40, right: 16, top: 36, bottom: 28 },
          xAxis: { type: "category", data: asc.map((p) => p.period_label) },
          yAxis: { type: "value", name: "x", scale: true },
          // null stays null (a gap), never zero.
          series: [
            { name: "Gross leverage (x)", type: "line", connectNulls: false, symbol: "circle", data: asc.map((p) => num(p.metrics.gross_leverage?.value ?? null)) },
            { name: "Net leverage (x)", type: "line", connectNulls: false, symbol: "rect", lineStyle: { type: "dashed" }, data: asc.map((p) => num(p.metrics.net_leverage?.value ?? null)) },
          ],
        });
        window.addEventListener("resize", onResize);
        setState("ready");
      } catch {
        if (!gone) setState("failed");
      }
    })();
    return () => { gone = true; window.removeEventListener("resize", onResize); chart?.dispose(); };
  }, [periods]);

  return (
    <div>
      {state === "failed" ? <p role="status" className="text-xs text-amber-900" data-testid="chart-fallback">Chart unavailable; use the metrics table below.</p> : null}
      <div ref={el} role="img" aria-label="Line chart of gross and net leverage by period; the metrics table below has the same values" data-testid="leverage-chart" data-state={state} className={state === "failed" ? "hidden" : "h-64 w-full"} />
    </div>
  );
}
