import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { FadeIn } from "@/components/ui/motion-primitives";
import { Separator } from "@/components/ui/separator";
import { Num } from "@/components/num";
import { CitationChip } from "@/components/run/evidence-drawer";
import { metricLabel } from "@/lib/format";
import type { CalcSummary, Claim, ComparisonClaim, MetricClaim, Revision } from "@/lib/types";

const STATE_LABEL = {
  draft: "DRAFT",
  verified: "VERIFIED (awaiting approval)",
  rejected: "REJECTED",
  published: "PUBLISHED",
} as const;

function Missing({ id }: { id: string }) {
  return (
    <span role="alert" className="text-xs font-medium text-[#FCA5A5]">
      Calculation {id.slice(0, 13)} is missing from this revision; no number is shown.
    </span>
  );
}

const NumFrom = ({ c }: { c: CalcSummary }) => (
  <Num output={c.output} unit={c.unit} warnings={c.warnings} />
);

function MetricClaimCard({
  claim,
  calcs,
  onOpen,
}: {
  claim: MetricClaim;
  calcs: Record<string, CalcSummary>;
  onOpen: (id: string) => void;
}) {
  const calc = calcs[claim.calculation_id];
  return (
    <li
      className="rounded-md border border-[#23272E] bg-[#16191E] p-3.5 text-sm transition-colors duration-150 hover:border-[#323842]"
      data-testid="claim-card"
      data-claim-id={claim.claim_id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-[#2D333D] bg-[#111317] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2DD4BF]">
            {claim.issuer_id}
          </span>
          <span className="text-xs font-medium text-[#E6E8EB]">{metricLabel(claim.metric)}</span>
        </div>
        <span className="rounded border border-[#23272E] bg-[#111317] px-2 py-0.5 font-mono text-[11px] text-[#8B929C]">
          {claim.period_label}
        </span>
      </div>

      <div className="py-2 text-lg leading-tight">
        {calc ? <NumFrom c={calc} /> : <Missing id={claim.calculation_id} />}
      </div>

      <p className="text-xs leading-relaxed text-[#C8CDD5]">
        <span className="font-medium text-[#8B929C]">Draft statement: </span>
        {claim.statement}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#23272E]/80 pt-2 text-xs">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[#8B929C]">Citations</span>
        <CitationChip calculationId={claim.calculation_id} onOpen={onOpen} />
      </div>
    </li>
  );
}

function ComparisonClaimCard({
  claim,
  calcs,
  onOpen,
}: {
  claim: ComparisonClaim;
  calcs: Record<string, CalcSummary>;
  onOpen: (id: string) => void;
}) {
  return (
    <li
      className="rounded-md border border-[#23272E] bg-[#16191E] p-3.5 text-sm transition-colors duration-150 hover:border-[#323842]"
      data-testid="claim-card"
      data-claim-id={claim.claim_id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="indigo">Comparison</Badge>
          <span className="text-xs font-medium text-[#E6E8EB]">{metricLabel(claim.metric)}</span>
        </div>
        <span className="rounded border border-[#23272E] bg-[#111317] px-2 py-0.5 font-mono text-[11px] text-[#8B929C]">
          {claim.period_basis}
        </span>
      </div>

      <div className="my-2.5 overflow-x-auto rounded border border-[#23272E] bg-[#0A0B0D]/70">
        <table className="w-full border-collapse text-xs">
          <tbody className="divide-y divide-[#23272E]">
            {claim.calculation_ids.map((id) => {
              const calc = calcs[id];
              return (
                <tr key={id} className="hover:bg-[#16191E]/60">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-[#E6E8EB]">
                    {calc ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#2DD4BF]">{calc.issuer_id}</span>
                        <span className="font-mono text-[11px] text-[#8B929C]">({calc.period_label})</span>
                      </span>
                    ) : (
                      <span className="font-mono text-[#8B929C]">?</span>
                    )}
                  </th>
                  <td className="px-3 py-2 text-right">
                    {calc ? <NumFrom c={calc} /> : <Missing id={id} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="text-xs leading-relaxed text-[#C8CDD5]">
        <span className="font-medium text-[#8B929C]">Draft statement: </span>
        {claim.statement}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#23272E]/80 pt-2 text-xs">
        <span className="font-mono text-[11px] uppercase tracking-wider text-[#8B929C]">Citations</span>
        {claim.calculation_ids.map((id) => (
          <CitationChip key={id} calculationId={id} onOpen={onOpen} />
        ))}
      </div>
    </li>
  );
}

function ClaimSection({
  title,
  claims,
  calcs,
  onOpen,
}: {
  title: string;
  claims: Claim[];
  calcs: Record<string, CalcSummary>;
  onOpen: (id: string) => void;
}) {
  if (claims.length === 0) return null;
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]">
          {title}
        </h3>
        <span className="font-mono text-[11px] tabular-nums text-[#8B929C]">{claims.length}</span>
      </div>
      <ul className="space-y-2.5">
        {claims.map((c) =>
          c.kind === "metric" ? (
            <MetricClaimCard key={c.claim_id} claim={c} calcs={calcs} onOpen={onOpen} />
          ) : (
            <ComparisonClaimCard key={c.claim_id} claim={c} calcs={calcs} onOpen={onOpen} />
          ),
        )}
      </ul>
    </section>
  );
}

export function ReportView({
  revision,
  onOpen,
}: {
  revision: Revision | null;
  onOpen: (id: string) => void;
}) {
  if (!revision) {
    return (
      <Card data-testid="report-empty">
        <CardHeader>
          <CardTitle>Report</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[#8B929C]">
          No report revision yet. It appears after synthesis and verification.
        </CardContent>
      </Card>
    );
  }

  const r = revision.report;
  const metricClaims = r.claims.filter((c): c is MetricClaim => c.kind === "metric");
  const comparisonClaims = r.claims.filter((c): c is ComparisonClaim => c.kind === "comparison");
  const allFooterSections: Array<{ label: string; items: string[]; tone: "warning" | "muted" }> = [
    { label: "Warnings", items: r.warnings, tone: "warning" },
    { label: "Comparability notes", items: r.comparability_notes, tone: "muted" },
    { label: "Assumptions", items: r.assumptions, tone: "muted" },
  ];
  const footerSections = allFooterSections.filter((s) => s.items.length > 0);

  return (
    <Card data-testid="report-view">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>Report revision {revision.revision}</CardTitle>
          <Badge
            variant={
              revision.state === "published"
                ? "accent"
                : revision.state === "rejected"
                  ? "danger"
                  : "warning"
            }
            data-testid="report-state"
          >
            {STATE_LABEL[revision.state]}
          </Badge>
        </div>
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className="break-all font-mono text-[11px] text-[#8B929C]"
            data-testid="revision-hash"
          >
            {revision.revision_hash}
          </span>
          <CopyButton value={revision.revision_hash} label="Copy" />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <FadeIn className="space-y-4">
          <div className="rounded-r-md border border-[#23272E] border-l-2 border-l-[#2DD4BF]/75 bg-[#16191E]/85 px-4 py-3">
            <p className="mb-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#2DD4BF]">
              Executive summary
            </p>
            <p className="text-sm leading-relaxed text-[#E6E8EB]">{r.summary}</p>
          </div>

          <ClaimSection
            title="Metric claims"
            claims={metricClaims}
            calcs={revision.calculations}
            onOpen={onOpen}
          />

          <ClaimSection
            title="Peer comparison claims"
            claims={comparisonClaims}
            calcs={revision.calculations}
            onOpen={onOpen}
          />

          {footerSections.length > 0 ? (
            <>
              <Separator />
              <div className="space-y-3">
                {footerSections.map(({ label, items, tone }) => (
                  <section key={label} className="space-y-1.5">
                    <h3
                      className={
                        tone === "warning"
                          ? "font-mono text-[11px] font-semibold uppercase tracking-wider text-[#FBBF24]"
                          : "font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]"
                      }
                    >
                      {label}
                    </h3>
                    <ul className="space-y-1 pl-4 text-xs leading-relaxed text-[#C8CDD5] list-disc marker:text-[#3E4652]">
                      {items.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </>
          ) : null}
        </FadeIn>
      </CardContent>
    </Card>
  );
}
