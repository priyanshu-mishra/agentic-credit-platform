import type { Metadata } from "next";
import "./globals.css";
import { getApiHealth } from "@/lib/api";
import { DEFAULT_AS_OF } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Nav } from "@/components/shell/nav";

export const metadata: Metadata = {
  title: "Aegis",
  description: "Independent public-data portfolio project. Synthetic data only.",
};
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const result = await getApiHealth();
  const modeLabel = result.kind === "ok" ? (result.health.mode === "fixture" ? "FIXTURE MODE" : "LIVE MODE") : "MODE UNKNOWN";
  const apiLabel = result.kind === "ok" ? `API: ok v${result.health.version}` : "API: unreachable";
  // Synthetic status comes from the API. If it cannot be confirmed, still warn (fail safe).
  const syntheticLabel = result.kind === "ok" ? (result.health.synthetic_data ? "SYNTHETIC DATA" : "SOURCE DATA") : "SYNTHETIC DATA (UNVERIFIED)";

  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <div className="flex min-h-screen flex-col">
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:ring-2 focus:ring-teal-700">
            Skip to content
          </a>
          <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-700 bg-slate-900 px-4 py-2 text-slate-100">
            <h1 className="text-base font-semibold tracking-tight">Aegis</h1>
            <Badge variant={result.kind === "ok" ? "accent" : "warning"} data-testid="mode-badge">{modeLabel}</Badge>
            <Badge variant="warning" data-testid="synthetic-badge">{syntheticLabel}</Badge>
            <span className="text-xs text-slate-300" data-testid="data-cutoff">Default data cutoff: {DEFAULT_AS_OF.slice(0, 10)} (as-of)</span>
            <span className="ml-auto text-xs" data-testid="api-status">
              {apiLabel}
              {result.kind === "unreachable" ? <span className="text-amber-300"> ({result.reason})</span> : null}
            </span>
          </header>
          <div className="flex flex-1 flex-col md:flex-row">
            <Nav />
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-3 md:p-4">
              {children}
            </main>
          </div>
          <footer className="border-t border-slate-300 bg-slate-50 px-4 py-2 text-xs text-slate-600">
            Independent portfolio project. Not affiliated with any employer. No investment advice.
          </footer>
        </div>
      </body>
    </html>
  );
}
