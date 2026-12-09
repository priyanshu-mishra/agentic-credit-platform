"use client";
import { useMemo, useState } from "react";
import { ConstellationDynamic } from "@/components/constellation/constellation-dynamic";
import { useDevMode } from "@/components/shell/dev-mode-provider";
import { Button } from "@/components/ui/button";
import { AgentLanes } from "@/components/run/agent-lanes";
import { ApprovalCard } from "@/components/run/approval-card";
import { EventLog } from "@/components/run/event-log";
import { EvidenceDrawer } from "@/components/run/evidence-drawer";
import { LangGraphCanvas } from "@/components/run/langgraph-canvas";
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

type GraphViewMode = "split" | "2d" | "3d";
type WorkspaceView = "all" | "pm_summary" | "orchestration" | "verification" | "trace";

const WORKSPACE_TABS: ReadonlyArray<{ id: WorkspaceView; label: string }> = [
  { id: "all", label: "All" },
  { id: "pm_summary", label: "PM summary" },
  { id: "orchestration", label: "Orchestration" },
  { id: "verification", label: "Verification" },
  { id: "trace", label: "Trace & logs" },
];

export function LiveRun({ initial }: { initial: RunDetail }) {
  const { devMode } = useDevMode();
  const { detail, events, conn, malformed, refreshError, refresh } = useRunEvents(
    initial.run.run_id,
    initial,
  );
  const view = useMemo(() => buildRunView(events), [events]);
  const [openCalc, setOpenCalc] = useState<string | null>(null);
  const [cancelMsg, setCancelMsg] = useState<string | null>(null);
  const [graphMode, setGraphMode] = useState<GraphViewMode>("split");
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>("all");
  const [showRawDetail, setShowRawDetail] = useState(false);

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
    ? "opacity-80 transition-opacity duration-200 hover:opacity-100"
    : "transition-opacity duration-200";

  const showDevInspector =
    workspaceView === "trace" || (workspaceView === "all" && devMode);
  const showOrchestration = workspaceView === "all" || workspaceView === "orchestration";
  const showReportBlock = workspaceView === "all" || workspaceView === "pm_summary";
  const showVerificationOnly = workspaceView === "verification";
  const showTraceBlock = workspaceView === "all" || workspaceView === "trace";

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

      {/* Hairline Workspace View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[rgba(237,234,227,0.13)] py-2">
        <div
          role="tablist"
          aria-label="Workspace view"
          data-testid="workspace-view-switcher"
          className="flex max-w-full items-center gap-1 overflow-x-auto rounded-[2px] border border-[rgba(237,234,227,0.14)] bg-[#050608] p-0.5"
        >
          {WORKSPACE_TABS.map((tab) => {
            const active = workspaceView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setWorkspaceView(tab.id)}
                className={`whitespace-nowrap rounded-[2px] px-2.5 py-1 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EDEAE3] ${
                  active
                    ? "bg-[#EDEAE3] font-semibold text-[#050608]"
                    : "text-[#A8A69F] hover:text-[#EDEAE3]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <span className="hidden font-mono text-[10px] uppercase tracking-[0.14em] text-[#8C8A84] sm:inline">
          {workspaceView === "all"
            ? "Full workbench"
            : workspaceView === "pm_summary"
              ? "Memo · Peer matrix · Sign-off"
              : workspaceView === "orchestration"
                ? "Graph · Plan · Parallel lanes"
                : workspaceView === "verification"
                  ? "9-check verifier · Revision gate"
                  : "Timeline · Event stream · JSON"}
        </span>
      </div>

      {/* Developer Mode Inspector Bar */}
      {showDevInspector ? (
        <section
          aria-label="Developer inspector"
          data-testid="dev-inspector-bar"
          className="space-y-2 rounded-[2px] border border-[rgba(69,224,188,0.3)] bg-[#0A0C10] px-3.5 py-2.5 text-xs text-[#EDEAE3]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3 font-readout font-mono text-[11px] tabular-nums">
              <span className="uppercase tracking-[0.12em] text-[#45E0BC]">Dev Inspector</span>
              <span className="text-[#A8A69F]">SSE: {conn}</span>
              <span className="text-[#A8A69F]">Events: {events.length}</span>
              <span className="text-[#A8A69F]">Last seq: {detail.last_seq}</span>
              <span className="text-[#A8A69F]">Malformed: {malformed}</span>
              <span className="text-[#A8A69F]">Unknown types: {view.unknown.length}</span>
            </div>
            <button
              type="button"
              onClick={() => setShowRawDetail((s) => !s)}
              className="rounded-[2px] border border-[rgba(69,224,188,0.35)] bg-[#050608] px-2 py-0.5 font-mono text-[11px] text-[#45E0BC] transition-colors hover:bg-[#11151C]"
            >
              {showRawDetail ? "Hide RunDetail JSON" : "Inspect RunDetail JSON"}
            </button>
          </div>
          {showRawDetail ? (
            <pre className="max-h-64 overflow-auto rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2.5 font-mono text-[10px] leading-relaxed text-[#A8A69F]">
              {JSON.stringify(detail, null, 2)}
            </pre>
          ) : null}
        </section>
      ) : null}

      {!TERMINAL.includes(status) && status !== "cancel_requested" ? (
        <div className="flex items-center gap-2">
          <Button variant="danger" size="sm" onClick={() => void cancel()}>
            Cancel run
          </Button>
          {cancelMsg ? (
            <span role="status" className="text-xs text-[#A8A69F]">
              {cancelMsg}
            </span>
          ) : null}
        </div>
      ) : null}

      {events.length === 0 && conn !== "closed" ? (
        <p role="status" className="text-sm text-[#A8A69F]">
          Waiting for events...
        </p>
      ) : null}

      {/* Orchestration: Interactive LangGraph Canvas + 2D / 3D Network + Plan + Parallel Lanes */}
      {showOrchestration ? (
        <>
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[#A8A69F]">
                Multi-Agent Topology
              </span>
              <div
                role="group"
                aria-label="Topology view mode"
                className="inline-flex rounded-[2px] border border-[rgba(237,234,227,0.16)] bg-[#050608] p-0.5"
              >
                {(
                  [
                    { id: "split", label: "2D + 3D" },
                    { id: "2d", label: "2D Interactive" },
                    { id: "3d", label: "3D Network" },
                  ] as const
                ).map((opt) => {
                  const active = graphMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGraphMode(opt.id)}
                      aria-pressed={active}
                      className={`rounded-[2px] px-2.5 py-1 font-mono text-[11px] transition-colors ${
                        active
                          ? "bg-[#EDEAE3] font-medium text-[#050608]"
                          : "text-[#A8A69F] hover:text-[#EDEAE3]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {graphMode === "2d" || graphMode === "split" ? (
              <LangGraphCanvas topology={topology} view={view} events={events} status={status} />
            ) : null}

            {graphMode === "3d" || graphMode === "split" ? (
              <div className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-1">
                <ConstellationDynamic topology={topology} height={graphMode === "3d" ? 260 : 170} />
              </div>
            ) : null}
          </div>

          <PlanCard plan={view.plan} view={view} />

          <div className={workspaceView === "all" ? secondaryDimClass : undefined}>
            <AgentLanes view={view} issuerIds={run.issuer_ids} />
          </div>
        </>
      ) : null}

      {/* PM Summary: Report + Peer Matrix + Approval Card + Verification Panel */}
      {showReportBlock ? (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ReportView revision={detail.revision} onOpen={setOpenCalc} />
          <div className="space-y-4">
            <ApprovalCard
              runId={run.run_id}
              status={status}
              revisionHash={revisionHash}
              approvals={detail.approvals}
              onChanged={refresh}
            />
            <VerificationPanel revision={detail.revision} view={view} />
          </div>
        </div>
      ) : null}

      {/* Verification-Focused Slice */}
      {showVerificationOnly ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <VerificationPanel revision={detail.revision} view={view} />
          <ApprovalCard
            runId={run.run_id}
            status={status}
            revisionHash={revisionHash}
            approvals={detail.approvals}
            onChanged={refresh}
          />
        </div>
      ) : null}

      {/* Trace & Logs */}
      {showTraceBlock ? (
        <div className={`space-y-4 ${workspaceView === "all" ? secondaryDimClass : ""}`}>
          <TraceTimeline view={view} />
          <EventLog events={events} />
        </div>
      ) : null}

      <EvidenceDrawer calculationId={openCalc} onClose={() => setOpenCalc(null)} />
    </div>
  );
}
