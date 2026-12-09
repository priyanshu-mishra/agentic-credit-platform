import { Badge } from "@/components/ui/badge";
import { fmtTime } from "@/lib/format";
import type { RunRecord } from "@/lib/types";
import type { Conn } from "@/lib/use-run-events";
import type { RunView } from "@/lib/run-view";

export const STATUS_LABEL: Record<string, string> = {
  queued: "QUEUED", running: "RUNNING", waiting_approval: "WAITING FOR APPROVAL", cancel_requested: "CANCEL REQUESTED",
  cancelled: "CANCELLED", failed: "FAILED", rejected: "REJECTED", published: "PUBLISHED",
};
const STATUS_VARIANT = (s: string) => (s === "published" ? "accent" : s === "failed" || s === "rejected" || s === "cancelled" ? "danger" : s === "waiting_approval" || s === "cancel_requested" ? "warning" : "default") as "accent" | "danger" | "warning" | "default";

export function RunHeader({ run, status, view, conn, malformed, refreshError }: { run: RunRecord; status: string; view: RunView; conn: Conn; malformed: number; refreshError: string | null }) {
  const b = run.budget;
  // Prefer the server ledger snapshot from the latest model.completed; fall back to summing events.
  const bu = view.budget;
  const calls = bu?.calls ?? view.calls, maxCalls = bu?.max_calls ?? b.max_model_calls;
  const unknownCalls = bu?.unknown_usage_calls ?? view.unknownTokenCalls;
  const tokenText = `${(bu?.tokens ?? view.tokens).toLocaleString("en-US")} / ${(bu?.max_tokens ?? b.max_total_tokens).toLocaleString("en-US")}${unknownCalls ? ` (+${unknownCalls} call(s) with unknown usage)` : ""}`;
  return (
    <header className="space-y-2 rounded-md border border-slate-300 bg-white p-3" data-testid="run-header">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">Run <span className="font-mono text-xs">{run.run_id}</span></h2>
        <Badge variant={STATUS_VARIANT(status)} data-testid="run-status">{STATUS_LABEL[status] ?? status}</Badge>
        <Badge variant={run.mode === "fixture" ? "accent" : "warning"} data-testid="run-mode">
          {run.mode === "fixture" ? "FIXTURE MODE" : `LIVE MODEL ${run.model ?? "UNKNOWN"}`}
        </Badge>
        <span className="ml-auto text-xs text-slate-600" data-testid="conn-state" aria-live="polite">Event stream: {conn}</span>
      </div>
      <p className="text-sm">{run.question}</p>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs md:grid-cols-4">
        <div><dt className="text-slate-600">Issuers</dt><dd>{run.issuer_ids.join(", ")}</dd></div>
        <div><dt className="text-slate-600">As-of</dt><dd>{fmtTime(run.as_of)}</dd></div>
        <div><dt className="text-slate-600">Model calls (budget)</dt><dd data-testid="budget-calls">{calls} / {maxCalls}</dd></div>
        <div><dt className="text-slate-600">Tokens (budget)</dt><dd data-testid="budget-tokens">{tokenText}</dd></div>
      </dl>
      {run.error ? <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-xs text-red-900">Run error: {run.error}</p> : null}
      {status === "cancelled" ? <p className="rounded border border-slate-400 bg-slate-100 p-2 text-xs">This run was cancelled. Partial results below are not a published report.</p> : null}
      {refreshError ? <p role="alert" className="rounded border border-amber-600 bg-amber-50 p-2 text-xs text-amber-900">Could not refresh run state: {refreshError}. Showing the last known state.</p> : null}
      {malformed > 0 ? <p className="text-xs text-amber-900">{malformed} malformed event(s) ignored.</p> : null}
    </header>
  );
}
