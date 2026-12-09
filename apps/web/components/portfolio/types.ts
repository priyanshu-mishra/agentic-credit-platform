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

export type CurrencyTotals = {
  currency: string;
  position_count: number;
  face_value: DecimalLike;
  market_value: DecimalLike;
  stressed_market_value: DecimalLike;
  dv01: DecimalLike;
  pnl: DecimalLike;
  pnl_pct: DecimalLike;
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
  by_currency?: CurrencyTotals[];
  currency_note?: string | null;
};

export function toNum(value: DecimalLike | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const FORMATTER_CACHE = new Map<string, Intl.NumberFormat>();

function getCurrencyFormatter(currency: string, decimals: 0 | 2): Intl.NumberFormat {
  const key = `${currency}:${decimals}`;
  const cached = FORMATTER_CACHE.get(key);
  if (cached) return cached;
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  FORMATTER_CACHE.set(key, fmt);
  return fmt;
}

export function formatMoney(
  value: DecimalLike | null | undefined,
  opts?: { signed?: boolean; decimals?: 0 | 2; currency?: string },
): string {
  const n = toNum(value);
  if (n === null) return "n/a";
  const abs = Math.abs(n);
  const currency = opts?.currency ?? "USD";
  const formatter = getCurrencyFormatter(currency, opts?.decimals ?? 0);
  const formatted = formatter.format(abs);
  if (n < 0) return `-${formatted}`;
  if (opts?.signed && n > 0) return `+${formatted}`;
  return formatted;
}

export function formatCompactMoney(
  value: DecimalLike | null | undefined,
  signed = false,
  currency = "USD",
): string {
  const n = toNum(value);
  if (n === null) return "n/a";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : signed && n > 0 ? "+" : "";
  const sym = currency === "EUR" ? "€" : "$";
  if (abs >= 1_000_000) {
    return `${sign}${sym}${(abs / 1_000_000).toFixed(2)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${sym}${(abs / 1_000).toFixed(1)}K`;
  }
  return `${sign}${sym}${abs.toFixed(0)}`;
}

export function formatPct(
  value: DecimalLike | null | undefined,
  opts?: { signed?: boolean; decimals?: number },
): string {
  const n = toNum(value);
  if (n === null) return "n/a";
  const decimals = opts?.decimals ?? 2;
  const sign = n > 0 && opts?.signed ? "+" : "";
  return `${sign}${n.toFixed(decimals)}%`;
}

export function formatFixed(value: DecimalLike | null | undefined, decimals = 2): string {
  const n = toNum(value);
  if (n === null) return "n/a";
  return n.toFixed(decimals);
}

export function pnlColorClass(value: DecimalLike | null | undefined): string {
  const n = toNum(value);
  if (n === null) return "text-[#8C8A84]";
  if (n > 0) return "text-[#45E0BC]";
  if (n < 0) return "text-[#FF5A45]";
  return "text-[#EDEAE3]";
}
