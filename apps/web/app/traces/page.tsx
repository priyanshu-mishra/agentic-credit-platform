import { TracesOverview } from "@/components/traces/traces-overview";
import { upstream } from "@/lib/api";
import { parseRunList } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Traces | Aegis" };

export default async function TracesPage() {
  const runsRes = await upstream("/v1/runs?limit=50", parseRunList);
  const initialRuns = runsRes.ok ? runsRes.data : [];
  const initialError = runsRes.ok
    ? null
    : `${runsRes.error.message} (${runsRes.error.code})`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#222228] pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#F4F4F5]">
            Multi-agent traces explorer
          </h1>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Inspect execution mode, model assignments, budget caps, and step-by-step agent event timelines across runs.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#71717A]">
          {initialRuns.length} run{initialRuns.length === 1 ? "" : "s"}
        </span>
      </header>

      <TracesOverview initialRuns={initialRuns} initialError={initialError} />
    </div>
  );
}
