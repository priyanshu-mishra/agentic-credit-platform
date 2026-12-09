"use client";

import { useMemo, useState } from "react";
import { StressChart } from "@/components/portfolio/stress-chart";
import {
  formatFixed,
  formatMoney,
  formatPct,
  pnlColorClass,
  toNum,
  type PortfolioRiskResponse,
  type ScenarioShock,
} from "@/components/portfolio/types";
import { cn } from "@/lib/utils";

type ShockPreset = {
  id: string;
  label: string;
  rateBps: number;
  spreadBps: number;
};

const PRESETS: ReadonlyArray<ShockPreset> = [
  { id: "base", label: "Base (0 bps)", rateBps: 0, spreadBps: 0 },
  { id: "rates-25", label: "Rates +25 bps", rateBps: 25, spreadBps: 0 },
  { id: "rates-50", label: "Rates +50 bps", rateBps: 50, spreadBps: 0 },
  { id: "spreads-100", label: "Spreads +100 bps", rateBps: 0, spreadBps: 100 },
  { id: "crisis", label: "Crisis (+50r / +200s)", rateBps: 50, spreadBps: 200 },
  { id: "rally", label: "Rally (-50r / -25s)", rateBps: -50, spreadBps: -25 },
];

const OVERRIDE_ISSUERS = ["UPS", "VOD", "CMCSA", "VZ", "FDX", "ATT"] as const;

function csvEscape(value: string | number): string {
  const s = String(value);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

function buildPortfolioCsv(portfolio: PortfolioRiskResponse): string {
  const overridePairs = Object.entries(portfolio.shock.issuer_spread_overrides)
    .map(([k, v]) => `${k}:${v >= 0 ? "+" : ""}${v}bps`)
    .join(" ");
  const headerComments = [
    `# SYNTHETIC PORTFOLIO — FOR RESEARCH & STRESS-TESTING DEMONSTRATION ONLY`,
    `# Portfolio: ${portfolio.name} (${portfolio.portfolio_id}) | Valuation Date: ${portfolio.valuation_date}`,
    `# Scenario: Rate ${portfolio.shock.rate_bps} bps | Credit Spread ${portfolio.shock.spread_bps} bps${overridePairs ? ` | Issuer Overrides: ${overridePairs}` : ""}`,
  ];
  const columns = [
    "position_id",
    "position",
    "issuer_id",
    "currency",
    "rating_bucket",
    "face_value",
    "coupon_pct",
    "maturity_years",
    "base_yield_pct",
    "shocked_yield_pct",
    "clean_price_pct",
    "stressed_price_pct",
    "market_value",
    "stressed_market_value",
    "modified_duration",
    "dv01",
    "stressed_pnl",
    "stressed_pnl_pct",
  ];
  const rows = portfolio.positions.map((p) =>
    [
      p.position_id,
      p.label,
      p.issuer_id,
      p.currency,
      p.rating_bucket,
      p.face_value,
      p.coupon_pct,
      p.maturity_years,
      p.base_yield_pct,
      p.shocked_yield_pct,
      p.clean_price_pct,
      p.stressed_price_pct,
      p.market_value,
      p.stressed_market_value,
      p.modified_duration,
      p.dv01,
      p.pnl,
      p.pnl_pct,
    ]
      .map(csvEscape)
      .join(","),
  );
  return [...headerComments, columns.join(","), ...rows].join("\n");
}

function clampInt(value: string, min: number, max: number): number {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(min, Math.min(max, parsed));
}

export type PortfolioWorkbenchProps = {
  initialPortfolio: PortfolioRiskResponse | null;
  initialError: string | null;
};

export function PortfolioWorkbench({
  initialPortfolio,
  initialError,
}: PortfolioWorkbenchProps) {
  const [portfolio, setPortfolio] = useState<PortfolioRiskResponse | null>(initialPortfolio);
  const [error, setError] = useState<string | null>(initialError);
  const [running, setRunning] = useState(false);

  const [rateInput, setRateInput] = useState<string>(
    String(initialPortfolio?.shock.rate_bps ?? 0),
  );
  const [spreadInput, setSpreadInput] = useState<string>(
    String(initialPortfolio?.shock.spread_bps ?? 0),
  );
  const [overrideIssuer, setOverrideIssuer] = useState<string>(OVERRIDE_ISSUERS[0]);
  const [overrideBpsInput, setOverrideBpsInput] = useState<string>("50");
  const [overrides, setOverrides] = useState<Record<string, number>>(
    initialPortfolio?.shock.issuer_spread_overrides ?? {},
  );

  const [issuerFilter, setIssuerFilter] = useState<string>("ALL");

  const issuerList = useMemo(() => {
    if (!portfolio) return [...OVERRIDE_ISSUERS];
    const fromApi = portfolio.by_issuer.map((item) => item.issuer_id);
    return fromApi.length > 0 ? fromApi : [...OVERRIDE_ISSUERS];
  }, [portfolio]);

  const filteredPositions = useMemo(() => {
    if (!portfolio) return [];
    if (issuerFilter === "ALL") return portfolio.positions;
    return portfolio.positions.filter((pos) => pos.issuer_id === issuerFilter);
  }, [portfolio, issuerFilter]);

  async function executeStress(shock: ScenarioShock) {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/portfolio/stress", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(shock),
        cache: "no-store",
      });
      const body: unknown = await res.json();
      if (!res.ok) {
        const msg =
          typeof body === "object" && body !== null && "message" in body && typeof body.message === "string"
            ? body.message
            : typeof body === "object" && body !== null && "detail" in body && typeof body.detail === "string"
              ? body.detail
              : `Stress request failed (HTTP ${res.status})`;
        setError(msg);
        return;
      }
      setPortfolio(body as PortfolioRiskResponse);
    } catch {
      setError("Portfolio stress service is currently unreachable.");
    } finally {
      setRunning(false);
    }
  }

  function handlePresetClick(preset: ShockPreset) {
    setRateInput(String(preset.rateBps));
    setSpreadInput(String(preset.spreadBps));
    setOverrides({});
    void executeStress({
      rate_bps: preset.rateBps,
      spread_bps: preset.spreadBps,
      issuer_spread_overrides: {},
    });
  }

  function handleAddOverride() {
    const bps = clampInt(overrideBpsInput, -500, 1500);
    setOverrides((prev) => ({ ...prev, [overrideIssuer]: bps }));
  }

  function handleRemoveOverride(issuerId: string) {
    setOverrides((prev) => {
      const next = { ...prev };
      delete next[issuerId];
      return next;
    });
  }

  function handleSubmitStress(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const rateBps = clampInt(rateInput, -500, 1000);
    const spreadBps = clampInt(spreadInput, -500, 1500);
    setRateInput(String(rateBps));
    setSpreadInput(String(spreadBps));
    void executeStress({
      rate_bps: rateBps,
      spread_bps: spreadBps,
      issuer_spread_overrides: overrides,
    });
  }

  function handleExportCsv() {
    if (!portfolio) return;
    const csv = buildPortfolioCsv(portfolio);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `aegis-synthetic-portfolio-${portfolio.valuation_date}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  const activePresetId = useMemo(() => {
    if (!portfolio) return null;
    if (Object.keys(portfolio.shock.issuer_spread_overrides).length > 0) return null;
    const match = PRESETS.find(
      (p) =>
        p.rateBps === portfolio.shock.rate_bps && p.spreadBps === portfolio.shock.spread_bps,
    );
    return match?.id ?? null;
  }, [portfolio]);

  const overrideEntries = Object.entries(overrides);

  return (
    <div className="space-y-5" data-testid="portfolio-workbench">
      {/* Synthetic Badge + Valuation Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[rgba(237,234,227,0.18)] bg-[#0A0C10] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span
            data-testid="synthetic-portfolio-badge"
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-[rgba(255,176,32,0.45)] bg-[rgba(255,176,32,0.1)] px-2 py-0.5 font-readout text-[10px] font-medium uppercase tracking-[0.14em] text-[#FFB020]"
          >
            SYNTHETIC PORTFOLIO
          </span>
          <span className="text-xs text-[#EDEAE3]">
            {portfolio?.name ?? "Aegis Synthetic IG Credit Book"}
          </span>
          {portfolio ? (
            <span className="font-readout text-[11px] text-[#8C8A84]">
              ID: {portfolio.portfolio_id}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-4 font-readout text-[11px] text-[#A8A69F]">
          <span>
            Valuation date:{" "}
            <strong className="font-medium text-[#EDEAE3]" data-testid="portfolio-valuation-date">
              {portfolio?.valuation_date ?? "2026-11-30"}
            </strong>
          </span>
          {portfolio ? (
            <span className="text-[#8C8A84]">
              Active shock:{" "}
              <span className="text-[#EDEAE3]">
                {portfolio.shock.rate_bps >= 0 ? `+${portfolio.shock.rate_bps}` : portfolio.shock.rate_bps}r
                {" / "}
                {portfolio.shock.spread_bps >= 0 ? `+${portfolio.shock.spread_bps}` : portfolio.shock.spread_bps}s
              </span>
            </span>
          ) : null}
        </div>
      </div>

      {/* Error banner */}
      {error ? (
        <div
          role="alert"
          data-testid="portfolio-error"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border border-[rgba(255,90,69,0.45)] bg-[rgba(255,90,69,0.08)] px-4 py-3 text-xs text-[#EDEAE3]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() =>
              void executeStress({
                rate_bps: clampInt(rateInput, -500, 1000),
                spread_bps: clampInt(spreadInput, -500, 1500),
                issuer_spread_overrides: overrides,
              })
            }
            className="rounded-[2px] border border-[rgba(237,234,227,0.28)] px-2.5 py-1 font-readout text-[11px] text-[#EDEAE3] transition-[background-color] duration-150 hover:bg-[#141A24]"
          >
            Retry
          </button>
        </div>
      ) : null}

      {/* 4-cell Hairline KPI Strip */}
      <section
        aria-label="Portfolio summary KPIs"
        data-testid="portfolio-kpi-strip"
        className="grid grid-cols-1 divide-y divide-[rgba(237,234,227,0.13)] rounded-[3px] border border-[rgba(237,234,227,0.14)] border-t-2 border-t-[#38BDF8]/55 bg-[#0A0C10] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x"
      >
        <div className="p-4">
          <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
            Market value
          </p>
          <p
            data-testid="kpi-market-value"
            className="mt-1.5 font-readout text-xl font-medium tracking-tight text-[#EDEAE3]"
          >
            {portfolio ? formatMoney(portfolio.total_market_value) : "—"}
          </p>
          <p className="mt-1 font-readout text-[11px] text-[#8C8A84]">
            {portfolio ? `Face ${formatMoney(portfolio.total_face_value)}` : "Awaiting API"}
          </p>
        </div>

        <div className="border-t border-[rgba(237,234,227,0.13)] p-4 sm:border-l sm:border-t-0 lg:border-l-0">
          <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
            Portfolio DV01
          </p>
          <p
            data-testid="kpi-dv01"
            className="mt-1.5 font-readout text-xl font-medium tracking-tight text-[#EDEAE3]"
          >
            {portfolio ? formatMoney(portfolio.total_dv01) : "—"}
          </p>
          <p className="mt-1 font-readout text-[11px] text-[#8C8A84]">
            Per +1 bp parallel shift
          </p>
        </div>

        <div className="border-t border-[rgba(237,234,227,0.13)] p-4 lg:border-t-0">
          <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
            Mod. duration
          </p>
          <p
            data-testid="kpi-mod-duration"
            className="mt-1.5 font-readout text-xl font-medium tracking-tight text-[#EDEAE3]"
          >
            {portfolio ? `${formatFixed(portfolio.weighted_modified_duration, 2)} yrs` : "—"}
          </p>
          <p className="mt-1 font-readout text-[11px] text-[#8C8A84]">
            MV-weighted Macaulay/Mod.
          </p>
        </div>

        <div className="border-t border-[rgba(237,234,227,0.13)] p-4 sm:border-l lg:border-l-0 lg:border-t-0">
          <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#8C8A84]">
            Stressed P&amp;L
          </p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <p
              data-testid="kpi-stressed-pnl"
              className={cn(
                "font-readout text-xl font-medium tracking-tight",
                portfolio ? pnlColorClass(portfolio.total_pnl) : "text-[#EDEAE3]",
              )}
            >
              {portfolio ? formatMoney(portfolio.total_pnl, { signed: true }) : "—"}
            </p>
            {portfolio ? (
              <span
                data-testid="kpi-stressed-pnl-pct"
                className={cn(
                  "font-readout text-xs font-medium",
                  pnlColorClass(portfolio.total_pnl_pct),
                )}
              >
                ({formatPct(portfolio.total_pnl_pct, { signed: true })})
              </span>
            ) : null}
          </div>
          <p className="mt-1 font-readout text-[11px] text-[#8C8A84]">
            {portfolio
              ? `Stressed MV ${formatMoney(portfolio.total_stressed_market_value)}`
              : "Full repricing via Python"}
          </p>
        </div>
      </section>

      {/* Currency-Separated Totals (Never silently merge USD and EUR without FX) */}
      {portfolio?.by_currency && portfolio.by_currency.length > 0 ? (
        <section
          aria-label="Totals by reporting currency"
          data-testid="portfolio-currency-breakdown"
          className="rounded-[2px] border border-[rgba(237,234,227,0.13)] bg-[#0A0C10] px-4 py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <span className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#A8A69F]">
              Totals by Currency (No FX Conversion Applied)
            </span>
            {portfolio.currency_note ? (
              <span className="font-readout text-[10px] text-[#FFB020]">
                {portfolio.currency_note}
              </span>
            ) : null}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {portfolio.by_currency.map((ccy) => (
              <div
                key={ccy.currency}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[rgba(237,234,227,0.12)] bg-[#050608] px-3 py-2 font-readout text-xs"
              >
                <span className="font-semibold text-[#EDEAE3]">
                  {ccy.currency}{" "}
                  <span className="font-normal text-[#8C8A84]">
                    ({ccy.position_count} bonds)
                  </span>
                </span>
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span className="text-[#A8A69F]">
                    MV {formatMoney(ccy.market_value, { currency: ccy.currency })}
                  </span>
                  <span className="text-[#8C8A84]">
                    DV01 {formatMoney(ccy.dv01, { currency: ccy.currency })}
                  </span>
                  <span className={cn("font-medium", pnlColorClass(ccy.pnl))}>
                    P&amp;L {formatMoney(ccy.pnl, { signed: true, currency: ccy.currency })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Scenario Control Strip */}
      <section
        aria-label="Stress scenario controls"
        className="space-y-4 rounded-[3px] border border-[rgba(237,234,227,0.14)] border-t-2 border-t-[#38BDF8]/50 bg-[#0A0C10] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(237,234,227,0.13)] pb-3">
          <div>
            <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#38BDF8]">
              Deterministic Repricing Engine
            </p>
            <h3 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">Scenario Control Strip</h3>
          </div>
          <span
            aria-live="polite"
            className="font-readout text-[11px] text-[#8C8A84]"
          >
            {running ? "Repricing portfolio..." : "All calculations server-side (Decimal)"}
          </span>
        </div>

        {/* Quick Shock Presets */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Quick shock presets">
          {PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={running}
                onClick={() => handlePresetClick(preset)}
                data-testid={`preset-${preset.id}`}
                className={cn(
                  "rounded-[3px] border px-2.5 py-1 font-readout text-[11px] transition-[background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8] disabled:opacity-50",
                  active
                    ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 font-medium text-[#EDEAE3]"
                    : "border-[rgba(237,234,227,0.18)] bg-[#050608] text-[#A8A69F] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Custom Shock Inputs + Issuer Override + Run Stress CTA */}
        <form onSubmit={handleSubmitStress} className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-2">
            <label
              htmlFor="rate-shock-bps"
              className="mb-1 block font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]"
            >
              Rate shock (bps)
            </label>
            <input
              id="rate-shock-bps"
              type="number"
              min={-500}
              max={1000}
              step={5}
              value={rateInput}
              onChange={(e) => setRateInput(e.target.value)}
              className="w-full rounded-[3px] border border-[rgba(237,234,227,0.2)] bg-[#050608] px-2.5 py-1.5 font-readout text-xs text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.34)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <label
              htmlFor="spread-shock-bps"
              className="mb-1 block font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]"
            >
              Credit spread shock (bps)
            </label>
            <input
              id="spread-shock-bps"
              type="number"
              min={-500}
              max={1500}
              step={5}
              value={spreadInput}
              onChange={(e) => setSpreadInput(e.target.value)}
              className="w-full rounded-[3px] border border-[rgba(237,234,227,0.2)] bg-[#050608] px-2.5 py-1.5 font-readout text-xs text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.34)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
            />
          </div>

          <div className="lg:col-span-5">
            <label
              htmlFor="issuer-override-select"
              className="mb-1 block font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]"
            >
              Per-issuer spread override (optional)
            </label>
            <div className="flex items-center gap-2">
              <select
                id="issuer-override-select"
                value={overrideIssuer}
                onChange={(e) => setOverrideIssuer(e.target.value)}
                className="rounded-[3px] border border-[rgba(237,234,227,0.2)] bg-[#050608] px-2.5 py-1.5 font-readout text-xs text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.34)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
              >
                {OVERRIDE_ISSUERS.map((issuer) => (
                  <option key={issuer} value={issuer}>
                    {issuer}
                  </option>
                ))}
              </select>
              <input
                aria-label="Issuer spread override in basis points"
                type="number"
                min={-500}
                max={1500}
                step={5}
                value={overrideBpsInput}
                onChange={(e) => setOverrideBpsInput(e.target.value)}
                className="w-24 rounded-[3px] border border-[rgba(237,234,227,0.2)] bg-[#050608] px-2.5 py-1.5 font-readout text-xs text-[#EDEAE3] transition-[border-color,box-shadow] duration-150 hover:border-[rgba(237,234,227,0.34)] focus:border-[#38BDF8] focus:ring-1 focus:ring-[#38BDF8]/30 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddOverride}
                className="rounded-[3px] border border-[rgba(237,234,227,0.24)] bg-[#050608] px-2.5 py-1.5 font-readout text-[11px] text-[#EDEAE3] transition-[background-color,border-color] duration-150 hover:border-[#38BDF8]/55 hover:bg-[#38BDF8]/10"
              >
                + Override
              </button>
            </div>
          </div>

          <div className="flex justify-end lg:col-span-3">
            <button
              type="submit"
              disabled={running}
              data-testid="run-stress-button"
              className="w-full rounded-[3px] bg-[#EDEAE3] px-4 py-1.5 font-readout text-xs font-medium text-[#050608] transition-[opacity,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-[#FFFFFF] disabled:opacity-50 lg:w-auto"
            >
              {running ? "Running..." : "Run stress"}
            </button>
          </div>
        </form>

        {/* Active Issuer Override Chips */}
        {overrideEntries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[rgba(237,234,227,0.1)] pt-2.5">
            <span className="font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]">
              Active overrides:
            </span>
            {overrideEntries.map(([issuerId, bps]) => (
              <span
                key={issuerId}
                className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#38BDF8]/55 bg-[#38BDF8]/12 px-2 py-0.5 font-readout text-[11px] text-[#EDEAE3]"
              >
                <span>
                  {issuerId}: {bps >= 0 ? `+${bps}` : bps} bps
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${issuerId} spread override`}
                  onClick={() => handleRemoveOverride(issuerId)}
                  className="text-[#A8A69F] hover:text-[#EDEAE3]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </section>

      {/* Side-by-side Stress Chart + Issuer Exposure Hairline Table */}
      {portfolio ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <StressChart byIssuer={portfolio.by_issuer} positions={portfolio.positions} />
          </div>

          <section
            aria-label="Issuer exposure summary"
            className="flex flex-col rounded-[3px] border border-[rgba(237,234,227,0.14)] bg-[#0A0C10] p-4 xl:col-span-5"
          >
            <div className="mb-3 border-b border-[rgba(237,234,227,0.13)] pb-3">
              <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#45E0BC]">
                Concentration &amp; Risk
              </p>
              <h3 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">Issuer Exposure</h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[rgba(237,234,227,0.18)] font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]">
                    <th className="py-2 pr-3 font-medium">Issuer</th>
                    <th className="py-2 pr-3 text-right font-medium">Bonds</th>
                    <th className="py-2 pr-3 text-right font-medium">Market Value</th>
                    <th className="py-2 pr-3 text-right font-medium">Weight %</th>
                    <th className="py-2 pr-3 text-right font-medium">DV01</th>
                    <th className="py-2 text-right font-medium">Stressed P&amp;L</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(237,234,227,0.1)] font-readout text-xs">
                  {portfolio.by_issuer.map((row) => (
                    <tr
                      key={row.issuer_id}
                      className="transition-[background-color] duration-150 hover:bg-[#141A24]/60"
                    >
                      <td className="py-2.5 pr-3 font-medium text-[#EDEAE3]">{row.issuer_id}</td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">{row.position_count}</td>
                      <td className="py-2.5 pr-3 text-right text-[#EDEAE3]">
                        {formatMoney(row.market_value)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatPct(row.weight_pct, { decimals: 1 })}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatMoney(row.dv01)}
                      </td>
                      <td className={cn("py-2.5 text-right font-medium", pnlColorClass(row.pnl))}>
                        {formatMoney(row.pnl, { signed: true })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Full Position Risk Table */}
      {portfolio ? (
        <section
          aria-label="Position risk table"
          className="rounded-[3px] border border-[rgba(237,234,227,0.14)] bg-[#0A0C10] p-4"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(237,234,227,0.13)] pb-3">
            <div>
              <p className="font-readout text-[10px] uppercase tracking-[0.14em] text-[#38BDF8]">
                Bond-Level Analytics
              </p>
              <h3 className="mt-0.5 text-sm font-medium text-[#EDEAE3]">
                Position Risk Table ({filteredPositions.length} of {portfolio.positions.length})
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Filter positions by issuer"
                className="flex flex-wrap items-center gap-1"
              >
                <button
                  type="button"
                  aria-pressed={issuerFilter === "ALL"}
                  onClick={() => setIssuerFilter("ALL")}
                  className={cn(
                    "rounded-[3px] border px-2 py-1 font-readout text-[11px] transition-[background-color,color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]",
                    issuerFilter === "ALL"
                      ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 font-medium text-[#EDEAE3]"
                      : "border-[rgba(237,234,227,0.18)] bg-[#050608] text-[#A8A69F] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]",
                  )}
                >
                  All
                </button>
                {issuerList.map((issuerId) => {
                  const active = issuerFilter === issuerId;
                  return (
                    <button
                      key={issuerId}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setIssuerFilter(issuerId)}
                      className={cn(
                        "rounded-[3px] border px-2 py-1 font-readout text-[11px] transition-[background-color,color,border-color] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38BDF8]",
                        active
                          ? "border-[#38BDF8]/70 bg-[#38BDF8]/12 font-medium text-[#EDEAE3]"
                          : "border-[rgba(237,234,227,0.18)] bg-[#050608] text-[#A8A69F] hover:border-[#38BDF8]/40 hover:text-[#EDEAE3]",
                      )}
                    >
                      {issuerId}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                data-testid="export-csv-button"
                className="rounded-[3px] border border-[rgba(237,234,227,0.24)] bg-[#050608] px-3 py-1 font-readout text-[11px] text-[#EDEAE3] transition-[background-color,border-color] duration-150 hover:border-[#38BDF8]/55 hover:bg-[#38BDF8]/10"
              >
                Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left" data-testid="position-risk-table">
              <thead>
                <tr className="border-b border-[rgba(237,234,227,0.18)] font-readout text-[10px] uppercase tracking-[0.12em] text-[#8C8A84]">
                  <th className="py-2 pr-3 font-medium">Position</th>
                  <th className="py-2 pr-3 font-medium">Issuer</th>
                  <th className="py-2 pr-3 text-right font-medium">Coupon</th>
                  <th className="py-2 pr-3 text-right font-medium">Mat.</th>
                  <th className="py-2 pr-3 text-right font-medium">Base Yield</th>
                  <th className="py-2 pr-3 text-right font-medium">Shocked Yield</th>
                  <th className="py-2 pr-3 text-right font-medium">Price</th>
                  <th className="py-2 pr-3 text-right font-medium">Market Value</th>
                  <th className="py-2 pr-3 text-right font-medium">Mod. Dur.</th>
                  <th className="py-2 pr-3 text-right font-medium">DV01</th>
                  <th className="py-2 text-right font-medium">Stressed P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(237,234,227,0.1)] font-readout text-xs">
                {filteredPositions.map((pos) => {
                  const yieldChanged = toNum(pos.shocked_yield_pct) !== toNum(pos.base_yield_pct);
                  return (
                    <tr
                      key={pos.position_id}
                      className="transition-[background-color] duration-150 hover:bg-[#141A24]/60"
                    >
                      <td className="py-2.5 pr-3">
                        <div className="font-sans text-xs font-medium text-[#EDEAE3]">
                          {pos.label}
                        </div>
                        <div className="font-readout text-[10px] text-[#8C8A84]">
                          {pos.position_id} · {pos.rating_bucket} · {pos.currency}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 text-[#EDEAE3]">{pos.issuer_id}</td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatPct(pos.coupon_pct)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatFixed(pos.maturity_years, 1)}y
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatPct(pos.base_yield_pct)}
                      </td>
                      <td
                        className={cn(
                          "py-2.5 pr-3 text-right",
                          yieldChanged ? "text-[#6C9CFF]" : "text-[#A8A69F]",
                        )}
                      >
                        {formatPct(pos.shocked_yield_pct)}
                      </td>
                      <td
                        className="py-2.5 pr-3 text-right text-[#EDEAE3]"
                        title={`Base clean price: ${formatFixed(pos.clean_price_pct, 2)}`}
                      >
                        {formatFixed(pos.stressed_price_pct, 2)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#EDEAE3]">
                        {formatMoney(pos.market_value, { currency: pos.currency })}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatFixed(pos.modified_duration, 2)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-[#A8A69F]">
                        {formatMoney(pos.dv01, { currency: pos.currency })}
                      </td>
                      <td className={cn("py-2.5 text-right font-medium", pnlColorClass(pos.pnl))}>
                        {formatMoney(pos.pnl, { signed: true, currency: pos.currency })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
