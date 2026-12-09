"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { AgentLanes } from "@/components/run/agent-lanes";
import { ApprovalCard } from "@/components/run/approval-card";
import { EventLog } from "@/components/run/event-log";
import { EvidenceDrawer } from "@/components/run/evidence-drawer";
import { PlanCard } from "@/components/run/plan-card";
import { ReportView } from "@/components/run/report-view";
import { RunHeader } from "@/components/run/run-header";
import { TraceTimeline } from "@/components/run/trace-timeline";
import { VerificationPanel } from "@/components/run/verification-panel";
import { buildAgentGraph } from "@/lib/agent-graph-state";
import { fetchParsed } from "@/lib/client";
import { buildRunView } from "@/lib/run-view";
import { parseRunRecord, TERMINAL, type RunDetail } from "@/lib/types";
import { useRunEvents } from "@/lib/use-run-events";

export function LiveRun({ initial }: { initial: RunDetail }) {
  const { detail, events, conn, malformed, refreshError, refresh } = useRunEvents(
    initial.run.run_id,
    initial,
  );
  const view = useMemo(() => buildRunView(events), [events]);
  const [openCalc, setOpenCalc] = useState<string | null>(null);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);
  const run = detail.run;
  const status =
    view.terminal && TERMINAL.includes(view.terminal.status) ? view.terminal.status : run.status;
  const revisionHash = run.current_revision_hash ?? detail.revision?.revision_hash ?? null;

  const topology = useMemo(
    () => buildAgentGraph(view, run.issuer_ids, status),
    [view, run.issuer_ids, status],
  );

  const awaitingApproval = status === "waiting_approval";
  const secondaryDimClass = awaitingApproval
    ? "opacity-75 transition-opacity duration-200 hover:opacity-100"
    : "transition-opacity duration-200";

  async function cancel() {
    const r = await fetchParsed(`/api/runs/${run.run_id}/cancel`, parseRunRecord, {
      method: "POST",
    });
    setCancelMsg(r.ok ? "Cancel requested." : `Cancel refused (${r.status}): ${r.error.message}`);
    await refresh();
  }

  return (
    <div className="space-y-4">
      <RunHeader
        run={run}
        status={status}
        view={view}
        conn={conn}
        malformed={malformed}
        refreshError={refreshError}
        topology={topology}
      />

      {!TERMINAL.includes(status) && status !== "cancel_requested" ? (
        <div className="flex items-center gap-2">
          <Button variant="danger" size="sm" onClick={() => void cancel()}>
            Cancel run
          </Button>
          {cancelMsg ? (
            <span role="status" className="text-xs text-[#8B929C]">
              {cancelMsg}
            </span>
          ) : null}
        </div>
      ) : null}

      {events.length === 0 && conn !== "closed" ? (
        <p role="status" className="text-sm text-[#8B929C]">
          Waiting for events...
        </p>
      ) : null}

      <PlanCard plan={view.plan} view={view} />

      <div className={secondaryDimClass}>
        <AgentLanes view={view} issuerIds={run.issuer_ids} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ReportView revision={detail.revision} onOpen={setOpenCalc} />
        <div className="space-y-4">
          <div
            className={
              awaitingApproval
                ? "rounded-md ring-1 ring-amber-400/40 shadow-[0_0_32px_-8px_rgba(245,158,11,0.22)] transition-all duration-200"
                : "transition-all duration-200"
            }
          >
            <ApprovalCard
              runId={run.run_id}
              status={status}
              revisionHash={revisionHash}
              approvals={detail.approvals}
              onChanged={refresh}
            />
          </div>
          <VerificationPanel revision={detail.revision} view={view} />
        </div>
      </div>

      <div className={`space-y-4 ${secondaryDimClass}`}>
        <TraceTimeline view={view} />
        <EventLog events={events} />
      </div>

      <EvidenceDrawer calculationId={openCalc} onClose={() => setOpenCalc(null)} />
    </div>
  );
}
