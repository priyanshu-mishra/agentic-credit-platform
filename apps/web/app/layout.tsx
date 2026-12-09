import type { Metadata } from "next";
import "./globals.css";
import { getApiHealth } from "@/lib/api";
import { DEFAULT_AS_OF } from "@/lib/format";
import { DevModeProvider } from "@/components/shell/dev-mode-provider";
import { WorkbenchChrome } from "@/components/shell/workbench-chrome";

export const metadata: Metadata = {
  title: "Aegis",
  description: "Independent public-data portfolio project. Synthetic data only.",
};
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const result = await getApiHealth();
  const apiOk = result.kind === "ok";
  const syntheticData = apiOk ? result.health.synthetic_data : true;
  const modeLabel = apiOk ? (result.health.mode === "fixture" ? "FIXTURE MODE" : "LIVE MODE") : "MODE UNKNOWN";
  const apiLabel = apiOk ? `API: ok v${result.health.version}` : "API: unreachable";
  // Synthetic status comes from the API. If it cannot be confirmed, still warn (fail safe).
  const syntheticLabel = apiOk
    ? result.health.synthetic_data
      ? "SYNTHETIC DATA"
      : "SOURCE DATA"
    : "SYNTHETIC DATA (UNVERIFIED)";

  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#050608] text-[#EDEAE3] antialiased selection:bg-[#EDEAE3]/15 selection:text-[#EDEAE3]">
        <DevModeProvider>
          <WorkbenchChrome
            modeLabel={modeLabel}
            syntheticLabel={syntheticLabel}
            apiLabel={apiLabel}
            apiOk={apiOk}
            syntheticData={syntheticData}
            unreachableReason={result.kind === "unreachable" ? result.reason : undefined}
            defaultAsOf={DEFAULT_AS_OF.slice(0, 10)}
          >
            {children}
          </WorkbenchChrome>
        </DevModeProvider>
      </body>
    </html>
  );
}
