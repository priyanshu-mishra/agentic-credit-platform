export type DecimalLike = string | number;

export type ScenarioShock = {
  rate_bps: number;
  spread_bps: number;
  issuer_spread_overrides: Record<string, number>;
};

export type PositionStressResult = {
  position_id: string;
  issuer_id: string;
  label: string;
  currency: string;
  rating_bucket: string;
  face_value: DecimalLike;
  coupon_pct: DecimalLike;
  maturity_years: DecimalLike;
  base_yield_pct: DecimalLike;
  shocked_yield_pct: DecimalLike;
  clean_price_pct: DecimalLike;
  stressed_price_pct: DecimalLike;
  market_value: DecimalLike;
  stressed_market_value: DecimalLike;
  modified_duration: DecimalLike;
  dv01: DecimalLike;
  pnl: DecimalLike;
  pnl_pct: DecimalLike;
};

export type IssuerExposureSummary = {
  issuer_id: string;
  position_count: number;
  market_value: DecimalLike;
  dv01: DecimalLike;
  pnl: DecimalLike;
  weight_pct: DecimalLike;
};

export type PortfolioRiskResponse = {
  portfolio_id: string;
  name: string;
  synthetic_data: true;
  valuation_date: string;
  shock: ScenarioShock;
  total_face_value: DecimalLike;
  total_market_value: DecimalLike;
  total_stressed_market_value: DecimalLike;
  total_dv01: DecimalLike;
  weighted_modified_duration: DecimalLike;
  total_pnl: DecimalLike;
  total_pnl_pct: DecimalLike;
  positions: PositionStressResult[];
  by_issuer: IssuerExposureSummary[];
};

export function toNum(value: DecimalLike | null | undefined): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

const CURRENCY_COMPACT = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const CURRENCY_COMPACT_2 = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatMoney(value: DecimalLike, opts?: { signed?: boolean; decimals?: 0 | 2 }): string {
  const n = toNum(value);
  const abs = Math.abs(n);
  const formatter = opts?.decimals === 2 ? CURRENCY_COMPACT_2 : CURRENCY_COMPACT;
  const formatted = formatter.format(abs);
  if (n < 0) return `-${formatted}`;
  if (opts?.signed && n > 0) return `+${formatted}`;
  return formatted;
}

export function formatCompactMoney(value: DecimalLike, signed = false): string {
  const n = toNum(value);
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : "";
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  }
  return `${sign}$${abs.toFixed(0)}`;
}

export function formatPct(value: DecimalLike, opts?: { signed?: boolean; decimals?: number }): string {
  const n = toNum(value);
  const decimals = opts?.decimals ?? 2;
  const sign = n > 0 && opts?.signed ? "+" : "";
  return `${sign}${n.toFixed(decimals)}%`;
}

export function formatFixed(value: DecimalLike, decimals = 2): string {
  return toNum(value).toFixed(decimals);
}

export function pnlColorClass(value: DecimalLike): string {
  const n = toNum(value);
  if (n > 0) return "text-[#45E0BC]";
  if (n < 0) return "text-[#FF5A45]";
  return "text-[#EDEAE3]";
}
