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

const ORDER = ["gross_leverage", "net_leverage", "interest_coverage", "liquidity_ratio", "fcf_ltm", "liquidity_surplus"];

export function MetricsView({ metrics }: { metrics: IssuerMetrics }) {
  const [openCalc, setOpenCalc] = useState<string | null>(null);
  const { periods } = metrics;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge>{metrics.currency}</Badge><Badge>{metrics.frequency}</Badge>
        <Badge variant={metrics.lease_basis === "unverified" ? "warning" : "default"}>Lease basis: {metrics.lease_basis}</Badge>
        <span className="text-slate-600">As-of {fmtTime(metrics.as_of)} / formula {metrics.formula_version} / snapshot <span className="font-mono">{metrics.snapshot_id.slice(0, 12)}</span></span>
      </div>
      {periods.length === 0 ? <p className="text-slate-600" data-testid="metrics-empty">No periods available as of this date.</p> : (
        <>
          <Card>
            <CardHeader><CardTitle>Gross and net leverage</CardTitle></CardHeader>
            <CardContent><LeverageChart periods={periods} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Metrics by period (newest first)</CardTitle></CardHeader>
            <CardContent>
              <Table aria-label="Credit metrics by period" data-testid="metrics-table">
                <THead><TR><TH>Metric</TH>{periods.map((p) => <TH key={p.period_label}>{p.period_label}</TH>)}</TR></THead>
                <TBody>
                  {ORDER.map((m) => (
                    <TR key={m}>
                      <TH scope="row" className="font-medium">{metricLabel(m)}</TH>
                      {periods.map((p) => {
                        const c = p.metrics[m];
                        return (
                          <TD key={p.period_label}>
                            {c ? (
                              <>
                                <Num output={c.value} unit={c.unit} warnings={c.warnings} />{" "}
                                <button type="button" onClick={() => setOpenCalc(c.calculation_id)} className="font-mono text-teal-800 underline" aria-label={`Calculation ${m} ${p.period_label}`}>calc</button>
                              </>
                            ) : <span className="text-slate-500">n/a (not provided)</span>}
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
      {metrics.notes.length > 0 ? <ul className="list-disc pl-5 text-xs text-slate-700">{metrics.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
      <EvidenceDrawer calculationId={openCalc} onClose={() => setOpenCalc(null)} />
    </div>
  );
}
