import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Check, Revision } from "@/lib/types";
import type { RunView } from "@/lib/run-view";

function Group({ title, checks, variant }: { title: string; checks: Check[]; variant: "accent" | "danger" | "warning" }) {
  if (checks.length === 0) return null;
  return (
    <section aria-label={title}>
      <h3 className="pb-1 text-xs font-semibold uppercase">{title} ({checks.length})</h3>
      <ul className="space-y-1">
        {checks.map((c, i) => (
          <li key={`${c.check}-${c.claim_id}-${i}`} className="flex flex-wrap items-baseline gap-1 text-xs" data-testid="check-row">
            <Badge variant={variant}>{c.passed ? "PASS" : c.hard ? "FAIL (blocking)" : "FAIL (advisory)"}</Badge>
            <span className="font-mono">{c.check}</span>
            {c.claim_id ? <span className="text-slate-600">[{c.claim_id}]</span> : null}
            <span className="text-slate-700">{c.detail}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function VerificationPanel({ revision, view }: { revision: Revision | null; view: RunView }) {
  const v = revision?.verification;
  return (
    <Card data-testid="verification-panel">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle>Verification</CardTitle>
        {v ? <Badge variant={v.passed ? "accent" : "danger"} data-testid="verification-result">{v.passed ? "PASSED" : "FAILED"}</Badge> : null}
        {v ? <span className="text-xs text-slate-600">repair cycle {v.repair_cycle}</span> : null}
      </CardHeader>
      <CardContent className="space-y-3">
        {view.verifications.length > 0 ? (
          <ol className="space-y-0.5 text-xs" aria-label="Verification history" data-testid="verification-history">
            {view.verifications.map((x) => (
              <li key={x.seq}>Cycle {x.repair_cycle ?? "?"}: {x.passed ? "passed" : "failed"} ({x.checks.length} checks{x.checks.some((c) => !c.passed && c.hard) ? ", blocking failures triggered a repair" : ""})</li>
            ))}
          </ol>
        ) : <p className="text-xs text-slate-600">Waiting for verification...</p>}
        {v ? (
          <>
            <Group title="Failed" variant="danger" checks={v.checks.filter((c) => !c.passed)} />
            <details><summary className="cursor-pointer text-xs font-semibold uppercase">Passed checks ({v.checks.filter((c) => c.passed).length})</summary><Group title="Passed" variant="accent" checks={v.checks.filter((c) => c.passed)} /></details>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
