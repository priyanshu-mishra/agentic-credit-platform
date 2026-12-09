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
      <div className="space-y-3 rounded-md border border-[#23272E] bg-[#111317] p-5">
        <h2 className="text-lg font-semibold text-[#E6E8EB]">Run unavailable</h2>
        <p
          role="alert"
          className="rounded border border-[#F87171]/40 bg-[#F87171]/10 p-3 text-xs text-[#F87171]"
          data-testid="run-error"
        >
          {r ? `${r.error.message} (${r.error.code}, HTTP ${r.status})` : "Malformed run id."}
        </p>
        <p>
          <Link
            className="text-xs text-[#2DD4BF] underline decoration-[#2DD4BF]/40 underline-offset-2 hover:text-[#5EEAD4]"
            href="/research"
          >
            Back to research
          </Link>
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-[#8B929C]">
        <Link
          className="text-[#2DD4BF] underline decoration-[#2DD4BF]/40 underline-offset-2 transition-colors hover:text-[#5EEAD4]"
          href="/research"
        >
          Research
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-mono text-[#E6E8EB]">run</span>
      </nav>
      <LiveRun initial={r.data} />
    </div>
  );
}
