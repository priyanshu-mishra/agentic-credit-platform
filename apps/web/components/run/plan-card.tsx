import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { metricLabel } from "@/lib/format";
import type { RunView } from "@/lib/run-view";
import type { Plan } from "@/lib/types";

/** PlanOutput: analyst tasks per issuer, then compare tasks listing their dependencies. */
export function PlanCard({ plan, view }: { plan: Plan | null; view: RunView }) {
  if (!plan) {
    return (
      <Card><CardHeader><CardTitle>Plan</CardTitle></CardHeader>
        <CardContent className="text-slate-600">{view.planInvalid ? "The plan event had an unrecognised shape and is not shown." : "Waiting for the planner..."}</CardContent></Card>
    );
  }
  const done = (t: Plan["tasks"][number]) =>
    t.kind === "analyze_issuer" ? view.nodes.some((n) => n.node === "analyst" && n.branch === t.issuer_id && n.end !== null) : view.nodes.some((n) => n.node === "synthesis" && n.end !== null);
  const ordered = [...plan.tasks.filter((t) => t.kind === "analyze_issuer"), ...plan.tasks.filter((t) => t.kind !== "analyze_issuer")];
  return (
    <Card data-testid="plan-card">
      <CardHeader><CardTitle>Plan</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        <p data-testid="plan-rationale">{plan.rationale}</p>
        <p className="flex flex-wrap items-center gap-1 text-xs"><span className="text-slate-600">Focus metrics:</span>
          {plan.focus_metrics.map((m) => <Badge key={m} variant="accent" className="normal-case tracking-normal" data-testid="focus-chip">{metricLabel(m)}</Badge>)}
        </p>
        <ol className="space-y-1">
          {ordered.map((t) => (
            <li key={t.task_id} className="flex flex-wrap items-baseline gap-2 text-xs" data-testid="plan-step" style={{ paddingLeft: t.depends_on.length ? "1.25rem" : 0 }}>
              <span className="font-mono font-medium">{t.task_id}</span>
              <span>{t.kind === "analyze_issuer" ? `Analyse ${t.issuer_id ?? "?"}` : `Compare ${plan.issuer_ids.join(", ")}`}</span>
              <span className={done(t) ? "text-teal-800" : "text-slate-600"}>{done(t) ? "[done]" : "[pending]"}</span>
              {t.depends_on.length ? <span className="text-slate-500">depends on {t.depends_on.join(", ")}</span> : <span className="text-slate-500">runs in parallel</span>}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
