import { ConstellationDynamic } from "@/components/constellation/constellation-dynamic";
import { AgentGraph2D } from "@/components/run/agent-graph-2d";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { StatusPulse } from "@/components/ui/motion-primitives";
import { buildAgentGraph, type AgentGraphTopology } from "@/lib/agent-graph-state";
import { fmtTime } from "@/lib/format";
import type { RunView } from "@/lib/run-view";
import type { RunRecord } from "@/lib/types";
import type { Conn } from "@/lib/use-run-events";

export const STATUS_LABEL: Record<string, string> = {
  queued: "QUEUED",
  running: "RUNNING",
  waiting_approval: "WAITING FOR APPROVAL",
  cancel_requested: "CANCEL REQUESTED",
  cancelled: "CANCELLED",
  failed: "FAILED",
  rejected: "REJECTED",
  published: "PUBLISHED",
};

const STATUS_VARIANT = (s: string) =>
  (s === "published"
    ? "accent"
    : s === "failed" || s === "rejected" || s === "cancelled"
      ? "danger"
      : s === "waiting_approval" || s === "cancel_requested"
        ? "warning"
        : "default") as "accent" | "danger" | "warning" | "default";

function BudgetBar({ used, max }: { used: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (used / max) * 100)) : 0;
  const high = pct >= 80;
  return (
    <div
      className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[#222228]"
      aria-hidden="true"
    >
      <div
        className={`h-full rounded-full transition-all duration-200 ${
          high ? "bg-[#FBBF24]" : "bg-[#A1A1AA]"
        }`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function RunHeader({
  run,
  status,
  view,
  conn,
  malformed,
  refreshError,
  topology,
}: {
  run: RunRecord;
  status: string;
  view: RunView;
  conn: Conn;
  malformed: number;
  refreshError: string | null;
  topology?: AgentGraphTopology;
}) {
  const b = run.budget;
  // Prefer the server ledger snapshot from the latest model.completed; fall back to summing events.
  const bu = view.budget;
  const calls = bu?.calls ?? view.calls;
  const maxCalls = bu?.max_calls ?? b.max_model_calls;
  const tokens = bu?.tokens ?? view.tokens;
  const maxTokens = bu?.max_tokens ?? b.max_total_tokens;
  const unknownCalls = bu?.unknown_usage_calls ?? view.unknownTokenCalls;
  const tokenText = `${tokens.toLocaleString("en-US")} / ${maxTokens.toLocaleString("en-US")}${
    unknownCalls ? ` (+${unknownCalls} call(s) with unknown usage)` : ""
  }`;
  const graph = topology ?? buildAgentGraph(view, run.issuer_ids, status);

  const connColor =
    conn === "live" ? "teal" : conn === "reconnecting" || conn === "connecting" ? "amber" : "muted";
  const connActive = conn === "live" || conn === "reconnecting" || conn === "connecting";

  return (
    <header
      className="space-y-3.5 rounded-lg border border-[#222228] bg-[#101013] p-4 text-[#F4F4F5]"
      data-testid="run-header"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
          <span>Run</span>
          <span className="font-mono text-xs text-[#A1A1AA]">{run.run_id}</span>
        </h2>
        <CopyButton value={run.run_id} label="Copy ID" />
        <Badge variant={STATUS_VARIANT(status)} data-testid="run-status">
          {STATUS_LABEL[status] ?? status}
        </Badge>
        <Badge variant={run.mode === "fixture" ? "default" : "warning"} data-testid="run-mode">
          {run.mode === "fixture" ? "FIXTURE MODE" : `LIVE MODEL ${run.model ?? "UNKNOWN"}`}
        </Badge>
        <span
          className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-[#A1A1AA]"
          data-testid="conn-state"
          aria-live="polite"
        >
          <StatusPulse color={connColor} active={connActive} />
          Event stream: {conn}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-[#F4F4F5]">{run.question}</p>

      <dl className="grid grid-cols-2 gap-3 rounded-md border border-[#222228] bg-[#16161B] p-3 text-xs md:grid-cols-4">
        <div>
          <dt className="text-xs font-medium text-[#71717A]">Issuers</dt>
          <dd className="mt-0.5 font-mono text-[#F4F4F5]">{run.issuer_ids.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-[#71717A]">As-of</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#F4F4F5]">{fmtTime(run.as_of)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-[#71717A]">Model calls (budget)</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#F4F4F5]" data-testid="budget-calls">
            {calls} / {maxCalls}
          </dd>
          <BudgetBar used={calls} max={maxCalls} />
        </div>
        <div>
          <dt className="text-xs font-medium text-[#71717A]">Tokens (budget)</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#F4F4F5]" data-testid="budget-tokens">
            {tokenText}
          </dd>
          <BudgetBar used={tokens} max={maxTokens} />
        </div>
      </dl>

      <div className="space-y-2">
        <AgentGraph2D topology={graph} />
        <details className="group rounded-md border border-[#222228] bg-[#09090B]" open>
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-1.5 text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]">
            <span>3D agent constellation</span>
            <span className="font-mono text-[11px] text-[#71717A] group-open:hidden">Expand</span>
            <span className="hidden font-mono text-[11px] text-[#71717A] group-open:inline">
              Collapse
            </span>
          </summary>
          <div className="border-t border-[#222228] p-1">
            <ConstellationDynamic topology={graph} height={180} />
          </div>
        </details>
      </div>

      {run.error ? (
        <p
          role="alert"
          className="rounded border border-[#F87171]/35 bg-[#F87171]/10 p-2.5 text-xs text-[#F87171]"
        >
          Run error: {run.error}
        </p>
      ) : null}
      {status === "cancelled" ? (
        <p className="rounded border border-[#222228] bg-[#16161B] p-2.5 text-xs text-[#A1A1AA]">
          This run was cancelled. Partial results below are not a published report.
        </p>
      ) : null}
      {refreshError ? (
        <p
          role="alert"
          className="rounded border border-[#FBBF24]/35 bg-[#FBBF24]/10 p-2.5 text-xs text-[#FBBF24]"
        >
          Could not refresh run state: {refreshError}. Showing the last known state.
        </p>
      ) : null}
      {malformed > 0 ? (
        <p className="font-mono text-xs text-[#FBBF24]">
          {malformed} malformed event(s) ignored.
        </p>
      ) : null}
    </header>
  );
}
