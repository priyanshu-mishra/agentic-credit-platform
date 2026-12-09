// Single source of truth for the multi-agent workflow topology used by BOTH
// the 3D Agent Constellation (Three.js) and the 2D Agent Graph.
// Pure derivation from RunView + issuerIds + run status; never invents numbers.
import type { RunView } from "@/lib/run-view";
import type { RunStatus } from "@/lib/types";

export type GraphNodeState = "idle" | "running" | "done" | "failed" | "waiting";

export type GraphNode = {
  id: string;
  label: string;
  role: "plan" | "analyst" | "join" | "synthesis" | "verify" | "repair" | "approval" | "publish";
  branch: string | null;
  state: GraphNodeState;
  durationMs: number | null;
  /** Normalized 3D position in constellation space [-4..4, -2..2, -1..1] */
  pos: [number, number, number];
};

export type GraphEdge = {
  from: string;
  to: string;
  active: boolean;
  dashed?: boolean;
};

export type AgentGraphTopology = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  activeNodeId: string | null;
  hasRepair: boolean;
};

function nodeStateFromItems(
  view: RunView,
  nodeName: string,
  branch: string | null,
): { state: GraphNodeState; durationMs: number | null } {
  const matches = view.nodes.filter(
    (n) => n.node === nodeName && (branch === null ? n.branch === null : n.branch === branch),
  );
  if (matches.length === 0) return { state: "idle", durationMs: null };
  const last = matches[matches.length - 1];
  if (last.status === "running") return { state: "running", durationMs: last.duration_ms };
  if (last.status === "failed" || last.status === "error") {
    return { state: "failed", durationMs: last.duration_ms };
  }
  return { state: "done", durationMs: last.duration_ms };
}

export function buildAgentGraph(
  view: RunView,
  issuerIds: string[],
  status: RunStatus | string,
): AgentGraphTopology {
  const branches = issuerIds.length > 0 ? issuerIds : view.branches.length > 0 ? view.branches : ["ISSUER"];
  const hasRepair = view.nodes.some((n) => n.node === "repair") || view.verifications.some((v) => !v.passed);

  const planInfo = nodeStateFromItems(view, "plan", null);
  const joinInfo = nodeStateFromItems(view, "join", null);
  const synthInfo = nodeStateFromItems(view, "synthesis", null);
  const verifyInfo = nodeStateFromItems(view, "verify", null);
  const repairInfo = nodeStateFromItems(view, "repair", null);
  const approvalInfo = nodeStateFromItems(view, "approval", null);
  const publishInfo = nodeStateFromItems(view, "publish", null);

  // Refine approval & publish states from run status when node events haven't emitted them yet
  let approvalState: GraphNodeState = approvalInfo.state;
  if (status === "waiting_approval") approvalState = "waiting";
  else if (status === "rejected") approvalState = "failed";
  else if (status === "published" && approvalState === "idle") approvalState = "done";

  let publishState: GraphNodeState = publishInfo.state;
  if (status === "published") publishState = "done";
  else if (status === "failed" && publishState === "idle" && verifyInfo.state === "done" && approvalState === "done") {
    publishState = "failed";
  }

  // Refine verify state if latest verification failed and no repair is running
  let verifyState: GraphNodeState = verifyInfo.state;
  if (view.verifications.length > 0) {
    const latest = view.verifications[view.verifications.length - 1];
    if (!latest.passed && verifyState === "done" && repairInfo.state !== "done") {
      verifyState = "failed";
    }
  }

  const nodes: GraphNode[] = [
    { id: "plan", label: "Plan", role: "plan", branch: null, state: planInfo.state, durationMs: planInfo.durationMs, pos: [-3.4, 0, 0] },
  ];

  // Spread parallel analyst lanes vertically and slightly in depth
  const count = branches.length;
  branches.forEach((b, idx) => {
    const info = nodeStateFromItems(view, "analyst", b);
    const y = count === 1 ? 0 : ((idx / (count - 1)) - 0.5) * -2.2;
    const z = count === 1 ? 0 : Math.sin((idx / Math.max(1, count - 1)) * Math.PI) * 0.45;
    nodes.push({
      id: `analyst:${b}`,
      label: b,
      role: "analyst",
      branch: b,
      state: info.state,
      durationMs: info.durationMs,
      pos: [-1.7, y, z],
    });
  });

  nodes.push(
    { id: "synthesis", label: "Synthesis", role: "synthesis", branch: null, state: synthInfo.state === "idle" && joinInfo.state === "running" ? "running" : synthInfo.state, durationMs: synthInfo.durationMs, pos: [0.1, 0, 0.15] },
    { id: "verify", label: "Verify", role: "verify", branch: null, state: verifyState, durationMs: verifyInfo.durationMs, pos: [1.45, 0, -0.1] },
  );

  if (hasRepair) {
    nodes.push({
      id: "repair",
      label: "Repair",
      role: "repair",
      branch: null,
      state: repairInfo.state,
      durationMs: repairInfo.durationMs,
      pos: [0.78, -1.35, 0.3],
    });
  }

  nodes.push(
    { id: "approval", label: "Approval", role: "approval", branch: null, state: approvalState, durationMs: approvalInfo.durationMs, pos: [2.65, 0, 0.1] },
    { id: "publish", label: "Publish", role: "publish", branch: null, state: publishState, durationMs: publishInfo.durationMs, pos: [3.7, 0, 0] },
  );

  const edges: GraphEdge[] = [];
  for (const b of branches) {
    const aNode = nodes.find((n) => n.id === `analyst:${b}`);
    edges.push({ from: "plan", to: `analyst:${b}`, active: planInfo.state === "done" || aNode?.state === "running" });
    edges.push({ from: `analyst:${b}`, to: "synthesis", active: aNode?.state === "done" || synthInfo.state !== "idle" });
  }
  edges.push({ from: "synthesis", to: "verify", active: synthInfo.state === "done" || verifyState !== "idle" });
  if (hasRepair) {
    edges.push({ from: "verify", to: "repair", active: repairInfo.state !== "idle", dashed: true });
    edges.push({ from: "repair", to: "verify", active: repairInfo.state === "done", dashed: true });
  }
  edges.push({ from: "verify", to: "approval", active: verifyState === "done" || approvalState !== "idle" });
  edges.push({ from: "approval", to: "publish", active: approvalState === "done" || publishState !== "idle" });

  const activeNode =
    nodes.find((n) => n.state === "running") ??
    nodes.find((n) => n.state === "waiting") ??
    nodes.find((n) => n.state === "failed") ??
    null;

  return { nodes, edges, activeNodeId: activeNode?.id ?? null, hasRepair };
}

/** Static showcase topology for the `/` landing hero constellation. */
export const HERO_CONSTELLATION_TOPOLOGY: AgentGraphTopology = {
  nodes: [
    { id: "plan", label: "Plan", role: "plan", branch: null, state: "done", durationMs: 420, pos: [-3.3, 0.1, 0] },
    { id: "analyst:UPS", label: "UPS", role: "analyst", branch: "UPS", state: "done", durationMs: 1840, pos: [-1.55, 1.15, 0.35] },
    { id: "analyst:VOD", label: "VOD", role: "analyst", branch: "VOD", state: "running", durationMs: null, pos: [-1.55, 0.0, 0.55] },
    { id: "analyst:CMCSA", label: "CMCSA", role: "analyst", branch: "CMCSA", state: "done", durationMs: 1620, pos: [-1.55, -1.15, 0.25] },
    { id: "synthesis", label: "Synthesis", role: "synthesis", branch: null, state: "done", durationMs: 910, pos: [0.25, 0.05, 0.1] },
    { id: "verify", label: "Verify", role: "verify", branch: null, state: "done", durationMs: 310, pos: [1.55, 0.0, -0.15] },
    { id: "repair", label: "Repair", role: "repair", branch: null, state: "done", durationMs: 640, pos: [0.9, -1.25, 0.25] },
    { id: "approval", label: "Approval", role: "approval", branch: null, state: "waiting", durationMs: null, pos: [2.65, 0.05, 0.15] },
    { id: "publish", label: "Publish", role: "publish", branch: null, state: "idle", durationMs: null, pos: [3.65, 0.0, 0] },
  ],
  edges: [
    { from: "plan", to: "analyst:UPS", active: true },
    { from: "plan", to: "analyst:VOD", active: true },
    { from: "plan", to: "analyst:CMCSA", active: true },
    { from: "analyst:UPS", to: "synthesis", active: true },
    { from: "analyst:VOD", to: "synthesis", active: true },
    { from: "analyst:CMCSA", to: "synthesis", active: true },
    { from: "synthesis", to: "verify", active: true },
    { from: "verify", to: "repair", active: true, dashed: true },
    { from: "repair", to: "verify", active: true, dashed: true },
    { from: "verify", to: "approval", active: true },
    { from: "approval", to: "publish", active: false },
  ],
  activeNodeId: "analyst:VOD",
  hasRepair: true,
};
