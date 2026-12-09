import Link from "next/link";
import { ConstellationDynamic } from "@/components/constellation/constellation-dynamic";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FadeIn } from "@/components/ui/motion-primitives";
import { SpotlightGrid } from "@/components/ui/spotlight-grid";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { HERO_CONSTELLATION_TOPOLOGY } from "@/lib/agent-graph-state";
import { upstream } from "@/lib/api";
import { fmtTime } from "@/lib/format";
import { parseRunList, type RunStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

function statusVariant(status: RunStatus): "accent" | "warning" | "danger" | "default" | "muted" {
  switch (status) {
    case "published":
      return "accent";
    case "waiting_approval":
      return "warning";
    case "failed":
    case "rejected":
      return "danger";
    case "running":
    case "queued":
      return "default";
    default:
      return "muted";
  }
}

function statusLabel(status: RunStatus): string {
  switch (status) {
    case "waiting_approval":
      return "Waiting approval";
    case "cancel_requested":
      return "Cancelling";
    default:
      return status.charAt(0).toUpperCase() + status.slice(1);
  }
}

export default async function Home() {
  const runsRes = await upstream("/v1/runs", parseRunList, { timeoutMs: 1500 });
  const allRuns = runsRes.ok ? runsRes.data : [];
  const recentRuns = allRuns.slice(0, 8);

  const totalCount = runsRes.ok ? allRuns.length : null;
  const waitingCount = runsRes.ok ? allRuns.filter((r) => r.status === "waiting_approval").length : null;
  const publishedCount = runsRes.ok ? allRuns.filter((r) => r.status === "published").length : null;
  const failedCount = runsRes.ok ? allRuns.filter((r) => r.status === "failed" || r.status === "rejected").length : null;

  const metrics = [
    { label: "Total runs", value: totalCount, dot: null },
    { label: "Waiting approval", value: waitingCount, dot: waitingCount && waitingCount > 0 ? "bg-[#FBBF24]" : null },
    { label: "Published", value: publishedCount, dot: publishedCount && publishedCount > 0 ? "bg-[#34D399]" : null },
    { label: "Failed", value: failedCount, dot: failedCount && failedCount > 0 ? "bg-[#F87171]" : null },
  ];

  return (
    <div className="space-y-6">
      <SpotlightGrid className="p-5 sm:p-6">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
          <FadeIn className="space-y-4 lg:col-span-5">
            <p className="text-[13px] font-medium text-[#A1A1AA]">Credit research workbench</p>
            <div className="space-y-2.5">
              <h2 className="text-2xl font-semibold tracking-tight text-[#F4F4F5] sm:text-[28px] sm:leading-[1.2]">
                Deterministic credit analysis, verified at every revision.
              </h2>
              <p className="max-w-[54ch] text-sm leading-relaxed text-[#A1A1AA]">
                Run parallel issuer analysts against filing-backed kernel calculations, inspect verification cycles,
                and approve exact revision hashes before publication.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Link
                href="/research"
                className="inline-flex items-center justify-center rounded border border-[#FAFAFA] bg-[#FAFAFA] px-3.5 py-2 text-[13px] font-medium text-[#09090B] transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#E4E4E7] hover:bg-[#E4E4E7] active:scale-[0.97]"
              >
                New research
              </Link>
              <Link
                href="/harness"
                className="inline-flex items-center justify-center rounded border border-[#27272F] bg-[#16161B] px-3.5 py-2 text-[13px] font-medium text-[#F4F4F5] transition-[transform,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:border-[#32323C] hover:bg-[#1C1C22] active:scale-[0.97]"
              >
                Open harness
              </Link>
            </div>
          </FadeIn>

          <FadeIn delay={0.05} className="lg:col-span-7">
            <div className="overflow-hidden rounded-md border border-[#222228] bg-[#101013]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222228] px-3.5 py-2 text-xs text-[#71717A]">
                <span className="font-medium text-[#A1A1AA]">Orchestration topology</span>
                <span className="font-mono text-[11px]">Plan → Analysts → Synthesis → Verify → Approval</span>
              </div>
              <div className="p-2">
                <ConstellationDynamic topology={HERO_CONSTELLATION_TOPOLOGY} height={260} interactive />
              </div>
            </div>
          </FadeIn>
        </div>
      </SpotlightGrid>

      <section
        aria-label="Operational metrics"
        className="grid grid-cols-2 divide-y divide-[#222228] overflow-hidden rounded-md border border-[#222228] bg-[#101013] lg:grid-cols-4 lg:divide-x lg:divide-y-0"
      >
        {metrics.map((m) => (
          <div key={m.label} className="px-4 py-3.5">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[#A1A1AA]">
              {m.dot ? <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${m.dot}`} /> : null}
              <span>{m.label}</span>
            </div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#F4F4F5]">
              {m.value === null ? "—" : m.value}
            </div>
          </div>
        ))}
      </section>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Recent runs</CardTitle>
            <p className="mt-0.5 text-xs text-[#71717A]">
              Live snapshot from the orchestration API at request time.
            </p>
          </div>
          <Link
            href="/research"
            className="text-xs font-medium text-[#A1A1AA] transition-[color] duration-150 hover:text-[#F4F4F5]"
          >
            View all runs →
          </Link>
        </CardHeader>
        <CardContent>
          {!runsRes.ok ? (
            <div className="rounded border border-[#222228] bg-[#16161B] px-3.5 py-3 text-[13px] text-[#A1A1AA]">
              Recent runs unavailable while the API is unreachable ({runsRes.error.code}). Open{" "}
              <Link href="/research" className="text-[#F4F4F5] underline underline-offset-4">
                Research
              </Link>{" "}
              once connected.
            </div>
          ) : recentRuns.length === 0 ? (
            <div className="rounded border border-[#222228] bg-[#16161B] px-3.5 py-3 text-[13px] text-[#A1A1AA]">
              No research runs recorded yet.{" "}
              <Link href="/research" className="text-[#F4F4F5] underline underline-offset-4">
                Start your first run
              </Link>
              .
            </div>
          ) : (
            <Table aria-label="Recent runs">
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Status</TH>
                  <TH>Run</TH>
                  <TH>Issuers</TH>
                  <TH>Model</TH>
                  <TH className="text-right">Created</TH>
                </TR>
              </THead>
              <TBody>
                {recentRuns.map((run) => (
                  <TR key={run.run_id}>
                    <TD className="whitespace-nowrap">
                      <Badge variant={statusVariant(run.status)}>{statusLabel(run.status)}</Badge>
                    </TD>
                    <TD className="max-w-md">
                      <Link
                        href={`/research/${run.run_id}`}
                        className="group block space-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F5]"
                      >
                        <div className="truncate font-medium text-[#F4F4F5] group-hover:underline group-hover:underline-offset-4">
                          {run.question}
                        </div>
                        <div className="font-mono text-[11px] tabular-nums text-[#71717A]">
                          {run.run_id}
                        </div>
                      </Link>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap gap-1">
                        {run.issuer_ids.map((id) => (
                          <span
                            key={id}
                            className="rounded border border-[#222228] bg-[#16161B] px-1.5 py-0.5 font-mono text-[11px] text-[#F4F4F5]"
                          >
                            {id}
                          </span>
                        ))}
                      </div>
                    </TD>
                    <TD className="whitespace-nowrap font-mono text-xs text-[#A1A1AA]">
                      {run.model ?? "—"}
                    </TD>
                    <TD className="whitespace-nowrap text-right font-mono text-xs tabular-nums text-[#71717A]">
                      {fmtTime(run.created_at)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
