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
      className="mt-1.5 h-[3px] w-full overflow-hidden rounded-full bg-[#23272E]"
      aria-hidden="true"
    >
      <div
        className={`h-full rounded-full transition-all duration-200 ${
          high ? "bg-[#F59E0B]" : "bg-[#2DD4BF]"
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
      className="space-y-3 rounded-md border border-[#23272E] bg-[#111317] p-4 text-[#E6E8EB]"
      data-testid="run-header"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#E6E8EB]">
          <span>Run</span>
          <span className="font-mono text-xs text-[#C8CDD5]">{run.run_id}</span>
        </h2>
        <CopyButton value={run.run_id} label="Copy ID" />
        <Badge variant={STATUS_VARIANT(status)} data-testid="run-status">
          {STATUS_LABEL[status] ?? status}
        </Badge>
        <Badge variant={run.mode === "fixture" ? "accent" : "warning"} data-testid="run-mode">
          {run.mode === "fixture" ? "FIXTURE MODE" : `LIVE MODEL ${run.model ?? "UNKNOWN"}`}
        </Badge>
        <span
          className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-[#8B929C]"
          data-testid="conn-state"
          aria-live="polite"
        >
          <StatusPulse color={connColor} active={connActive} />
          Event stream: {conn}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-[#E6E8EB]">{run.question}</p>

      <dl className="grid grid-cols-2 gap-3 rounded border border-[#23272E] bg-[#16191E]/70 p-3 text-xs md:grid-cols-4">
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-[#8B929C]">Issuers</dt>
          <dd className="mt-0.5 font-mono text-[#E6E8EB]">{run.issuer_ids.join(", ")}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-[#8B929C]">As-of</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#E6E8EB]">{fmtTime(run.as_of)}</dd>
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-[#8B929C]">
            Model calls (budget)
          </dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#E6E8EB]" data-testid="budget-calls">
            {calls} / {maxCalls}
          </dd>
          <BudgetBar used={calls} max={maxCalls} />
        </div>
        <div>
          <dt className="text-[11px] uppercase tracking-wider text-[#8B929C]">Tokens (budget)</dt>
          <dd className="mt-0.5 font-mono tabular-nums text-[#E6E8EB]" data-testid="budget-tokens">
            {tokenText}
          </dd>
          <BudgetBar used={tokens} max={maxTokens} />
        </div>
      </dl>

      <div className="space-y-2">
        <AgentGraph2D topology={graph} />
        <details className="group rounded border border-[#23272E] bg-[#0A0B0D]/70" open>
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider text-[#8B929C] transition-colors hover:text-[#E6E8EB]">
            <span>3D Agent Constellation</span>
            <span className="text-[10px] text-[#8B929C] group-open:hidden">Expand</span>
            <span className="hidden text-[10px] text-[#8B929C] group-open:inline">Collapse</span>
          </summary>
          <div className="border-t border-[#23272E] p-1">
            <ConstellationDynamic topology={graph} height={180} />
          </div>
        </details>
      </div>

      {run.error ? (
        <p
          role="alert"
          className="rounded border border-[#F87171]/40 bg-[#F87171]/10 p-2.5 text-xs text-[#F87171]"
        >
          Run error: {run.error}
        </p>
      ) : null}
      {status === "cancelled" ? (
        <p className="rounded border border-[#23272E] bg-[#16191E] p-2.5 text-xs text-[#C8CDD5]">
          This run was cancelled. Partial results below are not a published report.
        </p>
      ) : null}
      {refreshError ? (
        <p
          role="alert"
          className="rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2.5 text-xs text-[#F59E0B]"
        >
          Could not refresh run state: {refreshError}. Showing the last known state.
        </p>
      ) : null}
      {malformed > 0 ? (
        <p className="font-mono text-xs text-[#F59E0B]">
          {malformed} malformed event(s) ignored.
        </p>
      ) : null}
    </header>
  );
}
