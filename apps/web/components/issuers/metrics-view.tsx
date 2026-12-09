"use client";
import { useState } from "react";
import { LeverageChart } from "@/components/issuers/leverage-chart";
import { Num } from "@/components/num";
import { EvidenceDrawer } from "@/components/run/evidence-drawer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { fmtTime, metricLabel } from "@/lib/format";
import type { IssuerMetrics } from "@/lib/types";

const ORDER = [
  "gross_leverage",
  "net_leverage",
  "interest_coverage",
  "liquidity_ratio",
  "fcf_ltm",
  "liquidity_surplus",
];

const KPI_METRICS = [
  { key: "gross_leverage", label: "Gross leverage" },
  { key: "net_leverage", label: "Net leverage" },
  { key: "interest_coverage", label: "Interest coverage" },
  { key: "fcf_ltm", label: "Free cash flow (LTM)" },
] as const;

export function MetricsView({ metrics }: { metrics: IssuerMetrics }) {
  const [openCalc, setOpenCalc] = useState<string | null>(null);
  const { periods } = metrics;
  const latest = periods[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge>{metrics.currency}</Badge>
        <Badge variant="muted">{metrics.frequency}</Badge>
        <Badge variant={metrics.lease_basis === "unverified" ? "warning" : "accent"}>
          Lease basis: {metrics.lease_basis}
        </Badge>
        <span className="font-mono text-[11px] text-[#71717A]">
          As-of {fmtTime(metrics.as_of)} · formula {metrics.formula_version} · snapshot{" "}
          <span className="text-[#D4D4D8]">{metrics.snapshot_id.slice(0, 12)}</span>
        </span>
      </div>

      {periods.length === 0 ? (
        <p className="text-sm text-[#71717A]" data-testid="metrics-empty">
          No periods available as of this date.
        </p>
      ) : (
        <>
          {latest ? (
            <section
              aria-label="Latest period summary"
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              {KPI_METRICS.map((kpi) => {
                const cell = latest.metrics[kpi.key];
                return (
                  <div
                    key={kpi.key}
                    className="flex flex-col justify-between rounded-lg border border-[#222228] bg-[#101013] p-3.5 transition-colors hover:border-[#2E2E36]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#A1A1AA]">{kpi.label}</span>
                      <span className="font-mono text-[11px] text-[#71717A]">
                        {latest.period_label}
                      </span>
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-2">
                      <div className="text-lg text-[#F4F4F5]">
                        {cell ? (
                          <Num output={cell.value} unit={cell.unit} warnings={cell.warnings} />
                        ) : (
                          <span className="font-mono text-sm text-[#71717A]">n/a</span>
                        )}
                      </div>
                      {cell ? (
                        <button
                          type="button"
                          onClick={() => setOpenCalc(cell.calculation_id)}
                          className="rounded border border-[#222228] bg-[#16161B] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F5]/70"
                          aria-label={`Inspect latest ${kpi.key} calculation`}
                        >
                          trace
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </section>
          ) : null}

          <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]">
            <CardHeader className="border-[#222228]">
              <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">
                Credit trajectory
              </CardTitle>
            </CardHeader>
            <CardContent>
              <LeverageChart periods={periods} />
            </CardContent>
          </Card>

          <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]">
            <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-[#222228]">
              <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">
                Metrics by period (newest first)
              </CardTitle>
              <span className="font-mono text-[11px] text-[#71717A]">
                Select any calculation to inspect inputs and SEC filing lineage
              </span>
            </CardHeader>
            <CardContent>
              <Table aria-label="Credit metrics by period" data-testid="metrics-table">
                <THead>
                  <TR>
                    <TH className="normal-case tracking-normal text-xs font-medium text-[#A1A1AA]">
                      Metric
                    </TH>
                    {periods.map((p) => (
                      <TH
                        key={p.period_label}
                        className="font-mono text-xs font-medium normal-case tracking-normal tabular-nums text-[#A1A1AA]"
                      >
                        {p.period_label}
                      </TH>
                    ))}
                  </TR>
                </THead>
                <TBody>
                  {ORDER.map((m) => (
                    <TR key={m} className="transition-colors hover:bg-[#16161B]">
                      <TH scope="row" className="font-medium text-[#F4F4F5]">
                        {metricLabel(m)}
                      </TH>
                      {periods.map((p) => {
                        const c = p.metrics[m];
                        return (
                          <TD key={p.period_label} className="tabular-nums text-[#F4F4F5]">
                            {c ? (
                              <div className="inline-flex flex-wrap items-baseline gap-1.5">
                                <Num output={c.value} unit={c.unit} warnings={c.warnings} />
                                <button
                                  type="button"
                                  onClick={() => setOpenCalc(c.calculation_id)}
                                  className="rounded border border-transparent px-1 py-0.5 font-mono text-[10px] text-[#A1A1AA] underline decoration-[#52525B] underline-offset-2 transition-colors hover:border-[#2E2E36] hover:bg-[#16161B] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F5]/70"
                                  aria-label={`Calculation ${m} ${p.period_label}`}
                                >
                                  calc
                                </button>
                              </div>
                            ) : (
                              <span className="font-mono text-[11px] text-[#71717A]">
                                n/a (not provided)
                              </span>
                            )}
                          </TD>
                        );
                      })}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}

      {metrics.notes.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-xs text-[#71717A]">
          {metrics.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : null}

      <EvidenceDrawer calculationId={openCalc} onClose={() => setOpenCalc(null)} />
    </div>
  );
}
