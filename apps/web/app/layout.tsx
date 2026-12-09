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
      <body className="min-h-screen bg-[#0A0B0D] text-[#E6E8EB] antialiased selection:bg-[#2DD4BF]/25 selection:text-[#E6E8EB]">
        <div className="flex min-h-screen flex-col">
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:border focus:border-[#2DD4BF] focus:bg-[#111317] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[#E6E8EB] focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-[#2DD4BF]"
          >
            Skip to content
          </a>
          <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-[#23272E] bg-[#0D0F13]/95 px-4 py-2.5 text-[#E6E8EB] backdrop-blur-md">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 items-center justify-center rounded border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 text-[10px] font-bold text-[#2DD4BF]"
              >
                A
              </span>
              <h1 className="text-sm font-semibold tracking-tight text-[#E6E8EB]">Aegis</h1>
            </div>
            <span aria-hidden="true" className="hidden h-3.5 w-px bg-[#23272E] sm:inline-block" />
            <Badge variant={result.kind === "ok" ? "accent" : "warning"} data-testid="mode-badge">
              {modeLabel}
            </Badge>
            <Badge variant="warning" data-testid="synthetic-badge">
              {syntheticLabel}
            </Badge>
            <span className="font-mono text-[11px] tabular-nums text-[#8B929C]" data-testid="data-cutoff">
              Default data cutoff: {DEFAULT_AS_OF.slice(0, 10)} (as-of)
            </span>
            <span className="ml-auto flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#C8CDD5]" data-testid="api-status">
              <span
                aria-hidden="true"
                className={
                  result.kind === "ok"
                    ? "h-1.5 w-1.5 rounded-full bg-[#2DD4BF]"
                    : "h-1.5 w-1.5 rounded-full bg-[#F59E0B]"
                }
              />
              {apiLabel}
              {result.kind === "unreachable" ? <span className="text-[#F59E0B]"> ({result.reason})</span> : null}
            </span>
          </header>
          <div className="flex flex-1 flex-col md:flex-row">
            <Nav />
            <main id="main" tabIndex={-1} className="min-w-0 flex-1 bg-[#0A0B0D] p-3 focus:outline-none md:p-5">
              {children}
            </main>
          </div>
          <footer className="border-t border-[#23272E] bg-[#0D0F13] px-4 py-2.5 text-xs text-[#8B929C]">
            Independent portfolio project. Not affiliated with any employer. No investment advice.
          </footer>
        </div>
      </body>
    </html>
  );
}
