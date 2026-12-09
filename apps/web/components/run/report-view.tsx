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
    <span role="alert" className="text-xs font-medium text-[#F87171]">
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
      className="rounded-md border border-[#222228] bg-[#16161B] p-3.5 text-sm transition-colors duration-150 hover:border-[#2E2E36]"
      data-testid="claim-card"
      data-claim-id={claim.claim_id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-[#222228] bg-[#101013] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#F4F4F5]">
            {claim.issuer_id}
          </span>
          <span className="text-xs font-medium text-[#D4D4D8]">{metricLabel(claim.metric)}</span>
        </div>
        <span className="rounded border border-[#222228] bg-[#101013] px-2 py-0.5 font-mono text-[11px] text-[#71717A]">
          {claim.period_label}
        </span>
      </div>

      <div className="py-2 text-lg leading-tight text-[#F4F4F5]">
        {calc ? <NumFrom c={calc} /> : <Missing id={claim.calculation_id} />}
      </div>

      <div className="space-y-0.5">
        <p className="text-[11px] font-medium text-[#71717A]">
          Analyst wording · figures verified against calculations
        </p>
        <p className="text-xs leading-relaxed text-[#D4D4D8]">{claim.statement}</p>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#222228] pt-2 text-xs">
        <span className="text-xs font-medium text-[#71717A]">Citations</span>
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
      className="rounded-md border border-[#222228] bg-[#16161B] p-3.5 text-sm transition-colors duration-150 hover:border-[#2E2E36]"
      data-testid="claim-card"
      data-claim-id={claim.claim_id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="normal-case tracking-normal">
            Comparison
          </Badge>
          <span className="text-xs font-medium text-[#D4D4D8]">{metricLabel(claim.metric)}</span>
        </div>
        <span className="rounded border border-[#222228] bg-[#101013] px-2 py-0.5 font-mono text-[11px] text-[#71717A]">
          {claim.period_basis}
        </span>
      </div>

      <div className="my-2.5 overflow-x-auto rounded border border-[#222228] bg-[#09090B]">
        <table className="w-full border-collapse text-xs">
          <tbody className="divide-y divide-[#222228]">
            {claim.calculation_ids.map((id) => {
              const calc = calcs[id];
              return (
                <tr key={id} className="hover:bg-[#16161B]">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-[#F4F4F5]">
                    {calc ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#F4F4F5]">
                          {calc.issuer_id}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A]">
                          ({calc.period_label})
                        </span>
                      </span>
                    ) : (
                      <span className="font-mono text-[#71717A]">?</span>
                    )}
                  </th>
                  <td className="px-3 py-2 text-right tabular-nums text-[#F4F4F5]">
                    {calc ? <NumFrom c={calc} /> : <Missing id={id} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-0.5">
        <p className="text-[11px] font-medium text-[#71717A]">
          Analyst wording · figures verified against calculations
        </p>
        <p className="text-xs leading-relaxed text-[#D4D4D8]">{claim.statement}</p>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#222228] pt-2 text-xs">
        <span className="text-xs font-medium text-[#71717A]">Citations</span>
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
        <h3 className="text-[13px] font-medium text-[#A1A1AA]">{title}</h3>
        <span className="font-mono text-xs tabular-nums text-[#71717A]">{claims.length}</span>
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
      <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]" data-testid="report-empty">
        <CardHeader className="border-[#222228]">
          <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">Report</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[#71717A]">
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
    <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]" data-testid="report-view">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-[#222228]">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-sm font-semibold text-[#F4F4F5]">
            Report revision {revision.revision}
          </CardTitle>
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
            className="break-all font-mono text-[11px] text-[#71717A]"
            data-testid="revision-hash"
          >
            {revision.revision_hash}
          </span>
          <CopyButton value={revision.revision_hash} label="Copy" />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <FadeIn className="space-y-4">
          <div className="rounded-md border border-[#222228] border-l-2 border-l-[#71717A] bg-[#16161B] px-4 py-3">
            <p className="mb-1 text-xs font-medium text-[#A1A1AA]">Executive summary</p>
            <p className="text-sm leading-relaxed text-[#F4F4F5]">{r.summary}</p>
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
                          ? "text-[13px] font-medium text-[#FBBF24]"
                          : "text-[13px] font-medium text-[#A1A1AA]"
                      }
                    >
                      {label}
                    </h3>
                    <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#D4D4D8] marker:text-[#52525B]">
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
