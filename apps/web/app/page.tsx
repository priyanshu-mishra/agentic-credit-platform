import Link from "next/link";
import { ConstellationDynamic } from "@/components/constellation/constellation-dynamic";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FadeIn, StatusPulse } from "@/components/ui/motion-primitives";
import { SpotlightGrid } from "@/components/ui/spotlight-grid";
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
  return status.replace(/_/g, " ").toUpperCase();
}

const ARCHITECTURE_PILLARS = [
  {
    eyebrow: "01 / KERNEL",
    title: "Deterministic Financial Kernel",
    body: "Every credit ratio, cash flow metric, and period figure is computed in Python Decimal from filing facts with immutable calculation IDs and lineage.",
  },
  {
    eyebrow: "02 / ORCHESTRATION",
    title: "Parallel Agent Lanes + Verification Loop",
    body: "Concurrent issuer analysts synthesize peer comparisons, then run automated verification and targeted repair cycles against stored calculations.",
  },
  {
    eyebrow: "03 / GOVERNANCE",
    title: "Fail-Closed Human Approval",
    body: "Reports hold in WAITING FOR APPROVAL bound to an exact SHA-256 revision hash. Stale or unverified revisions cannot be published.",
  },
] as const;

export default async function Home() {
  const runsRes = await upstream("/v1/runs", parseRunList, { timeoutMs: 1500 });
  const recentRuns = runsRes.ok ? runsRes.data.slice(0, 5) : [];

  return (
    <div className="space-y-6">
      <SpotlightGrid className="p-6 sm:p-8">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <FadeIn className="space-y-5 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#2DD4BF]/30 bg-[#2DD4BF]/10 px-3 py-1 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-[#2DD4BF]">
              <StatusPulse color="teal" active />
              <span>MULTI-AGENT CREDIT RESEARCH TERMINAL</span>
            </div>

            <div className="space-y-3">
              <h2 className="text-2xl font-semibold tracking-tight text-[#E6E8EB] sm:text-3xl">
                Deterministic credit analysis, orchestrated live.
              </h2>
              <p className="text-sm leading-relaxed text-[#8B929C]">
                Launch multi-issuer credit comparisons, inspect parallel analyst lanes, trace every tool call and
                verification repair cycle in real time, and approve the exact revision hash before publication.
                Every number rendered comes directly from a stored kernel calculation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/research"
                className="inline-flex items-center justify-center rounded-md border border-[#2DD4BF] bg-[#2DD4BF] px-4 py-2 text-sm font-semibold text-[#0A0B0D] transition-colors duration-150 hover:border-[#5EEAD4] hover:bg-[#5EEAD4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2DD4BF]"
              >
                New research
              </Link>
              <Link
                href="/issuers"
                className="inline-flex items-center justify-center rounded-md border border-[#2D333D] bg-[#16191E] px-4 py-2 text-sm font-medium text-[#E6E8EB] transition-colors duration-150 hover:border-[#3E4652] hover:bg-[#1C2027] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2DD4BF]"
              >
                Explore issuers
              </Link>
            </div>
          </FadeIn>

          <FadeIn delay={0.06} className="lg:col-span-7">
            <div className="space-y-2">
              <div className="flex items-center justify-between px-1 font-mono text-[11px] uppercase tracking-wider text-[#8B929C]">
                <span>Orchestration Topology</span>
                <span>Plan → Analysts → Synthesis → Verify / Repair → Approval</span>
              </div>
              <ConstellationDynamic topology={HERO_CONSTELLATION_TOPOLOGY} height={300} interactive />
            </div>
          </FadeIn>
        </div>
      </SpotlightGrid>

      <section aria-label="Architecture guarantees" className="grid gap-4 md:grid-cols-3">
        {ARCHITECTURE_PILLARS.map((pillar, idx) => (
          <FadeIn key={pillar.eyebrow} delay={0.04 * (idx + 1)}>
            <Card className="h-full border-[#23272E] bg-[#111317]">
              <CardHeader className="border-b border-[#23272E] pb-2.5">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#2DD4BF]">
                  {pillar.eyebrow}
                </p>
                <h3 className="mt-1 text-sm font-semibold tracking-tight text-[#E6E8EB]">
                  {pillar.title}
                </h3>
              </CardHeader>
              <CardContent className="text-xs leading-relaxed text-[#8B929C]">
                {pillar.body}
              </CardContent>
            </Card>
          </FadeIn>
        ))}
      </section>

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Recent research runs</CardTitle>
            <p className="mt-0.5 text-xs text-[#8B929C]">
              Live snapshot from the orchestration API at request time.
            </p>
          </div>
          <Link
            href="/research"
            className="font-mono text-xs text-[#2DD4BF] transition-colors hover:text-[#5EEAD4] hover:underline"
          >
            View all runs →
          </Link>
        </CardHeader>
        <CardContent>
          {!runsRes.ok ? (
            <div className="rounded-md border border-[#23272E] bg-[#16191E] px-4 py-3 text-xs text-[#8B929C]">
              Recent runs unavailable while the API is unreachable ({runsRes.error.code}). Start the API server or
              open the{" "}
              <Link href="/research" className="text-[#2DD4BF] underline">
                Research workbench
              </Link>{" "}
              once connected.
            </div>
          ) : recentRuns.length === 0 ? (
            <div className="rounded-md border border-[#23272E] bg-[#16191E] px-4 py-3 text-xs text-[#8B929C]">
              No research runs recorded yet.{" "}
              <Link href="/research" className="text-[#2DD4BF] underline">
                Compose your first run
              </Link>
              .
            </div>
          ) : (
            <ul className="divide-y divide-[#23272E]">
              {recentRuns.map((run) => (
                <li key={run.run_id} className="py-3 first:pt-0 last:pb-0">
                  <Link
                    href={`/research/${run.run_id}`}
                    className="group flex flex-col gap-2 rounded-md p-2 -mx-2 transition-colors hover:bg-[#16191E] sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={statusVariant(run.status)}>{statusLabel(run.status)}</Badge>
                        <span className="font-mono text-[11px] text-[#8B929C]">
                          {run.run_id.slice(0, 14)}…
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {run.issuer_ids.map((id) => (
                            <span
                              key={id}
                              className="rounded border border-[#23272E] bg-[#0A0B0D] px-1.5 py-0.5 font-mono text-[10px] text-[#E6E8EB]"
                            >
                              {id}
                            </span>
                          ))}
                        </div>
                      </div>
                      <p className="truncate text-sm text-[#E6E8EB] transition-colors group-hover:text-[#2DD4BF]">
                        {run.question}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#8B929C]">
                      {fmtTime(run.created_at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
