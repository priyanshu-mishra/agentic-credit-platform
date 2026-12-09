import Link from "next/link";
import { Composer } from "@/components/research/composer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { STATUS_LABEL } from "@/components/run/run-header";
import { upstream } from "@/lib/api";
import { fmtTime } from "@/lib/format";
import { parseIssuers, parseRunList } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Research | Aegis" };

export default async function ResearchPage() {
  const [issuers, runs] = await Promise.all([upstream("/v1/issuers", parseIssuers), upstream("/v1/runs?limit=50", parseRunList)]);
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Research</h2>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card>
          <CardHeader><CardTitle>New run</CardTitle></CardHeader>
          <CardContent>
            {issuers.ok ? <Composer issuers={issuers.data} /> : <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-red-900" data-testid="issuers-error">Cannot load issuers: {issuers.error.message} ({issuers.error.code}). The composer is unavailable.</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recent runs</CardTitle></CardHeader>
          <CardContent>
            {!runs.ok ? <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-red-900" data-testid="runs-error">Cannot load runs: {runs.error.message} ({runs.error.code})</p>
              : runs.data.length === 0 ? <p className="text-slate-600" data-testid="runs-empty">No runs yet. Start one with the composer.</p>
              : (
                <Table aria-label="Recent runs">
                  <THead><TR><TH>Run</TH><TH>Status</TH><TH>Issuers</TH><TH>Mode</TH><TH>Created</TH></TR></THead>
                  <TBody>
                    {runs.data.map((r) => (
                      <TR key={r.run_id}>
                        <TD><Link className="font-mono text-teal-800 underline" href={`/research/${r.run_id}`}>{r.run_id.slice(0, 12)}</Link></TD>
                        <TD><Badge variant={r.status === "published" ? "accent" : r.status === "failed" || r.status === "rejected" || r.status === "cancelled" ? "danger" : r.status === "waiting_approval" ? "warning" : "default"}>{STATUS_LABEL[r.status]}</Badge></TD>
                        <TD>{r.issuer_ids.join(", ")}</TD>
                        <TD>{r.mode === "fixture" ? "FIXTURE" : `LIVE ${r.model ?? ""}`}</TD>
                        <TD>{fmtTime(r.created_at)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
