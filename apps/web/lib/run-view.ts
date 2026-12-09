// Pure derivation of the live-run view model from the deduped event list. Defensive: payload fields are
// type-checked individually; anything unexpected becomes null/"n/a" and never throws or is invented.
import { parsePlan, type Check, type EventEnvelope, type Json, type Plan } from "@/lib/types";

const s = (p: Json, k: string): string | null => (typeof p[k] === "string" ? (p[k] as string) : null);
const n = (p: Json, k: string): number | null => {
  const v = p[k];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
};
const sl = (p: Json, k: string): string[] => (Array.isArray(p[k]) ? (p[k] as unknown[]).filter((x): x is string => typeof x === "string") : []);
const ms = (ts: string) => Date.parse(ts);

export type ToolItem = { kind: "tool"; id: string; seq: number; tool: string; args: unknown; role: string | null; branch: string | null; status: string; duration_ms: number | null; warnings: string[]; error: string | null; summary: string | null; calculation_ids: string[]; evidence_ids: string[]; start: number | null; end: number | null };
export type ModelItem = { kind: "model"; id: string; seq: number; role: string | null; branch: string | null; provider: string | null; model: string | null; input_tokens: number | null; output_tokens: number | null; cost_usd: number | null; duration_ms: number | null; fixture_id: string | null; start: number; end: number };
export type NodeItem = { kind: "node"; key: string; seq: number; node: string; branch: string | null; status: string; duration_ms: number | null; start: number; end: number | null };
export type Verif = { seq: number; revision_hash: string | null; passed: boolean; repair_cycle: number | null; checks: Check[] };
export type RunView = {
  startedPayload: Json | null; plan: Plan | null; planInvalid: boolean; budget: { calls: number; tokens: number; max_calls: number; max_tokens: number; unknown_usage_calls: number } | null; nodes: NodeItem[]; items: (ToolItem | ModelItem)[]; verifications: Verif[];
  approvalRequired: string | null; approvalRecorded: { decision: string; reason: string; revision_hash: string | null } | null;
  terminal: { status: string; error: string | null; revision_hash: string | null } | null;
  unknown: EventEnvelope[]; calls: number; tokens: number; unknownTokenCalls: number; costTotal: number; costUnknown: boolean;
  t0: number; t1: number; branches: string[];
};

export function buildRunView(events: EventEnvelope[]): RunView {
  const v: RunView = { startedPayload: null, plan: null, planInvalid: false, budget: null, nodes: [], items: [], verifications: [], approvalRequired: null, approvalRecorded: null, terminal: null, unknown: [], calls: 0, tokens: 0, unknownTokenCalls: 0, costTotal: 0, costUnknown: false, t0: Infinity, t1: -Infinity, branches: [] };
  const tools = new Map<string, ToolItem>();
  const openNodes = new Map<string, NodeItem>();
  const seenBranch = (b: string | null) => { if (b && !v.branches.includes(b)) v.branches.push(b); };

  for (const e of events) {
    const p = e.payload;
    const t = ms(e.ts);
    v.t0 = Math.min(v.t0, t);
    v.t1 = Math.max(v.t1, t);
    switch (e.type) {
      case "run.started":
        v.startedPayload = p;
        sl(p, "issuer_ids").forEach(seenBranch);
        break;
      case "plan.created":
        try { v.plan = parsePlan(p.plan); v.planInvalid = false; } catch { v.plan = null; v.planInvalid = true; }
        break;
      case "node.started": {
        const node = s(p, "node") ?? "unknown";
        const branch = s(p, "branch");
        seenBranch(branch);
        const item: NodeItem = { kind: "node", key: `${node}:${branch ?? ""}:${e.seq}`, seq: e.seq, node, branch, status: "running", duration_ms: null, start: t, end: null };
        v.nodes.push(item);
        openNodes.set(`${node}:${branch ?? ""}`, item);
        break;
      }
      case "node.completed": {
        const node = s(p, "node") ?? "unknown";
        const branch = s(p, "branch");
        seenBranch(branch);
        let item = openNodes.get(`${node}:${branch ?? ""}`);
        if (!item) {
          item = { kind: "node", key: `${node}:${branch ?? ""}:${e.seq}`, seq: e.seq, node, branch, status: "ok", duration_ms: null, start: t, end: null };
          v.nodes.push(item);
        }
        item.status = s(p, "status") ?? "ok";
        item.duration_ms = n(p, "duration_ms");
        item.end = t;
        openNodes.delete(`${node}:${branch ?? ""}`);
        break;
      }
      case "tool.started":
      case "tool.completed": {
        const id = s(p, "call_id") ?? `seq-${e.seq}`;
        const done = e.type === "tool.completed";
        let item = tools.get(id);
        if (!item) {
          item = { kind: "tool", id, seq: e.seq, tool: s(p, "tool") ?? "unknown", args: p.args ?? null, role: s(p, "role"), branch: s(p, "branch"), status: "running", duration_ms: null, warnings: [], error: null, summary: null, calculation_ids: [], evidence_ids: [], start: done ? null : t, end: null };
          tools.set(id, item);
          v.items.push(item);
        }
        seenBranch(item.branch);
        if (done) {
          item.status = s(p, "status") ?? "unknown";
          item.duration_ms = n(p, "duration_ms");
          item.warnings = sl(p, "warnings");
          item.error = s(p, "error");
          item.summary = s(p, "summary");
          item.calculation_ids = sl(p, "calculation_ids");
          item.evidence_ids = sl(p, "evidence_ids");
          item.end = t;
          if (item.start === null && item.duration_ms !== null) item.start = t - item.duration_ms;
        }
        break;
      }
      case "model.completed": {
        const duration = n(p, "duration_ms");
        const input = n(p, "input_tokens");
        const output = n(p, "output_tokens");
        const cost = n(p, "cost_usd");
        const branch = s(p, "branch");
        seenBranch(branch);
        v.items.push({ kind: "model", id: s(p, "call_id") ?? `seq-${e.seq}`, seq: e.seq, role: s(p, "role"), branch, provider: s(p, "provider"), model: s(p, "model"), input_tokens: input, output_tokens: output, cost_usd: cost, duration_ms: duration, fixture_id: s(p, "fixture_id"), start: t - (duration ?? 0), end: t });
        v.t0 = Math.min(v.t0, t - (duration ?? 0));
        v.calls += 1;
        if (typeof p.budget === "object" && p.budget !== null) {
          const b = p.budget as Json;
          const [c, t2, mc, mt] = [n(b, "calls"), n(b, "tokens"), n(b, "max_calls"), n(b, "max_tokens")];
          if (c !== null && t2 !== null && mc !== null && mt !== null) v.budget = { calls: c, tokens: t2, max_calls: mc, max_tokens: mt, unknown_usage_calls: n(b, "unknown_usage_calls") ?? 0 };
        }
        if (input === null && output === null) v.unknownTokenCalls += 1;
        v.tokens += (input ?? 0) + (output ?? 0);
        if (cost === null) v.costUnknown = true;
        else v.costTotal += cost;
        break;
      }
      case "verification.completed":
        v.verifications.push({ seq: e.seq, revision_hash: s(p, "revision_hash"), passed: p.passed === true, repair_cycle: n(p, "repair_cycle"), checks: Array.isArray(p.checks) ? (p.checks as unknown[]).flatMap((c) => { try { return [checkOf(c)]; } catch { return []; } }) : [] });
        break;
      case "artifact.created":
        break;
      case "approval.required":
        v.approvalRequired = s(p, "revision_hash");
        break;
      case "approval.recorded":
        v.approvalRecorded = { decision: s(p, "decision") ?? "unknown", reason: s(p, "reason") ?? "", revision_hash: s(p, "revision_hash") };
        break;
      case "run.terminal":
        v.terminal = { status: s(p, "status") ?? "unknown", error: s(p, "error"), revision_hash: s(p, "revision_hash") };
        break;
      default:
        v.unknown.push(e);
    }
  }
  if (!Number.isFinite(v.t0)) { v.t0 = 0; v.t1 = 0; }
  return v;
}

function checkOf(c: unknown): Check {
  if (typeof c !== "object" || c === null) throw new Error("check");
  const o = c as Json;
  if (typeof o.check !== "string" || typeof o.passed !== "boolean") throw new Error("check");
  return { check: o.check, claim_id: typeof o.claim_id === "string" ? o.claim_id : null, passed: o.passed, hard: o.hard !== false, detail: typeof o.detail === "string" ? o.detail : "" };
}

/** One-line description of any event for the run log (also the generic row for unknown types). */
export function describeEvent(e: EventEnvelope): string {
  const p = e.payload;
  switch (e.type) {
    case "node.started": case "node.completed": return `${s(p, "node") ?? "?"}${s(p, "branch") ? ` [${s(p, "branch")}]` : ""}`;
    case "tool.started": case "tool.completed": return `${s(p, "tool") ?? "?"}${s(p, "status") ? ` ${s(p, "status")}` : ""}`;
    case "model.completed": return `${s(p, "role") ?? "?"}${s(p, "branch") ? ` [${s(p, "branch")}]` : ""}`;
    case "verification.completed": return `${p.passed === true ? "passed" : "failed"}, repair cycle ${n(p, "repair_cycle") ?? "?"}`;
    case "run.terminal": return s(p, "status") ?? "?";
    case "approval.recorded": return s(p, "decision") ?? "?";
    default: return "";
  }
}
export const KNOWN_TYPES = ["run.started", "plan.created", "node.started", "node.completed", "tool.started", "tool.completed", "model.completed", "verification.completed", "artifact.created", "approval.required", "approval.recorded", "run.terminal"];
