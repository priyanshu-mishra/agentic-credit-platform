import { PortfolioWorkbench } from "@/components/portfolio/portfolio-workbench";
import type { PortfolioRiskResponse } from "@/components/portfolio/types";
import { apiBase } from "@/lib/api";

export const dynamic = "force-dynamic";

async function loadInitialPortfolio(): Promise<{
  portfolio: PortfolioRiskResponse | null;
  error: string | null;
}> {
  try {
    const res = await fetch(`${apiBase()}/v1/portfolio`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) {
      return { portfolio: null, error: `Portfolio service returned HTTP ${res.status}` };
    }
    const body: unknown = await res.json();
    if (
      typeof body !== "object" ||
      body === null ||
      !("positions" in body) ||
      !Array.isArray((body as { positions: unknown }).positions)
    ) {
      return { portfolio: null, error: "Unexpected response shape from portfolio service" };
    }
    return { portfolio: body as PortfolioRiskResponse, error: null };
  } catch {
    return {
      portfolio: null,
      error: "Portfolio risk service is currently unreachable.",
    };
  }
}

export default async function PortfolioPage() {
  const { portfolio, error } = await loadInitialPortfolio();

  return (
    <div className="space-y-5">
      <header className="space-y-1.5 border-b border-[rgba(237,234,227,0.13)] pb-4">
        <p className="font-readout text-[11px] uppercase tracking-[0.14em] text-[#45E0BC]">
          Deterministic Credit Risk &amp; Scenario Repricing
        </p>
        <h2 className="text-xl font-semibold tracking-tight text-[#EDEAE3]">
          Portfolio Risk &amp; Stress Workbench
        </h2>
        <p className="max-w-3xl text-sm text-[#A8A69F]">
          Inspect bond-level modified duration, DV01, and issuer concentration across the synthetic
          investment-grade credit book. Run parallel rate shocks, spread widening, and issuer-specific
          overrides repriced strictly in the Python Decimal engine.
        </p>
      </header>

      <PortfolioWorkbench initialPortfolio={portfolio} initialError={error} />
    </div>
  );
}
