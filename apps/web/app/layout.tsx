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
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#09090B] text-[#F4F4F5] antialiased selection:bg-[#F4F4F5]/15 selection:text-[#F4F4F5]">
        <div className="flex min-h-screen flex-col">
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:border focus:border-[#F4F4F5] focus:bg-[#101013] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#F4F4F5] focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-[#F4F4F5]"
          >
            Skip to content
          </a>
          <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[#222228] bg-[#09090B] px-4 py-2.5 text-[#F4F4F5]">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#32323C] bg-[#16161B] font-mono text-[11px] font-semibold text-[#F4F4F5]"
              >
                A
              </span>
              <h1 className="text-sm font-semibold tracking-tight text-[#F4F4F5]">Aegis</h1>
            </div>
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-[#222228] sm:inline-block" />
            <Badge variant={result.kind === "ok" ? "default" : "warning"} data-testid="mode-badge">
              {modeLabel}
            </Badge>
            <Badge
              variant={result.kind === "ok" && !result.health.synthetic_data ? "default" : "warning"}
              data-testid="synthetic-badge"
            >
              {syntheticLabel}
            </Badge>
            <span className="font-mono text-[11px] tabular-nums text-[#71717A]" data-testid="data-cutoff">
              Default data cutoff: {DEFAULT_AS_OF.slice(0, 10)} (as-of)
            </span>
            <span className="ml-auto flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#A1A1AA]" data-testid="api-status">
              <span
                aria-hidden="true"
                className={
                  result.kind === "ok"
                    ? "h-1.5 w-1.5 rounded-full bg-[#34D399]"
                    : "h-1.5 w-1.5 rounded-full bg-[#FBBF24]"
                }
              />
              {apiLabel}
              {result.kind === "unreachable" ? <span className="text-[#FBBF24]"> ({result.reason})</span> : null}
            </span>
          </header>
          <div className="flex flex-1 flex-col md:flex-row">
            <Nav />
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 bg-[#09090B] p-4 focus:outline-none md:p-6">
              {children}
            </main>
          </div>
          <footer className="border-t border-[#222228] bg-[#09090B] px-4 py-2.5 text-xs text-[#71717A]">
            Independent portfolio project. Not affiliated with any employer. No investment advice.
          </footer>
        </div>
      </body>
    </html>
  );
}
