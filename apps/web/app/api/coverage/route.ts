import { DEFAULT_AS_OF } from "@/lib/format";
import { badRequest, ID, proxy } from "@/lib/proxy";
import { oneOf, rec, ShapeError, type Json } from "@/lib/types";

export const dynamic = "force-dynamic";

type IssuerCoverage = {
  issuer_id: string;
  snapshot_id: string;
  source: "sec" | "esef";
  accounting_standard: string;
  currency: string;
  frequency: string;
  lease_basis: "finance_leases_only" | "all_leases" | "unverified";
  periods_returned: number;
  periods_complete: number;
  null_counts: Record<string, number>;
  warning_counts: Record<string, number>;
  latest_filing_accepted_at: string | null;
  facts_considered: number;
  facts_rejected: number;
  rejection_reasons: Record<string, number>;
  known_gaps: string[];
};

type CoverageReport = {
  as_of: string;
  snapshot_ids: Record<string, string>;
  issuers: IssuerCoverage[];
  mixed_lease_basis: boolean;
  mixed_currency: boolean;
  mixed_frequency: boolean;
  comparability_notes: string[];
};

const bad = (what: string): never => {
  throw new ShapeError(what);
};

const reqStr = (o: Json, k: string): string =>
  typeof o[k] === "string" ? (o[k] as string) : bad(k);

const optStr = (o: Json, k: string): string | null =>
  o[k] === null || o[k] === undefined ? null : reqStr(o, k);

const reqInt = (o: Json, k: string): number =>
  Number.isInteger(o[k]) ? (o[k] as number) : bad(k);

const reqBool = (o: Json, k: string): boolean =>
  typeof o[k] === "boolean" ? (o[k] as boolean) : bad(k);

const reqStrList = (o: Json, k: string): string[] => {
  const arr = o[k];
  if (!Array.isArray(arr)) return bad(k);
  return arr.map((item) => (typeof item === "string" ? item : bad(k)));
};

const reqStrMap = (o: Json, k: string): Record<string, string> => {
  const obj = rec(o[k], k);
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (typeof val !== "string") bad(`${k}.${key}`);
    out[key] = val as string;
  }
  return out;
};

const reqIntMap = (o: Json, k: string): Record<string, number> => {
  const obj = rec(o[k], k);
  const out: Record<string, number> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (!Number.isInteger(val)) bad(`${k}.${key}`);
    out[key] = val as number;
  }
  return out;
};

function parseCoverageReport(v: unknown): CoverageReport {
  const o = rec(v, "coverage");
  const rawIssuers = o.issuers;
  if (!Array.isArray(rawIssuers)) bad("issuers");
  const issuers: IssuerCoverage[] = (rawIssuers as unknown[]).map((item) => {
    const ic = rec(item, "issuer_coverage");
    return {
      issuer_id: reqStr(ic, "issuer_id"),
      snapshot_id: reqStr(ic, "snapshot_id"),
      source: oneOf(ic, "source", ["sec", "esef"] as const),
      accounting_standard: reqStr(ic, "accounting_standard"),
      currency: reqStr(ic, "currency"),
      frequency: reqStr(ic, "frequency"),
      lease_basis: oneOf(ic, "lease_basis", [
        "finance_leases_only",
        "all_leases",
        "unverified",
      ] as const),
      periods_returned: reqInt(ic, "periods_returned"),
      periods_complete: reqInt(ic, "periods_complete"),
      null_counts: reqIntMap(ic, "null_counts"),
      warning_counts: reqIntMap(ic, "warning_counts"),
      latest_filing_accepted_at: optStr(ic, "latest_filing_accepted_at"),
      facts_considered: reqInt(ic, "facts_considered"),
      facts_rejected: reqInt(ic, "facts_rejected"),
      rejection_reasons: reqIntMap(ic, "rejection_reasons"),
      known_gaps: reqStrList(ic, "known_gaps"),
    };
  });

  return {
    as_of: reqStr(o, "as_of"),
    snapshot_ids: reqStrMap(o, "snapshot_ids"),
    issuers,
    mixed_lease_basis: reqBool(o, "mixed_lease_basis"),
    mixed_currency: reqBool(o, "mixed_currency"),
    mixed_frequency: reqBool(o, "mixed_frequency"),
    comparability_notes: reqStrList(o, "comparability_notes"),
  };
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rawAsOf = url.searchParams.get("as_of")?.trim();
  const asOf = rawAsOf && rawAsOf.length > 0 ? rawAsOf : DEFAULT_AS_OF;
  if (!/^[0-9T:.+\-Z]{10,40}$/.test(asOf)) {
    return badRequest("as_of must be an ISO-8601 timestamp");
  }

  const params = new URLSearchParams({ as_of: asOf });
  const issuers = url.searchParams.getAll("issuer");
  for (const id of issuers) {
    if (!ID.issuer.test(id)) {
      return badRequest("issuer id is malformed");
    }
    params.append("issuer", id);
  }

  return proxy(`/v1/coverage?${params.toString()}`, parseCoverageReport);
}
