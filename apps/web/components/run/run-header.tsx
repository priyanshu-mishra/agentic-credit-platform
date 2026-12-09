import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { StatusPulse } from "@/components/ui/motion-primitives";
import { fmtTime } from "@/lib/format";
import type { AgentGraphTopology } from "@/lib/agent-graph-state";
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
      className="mt-1.5 h-[2px] w-full overflow-hidden rounded-[1px] bg-[rgba(237,234,227,0.13)]"
      aria-hidden="true"
    >
      <div
        className={`h-full transition-all duration-200 ${
          high ? "bg-[#FFB020]" : "bg-[#45E0BC]"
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

  const connColor =
    conn === "live" ? "teal" : conn === "reconnecting" || conn === "connecting" ? "amber" : "muted";
  const connActive = conn === "live" || conn === "reconnecting" || conn === "connecting";

  return (
    <header
      className="space-y-3.5 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] p-4 text-[#EDEAE3]"
      data-testid="run-header"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#EDEAE3]">
          <span>Run</span>
          <span className="font-mono text-xs text-[#A8A69F]">{run.run_id}</span>
        </h2>
        <CopyButton value={run.run_id} label="Copy ID" />
        <Badge variant={STATUS_VARIANT(status)} data-testid="run-status">
          {STATUS_LABEL[status] ?? status}
        </Badge>
        <Badge variant={run.mode === "fixture" ? "default" : "warning"} data-testid="run-mode">
          {run.mode === "fixture" ? "FIXTURE MODE" : `LIVE MODEL ${run.model ?? "UNKNOWN"}`}
        </Badge>
        <span
          className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-[#A8A69F]"
          data-testid="conn-state"
          aria-live="polite"
        >
          <StatusPulse color={connColor} active={connActive} />
          Event stream: {conn}
        </span>
      </div>

      <p className="text-sm leading-relaxed text-[#EDEAE3]">{run.question}</p>

      <dl className="grid grid-cols-2 gap-3 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-3 text-xs md:grid-cols-4">
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
            Issuers
          </dt>
          <dd className="mt-0.5 font-mono text-[#EDEAE3]">{run.issuer_ids.join(", ")}</dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">As-of</dt>
          <dd className="mt-0.5 font-readout font-mono tabular-nums text-[#EDEAE3]">
            {fmtTime(run.as_of)}
          </dd>
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
            Model calls (budget)
          </dt>
          <dd
            className="mt-0.5 font-readout font-mono tabular-nums text-[#EDEAE3]"
            data-testid="budget-calls"
          >
            {calls} / {maxCalls}
          </dd>
          <BudgetBar used={calls} max={maxCalls} />
        </div>
        <div>
          <dt className="font-mono text-[10px] uppercase tracking-[0.1em] text-[#8C8A84]">
            Tokens (budget)
          </dt>
          <dd
            className="mt-0.5 font-readout font-mono tabular-nums text-[#EDEAE3]"
            data-testid="budget-tokens"
          >
            {tokenText}
          </dd>
          <BudgetBar used={tokens} max={maxTokens} />
        </div>
      </dl>

      {run.error ? (
        <p
          role="alert"
          className="rounded-[2px] border border-[#FF5A45]/40 bg-[#FF5A45]/10 p-2.5 text-xs text-[#FF5A45]"
        >
          Run error: {run.error}
        </p>
      ) : null}
      {status === "cancelled" ? (
        <p className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2.5 text-xs text-[#A8A69F]">
          This run was cancelled. Partial results below are not a published report.
        </p>
      ) : null}
      {refreshError ? (
        <p
          role="alert"
          className="rounded-[2px] border border-[#FFB020]/40 bg-[#FFB020]/10 p-2.5 text-xs text-[#FFB020]"
        >
          Could not refresh run state: {refreshError}. Showing the last known state.
        </p>
      ) : null}
      {malformed > 0 ? (
        <p className="font-readout font-mono text-xs tabular-nums text-[#FFB020]">
          {malformed} malformed event(s) ignored.
        </p>
      ) : null}
    </header>
  );
}
