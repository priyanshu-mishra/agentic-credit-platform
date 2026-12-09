import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { metricLabel } from "@/lib/format";
import type { RunView } from "@/lib/run-view";
import type { Plan } from "@/lib/types";

/** PlanOutput: analyst tasks per issuer, then compare tasks listing their dependencies. */
export function PlanCard({ plan, view }: { plan: Plan | null; view: RunView }) {
  if (!plan) {
    return (
      <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]">
        <CardHeader className="border-[#222228]">
          <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">Plan</CardTitle>
        </CardHeader>
        <CardContent className="text-xs text-[#71717A]">
          {view.planInvalid
            ? "The plan event had an unrecognised shape and is not shown."
            : "Waiting for the planner..."}
        </CardContent>
      </Card>
    );
  }

  const done = (t: Plan["tasks"][number]) =>
    t.kind === "analyze_issuer"
      ? view.nodes.some((n) => n.node === "analyst" && n.branch === t.issuer_id && n.end !== null)
      : view.nodes.some((n) => n.node === "synthesis" && n.end !== null);

  const ordered = [
    ...plan.tasks.filter((t) => t.kind === "analyze_issuer"),
    ...plan.tasks.filter((t) => t.kind !== "analyze_issuer"),
  ];

  return (
    <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]" data-testid="plan-card">
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-[#222228]">
        <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">Plan</CardTitle>
        <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
          {ordered.filter(done).length} / {ordered.length} tasks complete
        </span>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm leading-relaxed text-[#F4F4F5]" data-testid="plan-rationale">
          {plan.rationale}
        </p>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[#A1A1AA]">Focus metrics:</span>
          {plan.focus_metrics.map((m) => (
            <Badge
              key={m}
              variant="default"
              className="border-[#222228] bg-[#16161B] font-sans text-[11px] font-medium normal-case tracking-normal text-[#D4D4D8]"
              data-testid="focus-chip"
            >
              {metricLabel(m)}
            </Badge>
          ))}
        </div>

        <ol className="space-y-1.5 rounded-md border border-[#222228] bg-[#09090B] p-2.5">
          {ordered.map((t) => {
            const isDone = done(t);
            return (
              <li
                key={t.task_id}
                className="flex flex-wrap items-baseline gap-2 text-xs"
                data-testid="plan-step"
                style={{ paddingLeft: t.depends_on.length ? "1.25rem" : 0 }}
              >
                <span
                  className={`inline-block size-1.5 shrink-0 rounded-full ${
                    isDone ? "bg-[#34D399]" : "bg-[#52525B]"
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono font-medium text-[#F4F4F5]">{t.task_id}</span>
                <span className="text-[#D4D4D8]">
                  {t.kind === "analyze_issuer"
                    ? `Analyse ${t.issuer_id ?? "?"}`
                    : `Compare ${plan.issuer_ids.join(", ")}`}
                </span>
                <span className={`font-mono ${isDone ? "text-[#34D399]" : "text-[#71717A]"}`}>
                  {isDone ? "[done]" : "[pending]"}
                </span>
                {t.depends_on.length ? (
                  <span className="font-mono text-[11px] text-[#71717A]">
                    depends on {t.depends_on.join(", ")}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-[#71717A]">runs in parallel</span>
                )}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
