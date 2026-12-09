import Link from "next/link";
import { LiveRun } from "@/components/run/live-run";
import { upstream } from "@/lib/api";
import { ID } from "@/lib/proxy";
import { parseRunDetail } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function RunPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const r = ID.run.test(runId) ? await upstream(`/v1/runs/${runId}`, parseRunDetail) : null;
  if (!r || !r.ok) {
    return (
      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Run unavailable</h2>
        <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-red-900" data-testid="run-error">
          {r ? `${r.error.message} (${r.error.code}, HTTP ${r.status})` : "Malformed run id."}
        </p>
        <p><Link className="text-teal-800 underline" href="/research">Back to research</Link></p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs"><Link className="text-teal-800 underline" href="/research">Research</Link> / run</p>
      <LiveRun initial={r.data} />
    </div>
  );
}
