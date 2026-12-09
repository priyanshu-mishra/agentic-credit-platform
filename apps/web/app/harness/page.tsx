import { HarnessStudio } from "@/components/harness/harness-studio";
import { upstream } from "@/lib/api";
import { parseIssuers, parseRunList } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Harness Studio | Aegis" };

export default async function HarnessPage() {
  const [issuersRes, runsRes] = await Promise.all([
    upstream("/v1/issuers", parseIssuers),
    upstream("/v1/runs?limit=50", parseRunList),
  ]);

  const issuers = issuersRes.ok ? issuersRes.data : [];
  const initialRuns = runsRes.ok ? runsRes.data : [];
  const issuersError = issuersRes.ok
    ? null
    : `${issuersRes.error.message} (${issuersRes.error.code})`;
  const runsError = runsRes.ok ? null : `${runsRes.error.message} (${runsRes.error.code})`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#222228] pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#F4F4F5]">
            Multi-agent harness studio
          </h1>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Dispatch parallel credit research batches, monitor active agent swarms, and audit verification telemetry.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#71717A]">
          {initialRuns.length} tracked run{initialRuns.length === 1 ? "" : "s"}
        </span>
      </header>

      <HarnessStudio
        issuers={issuers}
        initialRuns={initialRuns}
        issuersError={issuersError}
        runsError={runsError}
      />
    </div>
  );
}
