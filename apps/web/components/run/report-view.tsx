import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Num } from "@/components/num";
import { CitationChip } from "@/components/run/evidence-drawer";
import { metricLabel } from "@/lib/format";
import type { CalcSummary, Claim, Revision } from "@/lib/types";

const STATE_LABEL = { draft: "DRAFT", verified: "VERIFIED (awaiting approval)", rejected: "REJECTED", published: "PUBLISHED" } as const;

function Missing({ id }: { id: string }) {
  return <span role="alert" className="text-red-800">Calculation {id.slice(0, 13)} is missing from this revision; no number is shown.</span>;
}
const NumFrom = ({ c }: { c: CalcSummary }) => <Num output={c.output} unit={c.unit} warnings={c.warnings} />;

function ClaimCard({ claim, calcs, onOpen }: { claim: Claim; calcs: Record<string, CalcSummary>; onOpen: (id: string) => void }) {
  return (
    <li className="rounded border border-slate-300 bg-white p-3 text-sm" data-testid="claim-card" data-claim-id={claim.claim_id}>
      {claim.kind === "metric" ? (
        <>
          <p className="text-xs uppercase text-slate-600">{claim.issuer_id} / {metricLabel(claim.metric)} / {claim.period_label}</p>
          <p className="py-1 text-base">{calcs[claim.calculation_id] ? <NumFrom c={calcs[claim.calculation_id]} /> : <Missing id={claim.calculation_id} />}</p>
        </>
      ) : (
        <>
          <p className="text-xs uppercase text-slate-600">Comparison / {metricLabel(claim.metric)} / {claim.period_basis}</p>
          <table className="my-1 text-xs"><tbody>
            {claim.calculation_ids.map((id) => (
              <tr key={id}>
                <th scope="row" className="pr-3 text-left font-semibold">{calcs[id] ? `${calcs[id].issuer_id} (${calcs[id].period_label})` : "?"}</th>
                <td>{calcs[id] ? <NumFrom c={calcs[id]} /> : <Missing id={id} />}</td>
              </tr>
            ))}
          </tbody></table>
        </>
      )}
      <p className="text-slate-700"><span className="text-xs text-slate-500">Draft statement: </span>{claim.statement}</p>
      <p className="flex flex-wrap items-center gap-1 pt-1 text-xs"><span className="text-slate-600">Citations:</span>
        {(claim.kind === "metric" ? [claim.calculation_id] : claim.calculation_ids).map((id) => <CitationChip key={id} calculationId={id} onOpen={onOpen} />)}
      </p>
    </li>
  );
}

export function ReportView({ revision, onOpen }: { revision: Revision | null; onOpen: (id: string) => void }) {
  if (!revision) return <Card data-testid="report-empty"><CardHeader><CardTitle>Report</CardTitle></CardHeader><CardContent className="text-slate-600">No report revision yet. It appears after synthesis and verification.</CardContent></Card>;
  const r = revision.report;
  return (
    <Card data-testid="report-view">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle>Report revision {revision.revision}</CardTitle>
        <Badge variant={revision.state === "published" ? "accent" : revision.state === "rejected" ? "danger" : "warning"} data-testid="report-state">{STATE_LABEL[revision.state]}</Badge>
        <span className="break-all font-mono text-xs text-slate-600" data-testid="revision-hash">{revision.revision_hash}</span>
      </CardHeader>
      <CardContent className="space-y-3">
        <p>{r.summary}</p>
        <ul className="space-y-2">{r.claims.map((c) => <ClaimCard key={c.claim_id} claim={c} calcs={revision.calculations} onOpen={onOpen} />)}</ul>
        {[["Warnings", r.warnings], ["Comparability notes", r.comparability_notes], ["Assumptions", r.assumptions]].map(([label, items]) =>
          (items as string[]).length > 0 ? (
            <section key={label as string}><h3 className="text-xs font-semibold uppercase">{label as string}</h3><ul className="list-disc pl-5 text-xs">{(items as string[]).map((x) => <li key={x}>{x}</li>)}</ul></section>
          ) : null,
        )}
      </CardContent>
    </Card>
  );
}
