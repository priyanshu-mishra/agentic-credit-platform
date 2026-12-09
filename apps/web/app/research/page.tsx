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
  const [issuers, runs] = await Promise.all([
    upstream("/v1/issuers", parseIssuers),
    upstream("/v1/runs?limit=50", parseRunList),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#23272E] pb-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[#E6E8EB]">Research</h2>
          <p className="text-xs text-[#8B929C]">
            Launch point-in-time peer credit comparisons and inspect recent runs.
          </p>
        </div>
        {runs.ok ? (
          <span className="font-mono text-xs tabular-nums text-[#8B929C]">
            {runs.data.length} recent run{runs.data.length === 1 ? "" : "s"}
          </span>
        ) : null}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="border-[#23272E] bg-[#111317] text-[#E6E8EB]">
          <CardHeader className="border-[#23272E]">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#8B929C]">
              New run
            </CardTitle>
          </CardHeader>
          <CardContent>
            {issuers.ok ? (
              <Composer issuers={issuers.data} />
            ) : (
              <p
                role="alert"
                className="rounded border border-[#F87171]/40 bg-[#F87171]/10 p-3 text-xs text-[#F87171]"
                data-testid="issuers-error"
              >
                Cannot load issuers: {issuers.error.message} ({issuers.error.code}). The composer is
                unavailable.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="border-[#23272E] bg-[#111317] text-[#E6E8EB]">
          <CardHeader className="border-[#23272E]">
            <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#8B929C]">
              Recent runs
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {!runs.ok ? (
              <div className="p-4">
                <p
                  role="alert"
                  className="rounded border border-[#F87171]/40 bg-[#F87171]/10 p-3 text-xs text-[#F87171]"
                  data-testid="runs-error"
                >
                  Cannot load runs: {runs.error.message} ({runs.error.code})
                </p>
              </div>
            ) : runs.data.length === 0 ? (
              <p className="px-4 py-6 text-xs text-[#8B929C]" data-testid="runs-empty">
                No runs yet. Start one with the composer.
              </p>
            ) : (
              <Table aria-label="Recent runs">
                <THead className="bg-[#16191E] text-[#8B929C]">
                  <TR className="border-[#23272E]">
                    <TH className="px-3 py-2 text-[11px] uppercase tracking-wider">Run</TH>
                    <TH className="px-3 py-2 text-[11px] uppercase tracking-wider">Status</TH>
                    <TH className="px-3 py-2 text-[11px] uppercase tracking-wider">Issuers</TH>
                    <TH className="px-3 py-2 text-[11px] uppercase tracking-wider">Mode</TH>
                    <TH className="px-3 py-2 text-[11px] uppercase tracking-wider">Created</TH>
                  </TR>
                </THead>
                <TBody>
                  {runs.data.map((r) => (
                    <TR
                      key={r.run_id}
                      className="border-[#23272E]/80 transition-colors hover:bg-[#16191E]/70"
                    >
                      <TD className="px-3 py-2.5">
                        <Link
                          className="font-mono text-xs text-[#2DD4BF] underline decoration-[#2DD4BF]/40 underline-offset-2 transition-colors hover:text-[#5EEAD4] hover:decoration-[#5EEAD4]"
                          href={`/research/${r.run_id}`}
                        >
                          {r.run_id.slice(0, 12)}
                        </Link>
                      </TD>
                      <TD className="px-3 py-2.5">
                        <Badge
                          variant={
                            r.status === "published"
                              ? "accent"
                              : r.status === "failed" ||
                                  r.status === "rejected" ||
                                  r.status === "cancelled"
                                ? "danger"
                                : r.status === "waiting_approval"
                                  ? "warning"
                                  : "default"
                          }
                        >
                          {STATUS_LABEL[r.status]}
                        </Badge>
                      </TD>
                      <TD className="px-3 py-2.5 font-mono text-xs text-[#E6E8EB]">
                        {r.issuer_ids.join(", ")}
                      </TD>
                      <TD className="px-3 py-2.5 font-mono text-[11px] text-[#8B929C]">
                        {r.mode === "fixture" ? "FIXTURE" : `LIVE ${r.model ?? ""}`}
                      </TD>
                      <TD className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] tabular-nums text-[#8B929C]">
                        {fmtTime(r.created_at)}
                      </TD>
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
