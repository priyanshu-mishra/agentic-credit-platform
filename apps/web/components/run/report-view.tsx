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

const MATRIX_COLUMNS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "gross_leverage", label: "Gross leverage" },
  { key: "net_leverage", label: "Net leverage" },
  { key: "interest_coverage", label: "Interest coverage" },
  { key: "liquidity_ratio", label: "Liquidity ratio" },
  { key: "fcf_ltm", label: "Free cash flow (LTM)" },
];

function Missing({ id }: { id: string }) {
  return (
    <span role="alert" className="text-xs font-medium text-[#FF5A45]">
      Calculation {id.slice(0, 13)} is missing from this revision; no number is shown.
    </span>
  );
}

const NumFrom = ({ c }: { c: CalcSummary }) => (
  <Num output={c.output} unit={c.unit} warnings={c.warnings} />
);

function PeerComparisonMatrix({
  issuerIds,
  calcs,
  onOpen,
}: {
  issuerIds: string[];
  calcs: Record<string, CalcSummary>;
  onOpen: (id: string) => void;
}) {
  const allCalcs = Object.values(calcs);
  if (allCalcs.length === 0) return null;

  // Deterministic issuer order: report issuer_ids first, then any remaining issuers in calculations.
  const issuers: string[] = [];
  for (const id of issuerIds) {
    if (!issuers.includes(id)) issuers.push(id);
  }
  for (const c of allCalcs) {
    if (!issuers.includes(c.issuer_id)) issuers.push(c.issuer_id);
  }

  // Pivot calculations by issuer_id -> metric -> CalcSummary (never computing or inventing values).
  const byIssuer = new Map<string, Map<string, CalcSummary>>();
  for (const c of allCalcs) {
    let row = byIssuer.get(c.issuer_id);
    if (!row) {
      row = new Map<string, CalcSummary>();
      byIssuer.set(c.issuer_id, row);
    }
    const existing = row.get(c.metric);
    if (!existing || c.period_label >= existing.period_label) {
      row.set(c.metric, c);
    }
  }

  const hasAnyCell = issuers.some((issuer) => {
    const row = byIssuer.get(issuer);
    return row ? MATRIX_COLUMNS.some((col) => row.has(col.key)) : false;
  });

  if (!hasAnyCell) return null;

  return (
    <section
      aria-label="Horizontal peer comparison matrix"
      data-testid="peer-comparison-matrix"
      className="space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#A8A69F]">
          Peer Comparison Matrix
        </h3>
        <span className="font-mono text-[11px] text-[#8C8A84]">
          Click any figure to inspect calculation &amp; SEC evidence
        </span>
      </div>

      <div className="overflow-x-auto rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608]">
        <table className="w-full min-w-[640px] border-collapse text-xs">
          <thead>
            <tr className="border-b border-[rgba(237,234,227,0.13)] bg-[#0A0C10]">
              <th
                scope="col"
                className="px-3 py-2 text-left font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#8C8A84]"
              >
                Issuer
              </th>
              {MATRIX_COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className="px-3 py-2 text-right font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-[#8C8A84]"
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgba(237,234,227,0.1)]">
            {issuers.map((issuer) => {
              const row = byIssuer.get(issuer);
              return (
                <tr key={issuer} className="transition-colors hover:bg-[#0A0C10]">
                  <th
                    scope="row"
                    className="px-3 py-2.5 text-left font-mono text-xs font-semibold text-[#EDEAE3]"
                  >
                    {issuer}
                  </th>
                  {MATRIX_COLUMNS.map((col) => {
                    const calc = row?.get(col.key);
                    if (!calc) {
                      return (
                        <td
                          key={col.key}
                          className="px-3 py-2.5 text-right font-readout font-mono text-xs tabular-nums text-[#8C8A84]"
                        >
                          —
                        </td>
                      );
                    }
                    return (
                      <td key={col.key} className="px-3 py-2 text-right align-top">
                        <button
                          type="button"
                          onClick={() => onOpen(calc.calculation_id)}
                          aria-label={`Inspect ${issuer} ${col.label} (${calc.period_label})`}
                          className="group inline-flex flex-col items-end rounded-[2px] border border-transparent px-1.5 py-0.5 text-right transition-colors hover:border-[rgba(69,224,188,0.35)] hover:bg-[#11151C] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#45E0BC]"
                        >
                          <span className="font-readout tabular-nums">
                            <NumFrom c={calc} />
                          </span>
                          <span className="font-mono text-[10px] text-[#8C8A84] group-hover:text-[#45E0BC]">
                            {calc.period_label}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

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
      className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-3.5 text-sm transition-colors duration-150 hover:border-[rgba(237,234,227,0.28)]"
      data-testid="claim-card"
      data-claim-id={claim.claim_id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#0A0C10] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#EDEAE3]">
            {claim.issuer_id}
          </span>
          <span className="text-xs font-medium text-[#EDEAE3]">{metricLabel(claim.metric)}</span>
        </div>
        <span className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] px-2 py-0.5 font-mono text-[11px] text-[#8C8A84]">
          {claim.period_label}
        </span>
      </div>

      <div className="py-2 font-readout text-lg leading-tight text-[#EDEAE3]">
        {calc ? <NumFrom c={calc} /> : <Missing id={claim.calculation_id} />}
      </div>

      <div className="space-y-0.5">
        <p className="text-[11px] font-medium text-[#8C8A84]">
          Analyst wording · figures verified against calculations
        </p>
        <p className="text-xs leading-relaxed text-[#A8A69F]">{claim.statement}</p>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[rgba(237,234,227,0.13)] pt-2 text-xs">
        <span className="text-xs font-medium text-[#8C8A84]">Citations</span>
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
      className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-3.5 text-sm transition-colors duration-150 hover:border-[rgba(237,234,227,0.28)]"
      data-testid="claim-card"
      data-claim-id={claim.claim_id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="default" className="normal-case tracking-normal">
            Comparison
          </Badge>
          <span className="text-xs font-medium text-[#EDEAE3]">{metricLabel(claim.metric)}</span>
        </div>
        <span className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] px-2 py-0.5 font-mono text-[11px] text-[#8C8A84]">
          {claim.period_basis}
        </span>
      </div>

      <div className="my-2.5 overflow-x-auto rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10]">
        <table className="w-full border-collapse text-xs">
          <tbody className="divide-y divide-[rgba(237,234,227,0.1)]">
            {claim.calculation_ids.map((id) => {
              const calc = calcs[id];
              return (
                <tr key={id} className="hover:bg-[#11151C]">
                  <th scope="row" className="px-3 py-2 text-left font-medium text-[#EDEAE3]">
                    {calc ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#EDEAE3]">
                          {calc.issuer_id}
                        </span>
                        <span className="font-mono text-[11px] text-[#8C8A84]">
                          ({calc.period_label})
                        </span>
                      </span>
                    ) : (
                      <span className="font-mono text-[#8C8A84]">?</span>
                    )}
                  </th>
                  <td className="px-3 py-2 text-right font-readout tabular-nums text-[#EDEAE3]">
                    {calc ? <NumFrom c={calc} /> : <Missing id={id} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="space-y-0.5">
        <p className="text-[11px] font-medium text-[#8C8A84]">
          Analyst wording · figures verified against calculations
        </p>
        <p className="text-xs leading-relaxed text-[#A8A69F]">{claim.statement}</p>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[rgba(237,234,227,0.13)] pt-2 text-xs">
        <span className="text-xs font-medium text-[#8C8A84]">Citations</span>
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
        <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#A8A69F]">
          {title}
        </h3>
        <span className="font-readout font-mono text-xs tabular-nums text-[#8C8A84]">
          {claims.length}
        </span>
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
      <Card
        className="rounded-[2px] border-[rgba(237,234,227,0.13)] bg-[#0A0C10] text-[#EDEAE3]"
        data-testid="report-empty"
      >
        <CardHeader className="border-[rgba(237,234,227,0.13)]">
          <CardTitle className="text-[13px] font-medium text-[#A8A69F]">Report</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-[#8C8A84]">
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
    <Card
      className="rounded-[2px] border-[rgba(237,234,227,0.13)] bg-[#0A0C10] text-[#EDEAE3]"
      data-testid="report-view"
    >
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-[rgba(237,234,227,0.13)]">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-sm font-semibold text-[#EDEAE3]">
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
            className="break-all font-mono text-[11px] text-[#8C8A84]"
            data-testid="revision-hash"
          >
            {revision.revision_hash}
          </span>
          <CopyButton value={revision.revision_hash} label="Copy" />
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <FadeIn className="space-y-4">
          <div className="rounded-[2px] border border-[rgba(237,234,227,0.13)] border-l-2 border-l-[#45E0BC] bg-[#050608] px-4 py-3">
            <p className="mb-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[#A8A69F]">
              Executive summary
            </p>
            <p className="text-sm leading-relaxed text-[#EDEAE3]">{r.summary}</p>
          </div>

          <PeerComparisonMatrix
            issuerIds={r.issuer_ids}
            calcs={revision.calculations}
            onOpen={onOpen}
          />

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
                          ? "text-[13px] font-medium text-[#FFB020]"
                          : "text-[13px] font-medium text-[#A8A69F]"
                      }
                    >
                      {label}
                    </h3>
                    <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-[#A8A69F] marker:text-[#8C8A84]">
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
