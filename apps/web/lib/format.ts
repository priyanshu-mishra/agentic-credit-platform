// Display formatting. Values come only from kernel outputs (calculation output + unit); never recomputed here.
export const DEFAULT_AS_OF = "2026-11-30T00:00:00Z";

export const WARNING_TEXT: Record<string, string> = {
  missing_input: "Missing input: value not computed",
  nonpositive_denominator: "Non-positive denominator: ratio undefined",
  derived_period: "Derived period (for example Q4 = FY less 9M)",
  proxy_concept: "Proxy concept used",
  mixed_concepts: "Mixed concepts across periods",
  restated: "Restated values",
  lease_basis_unverified: "Lease basis unverified",
  unexpected_sign: "Unexpected sign",
  ambiguous_fact: "Conflicting facts: failed closed",
  inconsistent_basis: "Inconsistent restated/unrestated basis: failed closed",
};
export const warningText = (code: string) => WARNING_TEXT[code] ?? code;

export const METRIC_LABEL: Record<string, string> = {
  gross_leverage: "Gross leverage",
  net_leverage: "Net leverage",
  fcf_ltm: "Free cash flow (LTM)",
  interest_coverage: "Interest coverage",
  liquidity_ratio: "Liquidity ratio",
  liquidity_surplus: "Liquidity surplus",
};
export const metricLabel = (m: string) => METRIC_LABEL[m] ?? m;

export type Formatted = { text: string; title: string; isNull: boolean };

/** Ratios: 2 dp with "x". ISO currency amounts: millions, 1 dp. Raw value is kept for the title attribute. */
export function formatValue(output: string | null, unit: string): Formatted {
  if (output === null) return { text: "n/a", title: `null ${unit}`.trim(), isNull: true };
  const n = Number(output);
  const title = `${output} ${unit}`;
  if (!Number.isFinite(n)) return { text: "n/a", title, isNull: true };
  if (unit === "x") return { text: `${n.toFixed(2)}x`, title, isNull: false };
  if (/^[A-Z]{3}$/.test(unit)) {
    const m = (n / 1e6).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    return { text: `${unit} ${m}m`, title, isNull: false };
  }
  return { text: `${output} ${unit}`, title, isNull: false };
}

export const fmtTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().replace("T", " ").replace(/\.\d+Z$/, "Z");
};
export const fmtMs = (ms: number | null) => (ms === null ? "n/a" : ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);
