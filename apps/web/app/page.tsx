import { getApiHealth } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const NAV_ITEMS = ["Research", "Issuers", "Portfolio", "Approvals", "Traces", "Evaluations"];

export default async function Home() {
  const result = await getApiHealth();

  const modeLabel =
    result.kind === "ok" && result.health.mode === "fixture"
      ? "FIXTURE MODE"
      : result.kind === "ok"
        ? "LIVE MODE"
        : "MODE UNKNOWN";
  const modeVariant = result.kind === "ok" ? "accent" : "warning";
  const apiLabel =
    result.kind === "ok" ? `API: ok v${result.health.version}` : "API: unreachable";
  // Synthetic status comes from the API. If it cannot be confirmed, still warn (fail safe).
  const syntheticLabel =
    result.kind === "ok"
      ? result.health.synthetic_data
        ? "SYNTHETIC DATA"
        : "SOURCE DATA"
      : "SYNTHETIC DATA (UNVERIFIED)";

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-teal-700"
      >
        Skip to content
      </a>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-700 bg-slate-900 px-4 py-2 text-slate-100">
        <h1 className="text-base font-semibold tracking-tight">Aegis</h1>
        <Badge variant={modeVariant} data-testid="mode-badge">
          {modeLabel}
        </Badge>
        <Badge variant="warning" data-testid="synthetic-badge">
          {syntheticLabel}
        </Badge>
        <span className="ml-auto text-xs" data-testid="api-status">
          {apiLabel}
          {result.kind === "unreachable" ? (
            <span className="text-amber-300"> ({result.reason})</span>
          ) : null}
        </span>
      </header>
      <div className="flex flex-1">
        <nav aria-label="Primary" className="w-48 shrink-0 border-r border-slate-300 bg-slate-50 p-2">
          <ul className="space-y-1 text-sm">
            {NAV_ITEMS.map((item) => (
              <li key={item}>
                <a
                  role="link"
                  aria-disabled="true"
                  tabIndex={0}
                  className="block cursor-not-allowed rounded px-2 py-1.5 text-slate-500"
                >
                  {item} <span className="text-xs">(M1+)</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main id="main" tabIndex={-1} className="flex-1 p-4">
          <Card className="max-w-2xl">
            <CardHeader>
              <CardTitle>Foundation (M0)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <p>
                This is the M0 foundation shell. No data is loaded and no calculations are
                performed yet; all data shown in later milestones is synthetic and labelled as such.
              </p>
              <p className="text-slate-600">
                The status above is read from the API health endpoint at request time.
              </p>
            </CardContent>
          </Card>
        </main>
      </div>
      <footer className="border-t border-slate-300 bg-slate-50 px-4 py-2 text-xs text-slate-600">
        Independent portfolio project. Not affiliated with any employer. No investment advice.
      </footer>
    </div>
  );
}
