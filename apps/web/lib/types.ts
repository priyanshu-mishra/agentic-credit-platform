// TypeScript mirror of src/aegis/contracts/{runs,report,metrics,evidence,errors}.py with runtime parsers.
// Parsers validate every field the UI reads, ignore extra keys, and throw ShapeError on a bad shape.
// Decimals arrive as strings (or null) and are never converted except for display (lib/format.ts).

export type Json = Record<string, unknown>;
export class ShapeError extends Error {}

export type ApiError = { code: string; message: string; retryable: boolean; request_id: string };
export type Result<T> =
  | { ok: true; status: number; data: T; raw?: unknown }
  | { ok: false; status: number; error: ApiError };

const bad = (what: string): never => {
  throw new ShapeError(what);
};
export const rec = (v: unknown, what = "object"): Json =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : bad(what);
const list = (o: Json, k: string): unknown[] => (Array.isArray(o[k]) ? (o[k] as unknown[]) : bad(k));
const str = (o: Json, k: string): string => (typeof o[k] === "string" ? (o[k] as string) : bad(k));
const strN = (o: Json, k: string): string | null =>
  o[k] === null || o[k] === undefined ? null : str(o, k);
const int = (o: Json, k: string): number =>
  Number.isInteger(o[k]) ? (o[k] as number) : bad(k);
const bool = (o: Json, k: string): boolean => (typeof o[k] === "boolean" ? (o[k] as boolean) : bad(k));
const strs = (o: Json, k: string): string[] =>
  list(o, k).map((x) => (typeof x === "string" ? x : bad(k)));
const strsOpt = (o: Json, k: string): string[] => (o[k] === undefined ? [] : strs(o, k));
const decN = (o: Json, k: string): string | null => {
  const v = o[k];
  if (v === null || v === undefined) return null;
  return typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? v : bad(k);
};
export const oneOf = <T extends string>(o: Json, k: string, allowed: readonly T[]): T =>
  allowed.includes(o[k] as T) ? (o[k] as T) : bad(k);

// ---- errors ----
export function parseApiError(v: unknown): ApiError {
  const o = rec(v, "error");
  return { code: str(o, "code"), message: str(o, "message"), retryable: bool(o, "retryable"), request_id: str(o, "request_id") };
}

// ---- issuers ----
export type Issuer = { issuer_id: string; name: string; country: string; accounting_standard: string; reporting_currency: string; frequency: string };
export const parseIssuers = (v: unknown): Issuer[] =>
  (Array.isArray(v) ? v : bad("issuers")).map((x) => {
    const o = rec(x, "issuer");
    return { issuer_id: str(o, "issuer_id"), name: str(o, "name"), country: str(o, "country"), accounting_standard: str(o, "accounting_standard"), reporting_currency: str(o, "reporting_currency"), frequency: str(o, "frequency") };
  });

// ---- runs ----
export const RUN_STATUSES = ["queued", "running", "waiting_approval", "cancel_requested", "cancelled", "failed", "rejected", "published"] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];
export const TERMINAL: readonly string[] = ["cancelled", "failed", "rejected", "published"];
export type Budget = { max_model_calls: number; max_total_tokens: number; deadline_seconds: number };
export type RunRecord = {
  run_id: string; status: RunStatus; question: string; issuer_ids: string[]; as_of: string;
  mode: "fixture" | "live"; model: string | null; budget: Budget; created_at: string; updated_at: string;
  error: string | null; current_revision_hash: string | null;
};
export function parseRunRecord(v: unknown): RunRecord {
  const o = rec(v, "run");
  const b = rec(o.budget, "budget");
  return {
    run_id: str(o, "run_id"), status: oneOf(o, "status", RUN_STATUSES), question: str(o, "question"),
    issuer_ids: strs(o, "issuer_ids"), as_of: str(o, "as_of"), mode: oneOf(o, "mode", ["fixture", "live"] as const),
    model: strN(o, "model"),
    budget: { max_model_calls: int(b, "max_model_calls"), max_total_tokens: int(b, "max_total_tokens"), deadline_seconds: int(b, "deadline_seconds") },
    created_at: str(o, "created_at"), updated_at: str(o, "updated_at"), error: strN(o, "error"),
    current_revision_hash: strN(o, "current_revision_hash"),
  };
}
export const parseRunList = (v: unknown): RunRecord[] => (Array.isArray(v) ? v : bad("runs")).map(parseRunRecord);

export type ApprovalRecord = { run_id: string; revision_hash: string; decision: "approve" | "reject"; reason: string; reviewer: string; decided_at: string };
export function parseApproval(v: unknown): ApprovalRecord {
  const o = rec(v, "approval");
  return { run_id: str(o, "run_id"), revision_hash: str(o, "revision_hash"), decision: oneOf(o, "decision", ["approve", "reject"] as const), reason: str(o, "reason"), reviewer: str(o, "reviewer"), decided_at: str(o, "decided_at") };
}

// ---- report ----
export type MetricClaim = { kind: "metric"; claim_id: string; issuer_id: string; metric: string; period_label: string; calculation_id: string; statement: string };
export type ComparisonClaim = { kind: "comparison"; claim_id: string; metric: string; issuer_ids: string[]; period_basis: string; calculation_ids: string[]; supporting_claim_ids: string[]; statement: string };
export type Claim = MetricClaim | ComparisonClaim;
export type CalcSummary = { calculation_id: string; issuer_id: string; metric: string; period_label: string; output: string | null; unit: string; warnings: string[]; evidence_ids: string[] };
export type Check = { check: string; claim_id: string | null; passed: boolean; hard: boolean; detail: string };
export type Verification = { passed: boolean; repair_cycle: number; checks: Check[] };
export type Report = { question: string; as_of: string; issuer_ids: string[]; summary: string; claims: Claim[]; assumptions: string[]; warnings: string[]; comparability_notes: string[] };
export type Revision = { revision_hash: string; run_id: string; revision: number; report: Report; calculations: Record<string, CalcSummary>; verification: Verification; state: "draft" | "verified" | "rejected" | "published"; created_at: string };

function parseClaim(v: unknown): Claim {
  const o = rec(v, "claim");
  if (o.kind === "metric") {
    return { kind: "metric", claim_id: str(o, "claim_id"), issuer_id: str(o, "issuer_id"), metric: str(o, "metric"), period_label: str(o, "period_label"), calculation_id: str(o, "calculation_id"), statement: str(o, "statement") };
  }
  if (o.kind === "comparison") {
    return { kind: "comparison", claim_id: str(o, "claim_id"), metric: str(o, "metric"), issuer_ids: strs(o, "issuer_ids"), period_basis: str(o, "period_basis"), calculation_ids: strs(o, "calculation_ids"), supporting_claim_ids: strsOpt(o, "supporting_claim_ids"), statement: str(o, "statement") };
  }
  return bad("claim.kind");
}
export const parseCheck = (v: unknown): Check => {
  const o = rec(v, "check");
  return { check: str(o, "check"), claim_id: strN(o, "claim_id"), passed: bool(o, "passed"), hard: o.hard === undefined ? true : bool(o, "hard"), detail: str(o, "detail") };
};
export function parseRevision(v: unknown): Revision {
  const o = rec(v, "revision");
  const r = rec(o.report, "report");
  const ver = rec(o.verification, "verification");
  const calcs: Record<string, CalcSummary> = {};
  for (const [id, c] of Object.entries(rec(o.calculations, "calculations"))) {
    const co = rec(c, "calculation");
    calcs[id] = { calculation_id: str(co, "calculation_id"), issuer_id: str(co, "issuer_id"), metric: str(co, "metric"), period_label: str(co, "period_label"), output: decN(co, "output"), unit: str(co, "unit"), warnings: strs(co, "warnings"), evidence_ids: strsOpt(co, "evidence_ids") };
  }
  return {
    revision_hash: str(o, "revision_hash"), run_id: str(o, "run_id"), revision: int(o, "revision"),
    report: { question: str(r, "question"), as_of: str(r, "as_of"), issuer_ids: strs(r, "issuer_ids"), summary: str(r, "summary"), claims: list(r, "claims").map(parseClaim), assumptions: strsOpt(r, "assumptions"), warnings: strsOpt(r, "warnings"), comparability_notes: strsOpt(r, "comparability_notes") },
    calculations: calcs,
    verification: { passed: bool(ver, "passed"), repair_cycle: int(ver, "repair_cycle"), checks: list(ver, "checks").map(parseCheck) },
    state: oneOf(o, "state", ["draft", "verified", "rejected", "published"] as const), created_at: str(o, "created_at"),
  };
}

export type RunDetail = { run: RunRecord; revision: Revision | null; approvals: ApprovalRecord[]; last_seq: number };
export function parseRunDetail(v: unknown): RunDetail {
  const o = rec(v, "run detail");
  return { run: parseRunRecord(o.run), revision: o.revision === null || o.revision === undefined ? null : parseRevision(o.revision), approvals: list(o, "approvals").map(parseApproval), last_seq: int(o, "last_seq") };
}

// ---- events ----
export type EventEnvelope = { schema_version: number; run_id: string; seq: number; type: string; ts: string; payload: Json };
export function parseEnvelope(v: unknown): EventEnvelope {
  const o = rec(v, "event");
  const seq = int(o, "seq");
  if (seq < 1) bad("seq");
  if (Number.isNaN(Date.parse(str(o, "ts")))) bad("ts");
  return { schema_version: int(o, "schema_version"), run_id: str(o, "run_id"), seq, type: str(o, "type"), ts: str(o, "ts"), payload: rec(o.payload, "payload") };
}

// ---- calculations / evidence / metrics ----
export type CalcInput = { name: string; value: string | null; unit: string; fact_ids: string[]; concepts: string[]; derivation: string | null };
export type CalcRecord = { calculation_id: string; issuer_id: string; metric: string; period_end: string; period_label: string; formula_version: string; formula: string; inputs: CalcInput[]; output: string | null; unit: string; warnings: string[]; evidence_ids: string[] };
export function parseCalcRecord(v: unknown): CalcRecord {
  const o = rec(v, "calculation");
  return {
    calculation_id: str(o, "calculation_id"), issuer_id: str(o, "issuer_id"), metric: str(o, "metric"), period_end: str(o, "period_end"), period_label: str(o, "period_label"),
    formula_version: str(o, "formula_version"), formula: str(o, "formula"),
    inputs: list(o, "inputs").map((x) => { const i = rec(x, "input"); return { name: str(i, "name"), value: decN(i, "value"), unit: str(i, "unit"), fact_ids: strs(i, "fact_ids"), concepts: strs(i, "concepts"), derivation: strN(i, "derivation") }; }),
    output: decN(o, "output"), unit: str(o, "unit"), warnings: strs(o, "warnings"), evidence_ids: strs(o, "evidence_ids"),
  };
}

export type EvidenceDetail = { evidence_id: string; concept: string; unit: string; period_start: string | null; period_end: string; value: string; form: string; accession: string; available_at: string; source_url: string; license_note: string };
export function parseEvidence(v: unknown): EvidenceDetail {
  const o = rec(v, "evidence");
  const e = rec(o.evidence, "evidence.evidence");
  const f = rec(o.fact, "evidence.fact");
  const a = rec(o.artifact, "evidence.artifact");
  const val = decN(f, "value");
  if (val === null) bad("fact.value");
  return { evidence_id: str(e, "evidence_id"), concept: str(f, "concept"), unit: str(f, "unit"), period_start: strN(f, "period_start"), period_end: str(f, "period_end"), value: val as string, form: str(f, "form"), accession: str(e, "accession"), available_at: str(e, "available_at"), source_url: str(o, "source_url"), license_note: str(a, "license_note") };
}

export type MetricCell = { value: string | null; unit: string; calculation_id: string; warnings: string[] };
export type PeriodMetrics = { period_end: string; period_label: string; metrics: Record<string, MetricCell> };
export type IssuerMetrics = { issuer_id: string; as_of: string; currency: string; frequency: string; lease_basis: string; formula_version: string; periods: PeriodMetrics[]; snapshot_id: string; notes: string[] };
export function parseIssuerMetrics(v: unknown): IssuerMetrics {
  const o = rec(v, "metrics");
  const cov = rec(o.coverage, "coverage");
  return {
    issuer_id: str(o, "issuer_id"), as_of: str(o, "as_of"), currency: str(o, "currency"), frequency: str(o, "frequency"), lease_basis: str(o, "lease_basis"), formula_version: str(o, "formula_version"), snapshot_id: str(o, "snapshot_id"), notes: strsOpt(cov, "notes"),
    periods: list(o, "periods").map((p) => {
      const po = rec(p, "period");
      const metrics: Record<string, MetricCell> = {};
      for (const [name, c] of Object.entries(rec(po.metrics, "metrics"))) {
        const co = rec(c, "metric");
        metrics[name] = { value: decN(co, "value"), unit: str(co, "unit"), calculation_id: str(co, "calculation_id"), warnings: strs(co, "warnings") };
      }
      return { period_end: str(po, "period_end"), period_label: str(po, "period_label"), metrics };
    }),
  };
}

// ---- plan (src/aegis/agents/schemas.py PlanOutput) ----
export type PlanTask = { task_id: string; kind: "analyze_issuer" | "compare_issuers"; issuer_id: string | null; depends_on: string[] };
export type Plan = { issuer_ids: string[]; focus_metrics: string[]; tasks: PlanTask[]; rationale: string };
export function parsePlan(v: unknown): Plan {
  const o = rec(v, "plan");
  return {
    issuer_ids: strs(o, "issuer_ids"), focus_metrics: strs(o, "focus_metrics"), rationale: str(o, "rationale"),
    tasks: list(o, "tasks").map((x) => { const t = rec(x, "task"); return { task_id: str(t, "task_id"), kind: oneOf(t, "kind", ["analyze_issuer", "compare_issuers"] as const), issuer_id: strN(t, "issuer_id"), depends_on: strsOpt(t, "depends_on") }; }),
  };
}
