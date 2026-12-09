"use client";

import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useReducedMotion } from "motion/react";
import { useDevMode } from "@/components/shell/dev-mode-provider";
import type { AgentGraphTopology, GraphEdge, GraphNode, GraphNodeState } from "@/lib/agent-graph-state";
import { fmtMs } from "@/lib/format";
import type { ModelItem, RunView, ToolItem } from "@/lib/run-view";
import type { EventEnvelope } from "@/lib/types";

type NodeLayout = {
  node: GraphNode;
  x: number;
  y: number;
  w: number;
  h: number;
};

const NODE_W = 148;
const NODE_H = 58;

const STATE_META: Record<
  GraphNodeState,
  { stroke: string; dot: string; badgeBg: string; badgeText: string; label: string }
> = {
  done: {
    stroke: "#45E0BC",
    dot: "#45E0BC",
    badgeBg: "rgba(69, 224, 188, 0.12)",
    badgeText: "#45E0BC",
    label: "DONE",
  },
  running: {
    stroke: "#EDEAE3",
    dot: "#45E0BC",
    badgeBg: "rgba(237, 234, 227, 0.14)",
    badgeText: "#EDEAE3",
    label: "RUNNING",
  },
  waiting: {
    stroke: "#FFB020",
    dot: "#FFB020",
    badgeBg: "rgba(255, 176, 32, 0.14)",
    badgeText: "#FFB020",
    label: "WAITING",
  },
  failed: {
    stroke: "#FF5A45",
    dot: "#FF5A45",
    badgeBg: "rgba(255, 90, 69, 0.14)",
    badgeText: "#FF5A45",
    label: "FAILED",
  },
  idle: {
    stroke: "rgba(237, 234, 227, 0.18)",
    dot: "#8C8A84",
    badgeBg: "rgba(237, 234, 227, 0.06)",
    badgeText: "#8C8A84",
    label: "IDLE",
  },
};

const ROLE_SUBLABEL: Record<GraphNode["role"], string> = {
  plan: "PLANNER",
  analyst: "ISSUER ANALYST",
  join: "JOIN",
  synthesis: "SYNTHESIZER",
  verify: "VERIFIER",
  repair: "REPAIR LOOP",
  approval: "HUMAN GATE",
  publish: "PUBLISHER",
};

function computeLayout(topology: AgentGraphTopology): {
  layouts: Map<string, NodeLayout>;
  width: number;
  height: number;
} {
  const analysts = topology.nodes.filter((n) => n.role === "analyst");
  const laneCount = Math.max(1, analysts.length);
  const laneGap = 78;
  const topPad = 48;
  const bottomPad = topology.hasRepair ? 132 : 48;
  const lanesHeight = (laneCount - 1) * laneGap;
  const centerY = topPad + lanesHeight / 2 + NODE_H / 2;
  const height = Math.max(280, topPad + lanesHeight + NODE_H + bottomPad);
  const width = 1140;

  const colX: Record<GraphNode["role"], number> = {
    plan: 36,
    analyst: 232,
    join: 432,
    synthesis: 432,
    verify: 618,
    repair: 618,
    approval: 804,
    publish: 966,
  };

  const layouts = new Map<string, NodeLayout>();

  let analystIdx = 0;
  for (const node of topology.nodes) {
    let x = colX[node.role];
    let y = centerY - NODE_H / 2;

    if (node.role === "analyst") {
      const startY = centerY - lanesHeight / 2 - NODE_H / 2;
      y = startY + analystIdx * laneGap;
      analystIdx += 1;
    } else if (node.role === "repair") {
      x = colX.verify;
      y = centerY + Math.max(lanesHeight / 2, 34) + 54;
    }

    layouts.set(node.id, { node, x, y, w: NODE_W, h: NODE_H });
  }

  return { layouts, width, height };
}

function edgePath(from: NodeLayout, to: NodeLayout, edge: GraphEdge): string {
  // Special curved loop-back arcs for verify <-> repair
  if (edge.from === "verify" && edge.to === "repair") {
    const sx = from.x + from.w * 0.72;
    const sy = from.y + from.h;
    const tx = to.x + to.w * 0.72;
    const ty = to.y;
    const cx = sx + 44;
    return `M ${sx} ${sy} C ${cx} ${sy + 26}, ${cx} ${ty - 26}, ${tx} ${ty}`;
  }
  if (edge.from === "repair" && edge.to === "verify") {
    const sx = from.x + from.w * 0.28;
    const sy = from.y;
    const tx = to.x + to.w * 0.28;
    const ty = to.y + to.h;
    const cx = sx - 44;
    return `M ${sx} ${sy} C ${cx} ${sy - 26}, ${cx} ${ty + 26}, ${tx} ${ty}`;
  }

  const sx = from.x + from.w;
  const sy = from.y + from.h / 2;
  const tx = to.x;
  const ty = to.y + to.h / 2;
  const dx = Math.max(36, (tx - sx) * 0.5);
  return `M ${sx} ${sy} C ${sx + dx} ${sy}, ${tx - dx} ${ty}, ${tx} ${ty}`;
}

function matchesNode(node: GraphNode, role: string | null, branch: string | null): boolean {
  if (node.role === "analyst") {
    return branch === node.branch;
  }
  if (branch !== null) return false;
  if (!role) return false;
  const r = role.toLowerCase();
  if (node.role === "plan") return r === "plan" || r === "planner";
  if (node.role === "synthesis") return r === "synthesis" || r === "synthesizer" || r === "join";
  if (node.role === "verify") return r === "verify" || r === "verifier";
  if (node.role === "repair") return r === "repair" || r === "repairer";
  if (node.role === "approval") return r === "approval";
  if (node.role === "publish") return r === "publish" || r === "publisher";
  return false;
}

function matchesEvent(node: GraphNode, e: EventEnvelope): boolean {
  const p = e.payload;
  const pNode = typeof p.node === "string" ? p.node : null;
  const pBranch = typeof p.branch === "string" ? p.branch : null;
  const pRole = typeof p.role === "string" ? p.role : null;

  if (node.role === "analyst") {
    return pBranch === node.branch;
  }
  if (pBranch !== null) return false;

  if (node.role === "plan") {
    return e.type === "plan.created" || pNode === "plan" || matchesNode(node, pRole, null);
  }
  if (node.role === "synthesis") {
    return pNode === "synthesis" || pNode === "join" || matchesNode(node, pRole, null);
  }
  if (node.role === "verify") {
    return (
      e.type === "verification.completed" ||
      pNode === "verify" ||
      matchesNode(node, pRole, null)
    );
  }
  if (node.role === "repair") {
    return pNode === "repair" || matchesNode(node, pRole, null);
  }
  if (node.role === "approval") {
    return (
      e.type === "approval.required" ||
      e.type === "approval.recorded" ||
      pNode === "approval"
    );
  }
  if (node.role === "publish") {
    return (
      e.type === "run.terminal" ||
      e.type === "artifact.created" ||
      pNode === "publish"
    );
  }
  return false;
}

function formatArgs(args: unknown): string {
  if (args === null || args === undefined) return "{}";
  try {
    return JSON.stringify(args);
  } catch {
    return String(args);
  }
}

export function LangGraphCanvas({
  topology,
  view,
  events,
  status,
}: {
  topology: AgentGraphTopology;
  view: RunView;
  events: EventEnvelope[];
  status: string;
}) {
  const { devMode } = useDevMode();
  const isClient = useSyncExternalStore(() => () => {}, () => true, () => false);
  const reducedMotion = useReducedMotion() ?? false;

  const [selectedId, setSelectedId] = useState<string | null>(
    () => topology.activeNodeId ?? topology.nodes[0]?.id ?? null,
  );
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const { layouts, width, height } = useMemo(() => computeLayout(topology), [topology]);

  const effectiveSelectedId =
    selectedId && topology.nodes.some((n) => n.id === selectedId)
      ? selectedId
      : (topology.activeNodeId ?? topology.nodes[0]?.id ?? null);

  const selectedNode = useMemo(
    () => topology.nodes.find((n) => n.id === effectiveSelectedId) ?? null,
    [topology.nodes, effectiveSelectedId],
  );

  const inspectorData = useMemo(() => {
    if (!selectedNode) {
      return { tools: [] as ToolItem[], models: [] as ModelItem[], nodeEvents: [] as EventEnvelope[] };
    }
    const tools = view.items.filter(
      (item): item is ToolItem =>
        item.kind === "tool" && matchesNode(selectedNode, item.role, item.branch),
    );
    const models = view.items.filter(
      (item): item is ModelItem =>
        item.kind === "model" && matchesNode(selectedNode, item.role, item.branch),
    );
    const nodeEvents = events.filter((e) => matchesEvent(selectedNode, e));
    return { tools, models, nodeEvents };
  }, [selectedNode, view.items, events]);

  function zoomIn() {
    setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))));
  }

  function zoomOut() {
    setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))));
  }

  function resetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest("[data-dag-node]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !dragOrigin.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    setPan({ x: dragOrigin.current.panX + dx, y: dragOrigin.current.panY + dy });
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
    dragOrigin.current = null;
  }

  return (
    <section
      aria-label="Interactive orchestration DAG"
      data-testid="langgraph-canvas"
      className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] text-[#EDEAE3]"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] bg-[#0A0C10] px-3 py-2">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#A8A69F]">
            Orchestration DAG
          </span>
          <span className="h-3 w-px bg-[rgba(237,234,227,0.16)]" aria-hidden="true" />
          <span className="font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
            {topology.nodes.length} nodes · {topology.edges.length} edges · {status}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="mr-1 font-readout font-mono text-[11px] tabular-nums text-[#8C8A84]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomOut}
            aria-label="Zoom out"
            className="rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2 py-0.5 font-mono text-[11px] text-[#EDEAE3] transition-colors hover:border-[rgba(237,234,227,0.34)] hover:bg-[#111317] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#45E0BC]"
          >
            Zoom -
          </button>
          <button
            type="button"
            onClick={zoomIn}
            aria-label="Zoom in"
            className="rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2 py-0.5 font-mono text-[11px] text-[#EDEAE3] transition-colors hover:border-[rgba(237,234,227,0.34)] hover:bg-[#111317] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#45E0BC]"
          >
            Zoom +
          </button>
          <button
            type="button"
            onClick={resetView}
            className="rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#050608] px-2 py-0.5 font-mono text-[11px] text-[#A8A69F] transition-colors hover:border-[rgba(237,234,227,0.34)] hover:text-[#EDEAE3] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#45E0BC]"
          >
            Reset view
          </button>
        </div>
      </div>

      {/* Main split: Pan/Zoom SVG Canvas + Right-hand Node Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Interactive pan/zoom canvas */}
        <div
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={`relative overflow-hidden border-b border-[rgba(237,234,227,0.13)] bg-[#050608] select-none lg:border-r lg:border-b-0 ${
            dragging ? "cursor-grabbing" : "cursor-grab"
          }`}
          style={{
            minHeight: 280,
            backgroundImage:
              "radial-gradient(rgba(237, 234, 227, 0.08) 1px, transparent 0)",
            backgroundSize: "20px 20px",
          }}
        >
          <div
            className="h-full w-full origin-center transition-transform duration-150 ease-[cubic-bezier(0.32,0.72,0,1)]"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transitionProperty: dragging ? "none" : "transform",
            }}
          >
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="block h-full w-full min-h-[280px]"
              role="img"
              aria-label="Multi-agent DAG canvas"
            >
              <defs>
                <marker
                  id="dag-arrow-active"
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="#45E0BC" />
                </marker>
                <marker
                  id="dag-arrow-idle"
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 7 4 L 0 7 z" fill="rgba(237, 234, 227, 0.28)" />
                </marker>
              </defs>

              {/* Edges */}
              {topology.edges.map((edge) => {
                const from = layouts.get(edge.from);
                const to = layouts.get(edge.to);
                if (!from || !to) return null;
                const d = edgePath(from, to, edge);
                const edgeKey = `${edge.from}->${edge.to}`;
                return (
                  <g key={edgeKey}>
                    <path
                      d={d}
                      fill="none"
                      stroke={edge.active ? "rgba(69, 224, 188, 0.65)" : "rgba(237, 234, 227, 0.18)"}
                      strokeWidth={edge.active ? 1.5 : 1}
                      strokeDasharray={edge.dashed ? "4 4" : undefined}
                      markerEnd={edge.active ? "url(#dag-arrow-active)" : "url(#dag-arrow-idle)"}
                    />
                    {isClient && edge.active && !reducedMotion ? (
                      <circle r="2.6" fill="#45E0BC">
                        <animateMotion dur="2.2s" repeatCount="indefinite" path={d} />
                      </circle>
                    ) : null}
                  </g>
                );
              })}

              {/* Nodes */}
              {Array.from(layouts.values()).map(({ node, x, y, w, h }) => {
                const st = STATE_META[node.state];
                const isSelected = node.id === effectiveSelectedId;
                return (
                  <g
                    key={node.id}
                    data-dag-node={node.id}
                    data-testid={`dag-node-${node.id}`}
                    data-state={node.state}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    aria-label={`${node.label} (${ROLE_SUBLABEL[node.role]}), status ${node.state}`}
                    onClick={() => setSelectedId(node.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(node.id);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    {/* Selection halo */}
                    {isSelected ? (
                      <rect
                        x={x - 3}
                        y={y - 3}
                        width={w + 6}
                        height={h + 6}
                        rx={2}
                        fill="none"
                        stroke="#45E0BC"
                        strokeWidth={1.25}
                        strokeOpacity={0.75}
                      />
                    ) : null}

                    {/* Node body */}
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={2}
                      fill={isSelected ? "#11151C" : "#0A0C10"}
                      stroke={isSelected ? "#EDEAE3" : st.stroke}
                      strokeWidth={isSelected ? 1.25 : 1}
                    />

                    {/* Left status rail */}
                    <rect x={x} y={y} width={3} height={h} rx={1} fill={st.dot} />

                    {/* Role micro-label */}
                    <text
                      x={x + 12}
                      y={y + 17}
                      fill="#8C8A84"
                      fontSize="9"
                      fontFamily="var(--font-mono, monospace)"
                      letterSpacing="0.08em"
                    >
                      {ROLE_SUBLABEL[node.role]}
                    </text>

                    {/* Node primary label */}
                    <text
                      x={x + 12}
                      y={y + 35}
                      fill="#EDEAE3"
                      fontSize="12.5"
                      fontWeight="600"
                      fontFamily="var(--font-mono, monospace)"
                    >
                      {node.label}
                    </text>

                    {/* Duration / state readout */}
                    <text
                      x={x + 12}
                      y={y + 49}
                      fill={st.badgeText}
                      fontSize="10"
                      fontFamily="var(--font-mono, monospace)"
                    >
                      {node.durationMs !== null ? fmtMs(node.durationMs) : st.label}
                    </text>

                    {/* Status dot */}
                    <circle cx={x + w - 12} cy={y + 14} r={3.5} fill={st.dot} />
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="pointer-events-none absolute bottom-2 left-3 font-mono text-[10px] text-[#8C8A84]">
            Drag background to pan · Click any node to inspect tool &amp; model telemetry
          </div>
        </div>

        {/* Right-hand Node Inspector Strip */}
        <aside
          aria-label="Node inspector"
          data-testid="dag-node-inspector"
          className="flex max-h-[420px] flex-col overflow-y-auto bg-[#0A0C10] p-3.5 text-xs"
        >
          {selectedNode ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] pb-2.5">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]">
                    {ROLE_SUBLABEL[selectedNode.role]}
                  </p>
                  <h3 className="mt-0.5 font-mono text-sm font-semibold text-[#EDEAE3]">
                    {selectedNode.label}
                  </h3>
                </div>
                <span
                  className="rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium"
                  style={{
                    backgroundColor: STATE_META[selectedNode.state].badgeBg,
                    color: STATE_META[selectedNode.state].badgeText,
                    borderColor: STATE_META[selectedNode.state].stroke,
                  }}
                >
                  {STATE_META[selectedNode.state].label}
                </span>
              </div>

              <dl className="grid grid-cols-2 gap-2 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2.5">
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-[#8C8A84]">Branch</dt>
                  <dd className="mt-0.5 font-mono text-[11px] text-[#EDEAE3]">
                    {selectedNode.branch ?? "coordinator"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-wider text-[#8C8A84]">Duration</dt>
                  <dd className="mt-0.5 font-readout font-mono text-[11px] tabular-nums text-[#EDEAE3]">
                    {fmtMs(selectedNode.durationMs)}
                  </dd>
                </div>
              </dl>

              {/* Tool Calls */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A8A69F]">
                    Tool calls
                  </span>
                  <span className="font-readout font-mono text-[10px] tabular-nums text-[#8C8A84]">
                    {inspectorData.tools.length}
                  </span>
                </div>
                {inspectorData.tools.length === 0 ? (
                  <p className="rounded-[2px] border border-[rgba(237,234,227,0.08)] bg-[#050608] px-2.5 py-2 text-[11px] text-[#8C8A84]">
                    No tool calls recorded in this node.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {inspectorData.tools.map((t) => (
                      <li
                        key={t.id}
                        className="space-y-1 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] font-medium text-[#EDEAE3]">
                            {t.tool}
                          </span>
                          <span className="shrink-0 font-readout font-mono text-[10px] tabular-nums text-[#A8A69F]">
                            {fmtMs(t.duration_ms)}
                          </span>
                        </div>
                        <p className="break-all font-mono text-[10px] text-[#8C8A84]">
                          {formatArgs(t.args)}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 font-readout font-mono text-[10px] tabular-nums text-[#A8A69F]">
                          <span className="text-[#45E0BC]">
                            {t.calculation_ids.length} calc
                          </span>
                          <span className="text-[#6C9CFF]">
                            {t.evidence_ids.length} evd
                          </span>
                          {t.warnings.length > 0 ? (
                            <span className="text-[#FFB020]">
                              {t.warnings.length} warn
                            </span>
                          ) : null}
                          {t.error ? (
                            <span className="text-[#FF5A45]">err: {t.error}</span>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Model Calls */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#A8A69F]">
                    Model calls
                  </span>
                  <span className="font-readout font-mono text-[10px] tabular-nums text-[#8C8A84]">
                    {inspectorData.models.length}
                  </span>
                </div>
                {inspectorData.models.length === 0 ? (
                  <p className="rounded-[2px] border border-[rgba(237,234,227,0.08)] bg-[#050608] px-2.5 py-2 text-[11px] text-[#8C8A84]">
                    No model calls recorded in this node.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {inspectorData.models.map((m) => (
                      <li
                        key={m.id}
                        className="space-y-1 rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#050608] p-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] font-medium text-[#EDEAE3]">
                            {m.model ?? m.provider ?? "fixture"}
                          </span>
                          <span className="shrink-0 font-readout font-mono text-[10px] tabular-nums text-[#A8A69F]">
                            {fmtMs(m.duration_ms)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 font-readout font-mono text-[10px] tabular-nums text-[#8C8A84]">
                          <span>in: {m.input_tokens?.toLocaleString("en-US") ?? "n/a"}</span>
                          <span>out: {m.output_tokens?.toLocaleString("en-US") ?? "n/a"}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Developer Mode: Raw Event JSON Inspector */}
              {devMode ? (
                <div
                  data-testid="dag-dev-raw-events"
                  className="space-y-1.5 border-t border-[rgba(237,234,227,0.13)] pt-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#45E0BC]">
                      Dev · Raw Event JSON
                    </span>
                    <span className="font-readout font-mono text-[10px] tabular-nums text-[#8C8A84]">
                      {inspectorData.nodeEvents.length} events
                    </span>
                  </div>
                  <pre className="max-h-48 overflow-auto rounded-[2px] border border-[rgba(69,224,188,0.25)] bg-[#050608] p-2 font-mono text-[10px] leading-relaxed text-[#A8A69F]">
                    {JSON.stringify(inspectorData.nodeEvents, null, 2)}
                  </pre>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-[#8C8A84]">Select a node on the canvas to inspect its telemetry.</p>
          )}
        </aside>
      </div>
    </section>
  );
}
