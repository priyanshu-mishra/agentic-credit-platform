import { ApprovalQueue } from "@/components/approvals/approval-queue";
import { upstream } from "@/lib/api";
import { parseRunDetail, parseRunList, type RunDetail } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Approvals | Aegis" };

export default async function ApprovalsPage() {
  const runsRes = await upstream("/v1/runs?limit=50", parseRunList);
  const initialRuns = runsRes.ok ? runsRes.data : [];
  const initialError = runsRes.ok
    ? null
    : `${runsRes.error.message} (${runsRes.error.code})`;

  const waitingRuns = initialRuns.filter((r) => r.status === "waiting_approval");
  const initialPendingDetails: Record<string, RunDetail> = {};

  if (waitingRuns.length > 0) {
    const details = await Promise.all(
      waitingRuns.map(async (r) => {
        const res = await upstream(`/v1/runs/${r.run_id}`, parseRunDetail);
        return { runId: r.run_id, res };
      }),
    );
    for (const item of details) {
      if (item.res.ok) {
        initialPendingDetails[item.runId] = item.res.data;
      }
    }
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#222228] pb-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#F4F4F5]">
            Human approval queue
          </h1>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Review verified draft revisions and sign off or reject exact revision hashes before publication.
          </p>
        </div>
        <span className="font-mono text-xs tabular-nums text-[#71717A]">
          {waitingRuns.length} pending decision{waitingRuns.length === 1 ? "" : "s"}
        </span>
      </header>

      <ApprovalQueue
        initialRuns={initialRuns}
        initialPendingDetails={initialPendingDetails}
        initialError={initialError}
      />
    </div>
  );
}
