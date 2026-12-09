"use client";
import { StatusPulse } from "@/components/ui/motion-primitives";
import type { AgentGraphTopology, GraphNode, GraphNodeState } from "@/lib/agent-graph-state";
import { fmtMs } from "@/lib/format";

const STATE_STYLES: Record<
  GraphNodeState,
  { border: string; pulseColor: "teal" | "amber" | "red" | "muted"; pulseActive: boolean; label: string; labelColor: string }
> = {
  done: {
    border: "border-[#2DD4BF]/40 bg-[#2DD4BF]/[0.06]",
    pulseColor: "teal",
    pulseActive: false,
    label: "done",
    labelColor: "text-[#2DD4BF]",
  },
  running: {
    border: "border-[#2DD4BF] bg-[#2DD4BF]/12 shadow-[0_0_16px_-4px_rgba(45,212,191,0.35)]",
    pulseColor: "teal",
    pulseActive: true,
    label: "running",
    labelColor: "text-[#2DD4BF]",
  },
  waiting: {
    border: "border-[#F59E0B]/70 bg-[#F59E0B]/10 shadow-[0_0_16px_-4px_rgba(245,158,11,0.3)]",
    pulseColor: "amber",
    pulseActive: true,
    label: "waiting",
    labelColor: "text-[#F59E0B]",
  },
  failed: {
    border: "border-[#F87171]/60 bg-[#F87171]/10",
    pulseColor: "red",
    pulseActive: false,
    label: "failed",
    labelColor: "text-[#F87171]",
  },
  idle: {
    border: "border-[#23272E] bg-[#0A0B0D]/90",
    pulseColor: "muted",
    pulseActive: false,
    label: "idle",
    labelColor: "text-[#8B929C]",
  },
};

function NodeChip({ node, compact = false }: { node: GraphNode; compact?: boolean }) {
  const st = STATE_STYLES[node.state];
  return (
    <div
      data-testid={`graph-node-${node.id}`}
      data-state={node.state}
      className={`flex items-center justify-between gap-2 rounded border px-2.5 transition-colors duration-200 ${
        compact ? "py-1" : "py-1.5"
      } ${st.border}`}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <StatusPulse color={st.pulseColor} active={st.pulseActive} />
        <span className="truncate font-mono text-[11px] font-medium text-[#E6E8EB]">
          {node.label}
        </span>
      </div>
      <span className={`shrink-0 font-mono text-[10px] tabular-nums ${st.labelColor}`}>
        {node.durationMs !== null ? fmtMs(node.durationMs) : st.label}
      </span>
    </div>
  );
}

function Connector({ active }: { active: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="flex shrink-0 items-center px-0.5"
    >
      <div
        className={`h-px w-4 transition-colors duration-200 ${
          active ? "bg-[#2DD4BF]/70" : "bg-[#23272E]"
        }`}
      />
      <svg
        viewBox="0 0 6 8"
        className={`h-2 w-1.5 -ml-px ${active ? "text-[#2DD4BF]/70" : "text-[#23272E]"}`}
        fill="currentColor"
      >
        <path d="M0 0L6 4L0 8V0Z" />
      </svg>
    </div>
  );
}

export function AgentGraph2D({ topology }: { topology: AgentGraphTopology }) {
  const plan = topology.nodes.find((n) => n.role === "plan");
  const analysts = topology.nodes.filter((n) => n.role === "analyst");
  const synthesis = topology.nodes.find((n) => n.role === "synthesis");
  const verify = topology.nodes.find((n) => n.role === "verify");
  const repair = topology.nodes.find((n) => n.role === "repair");
  const approval = topology.nodes.find((n) => n.role === "approval");
  const publish = topology.nodes.find((n) => n.role === "publish");

  const isEdgeActive = (from: string, to: string) =>
    topology.edges.some((e) => e.from === from && e.to === to && e.active);

  const planToAnalystActive = analysts.some((a) => isEdgeActive("plan", a.id));
  const analystToSynthActive = analysts.some((a) => isEdgeActive(a.id, "synthesis"));

  return (
    <div
      aria-label="Multi-agent pipeline graph"
      data-testid="agent-graph-2d"
      className="overflow-x-auto rounded border border-[#23272E] bg-[#0A0B0D]/80 px-3 py-2.5"
    >
      <div className="flex min-w-max items-center gap-1">
        {plan ? <NodeChip node={plan} /> : null}

        <Connector active={planToAnalystActive} />

        <div className="flex flex-col gap-1 rounded border border-[#23272E]/80 bg-[#111317]/70 p-1.5">
          <span className="px-1 font-mono text-[9px] uppercase tracking-wider text-[#8B929C]">
            Parallel analysts
          </span>
          {analysts.map((a) => (
            <NodeChip key={a.id} node={a} compact />
          ))}
        </div>

        <Connector active={analystToSynthActive} />

        {synthesis ? <NodeChip node={synthesis} /> : null}

        <Connector active={isEdgeActive("synthesis", "verify")} />

        <div className="flex flex-col items-stretch gap-1">
          {verify ? <NodeChip node={verify} /> : null}
          {repair ? (
            <div className="flex flex-col items-center gap-0.5">
              <span
                aria-hidden="true"
                className="font-mono text-[10px] leading-none text-[#8B929C]"
              >
                ⇅
              </span>
              <div className="w-full rounded border border-dashed border-[#23272E] p-0.5">
                <NodeChip node={repair} compact />
              </div>
            </div>
          ) : null}
        </div>

        <Connector active={isEdgeActive("verify", "approval")} />

        {approval ? <NodeChip node={approval} /> : null}

        <Connector active={isEdgeActive("approval", "publish")} />

        {publish ? <NodeChip node={publish} /> : null}
      </div>
    </div>
  );
}
