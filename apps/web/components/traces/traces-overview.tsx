"use client";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { FadeIn } from "@/components/ui/motion-primitives";
import { fetchParsed } from "@/lib/client";
import { fmtTime } from "@/lib/format";
import { parseRunList, type RunRecord, type RunStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type FilterId = "all" | "live" | "fixture" | "waiting_approval" | "published" | "failed";

const FILTERS: ReadonlyArray<{ id: FilterId; label: string }> = [
  { id: "all", label: "All" },
  { id: "live", label: "Live" },
  { id: "fixture", label: "Fixture" },
  { id: "waiting_approval", label: "Waiting approval" },
  { id: "published", label: "Published" },
  { id: "failed", label: "Failed" },
];

const STATUS_STYLE: Record<RunStatus, { label: string; cls: string }> = {
  queued: { label: "Queued", cls: "border-[#222228] bg-[#16161B] text-[#A1A1AA]" },
  running: { label: "Running", cls: "border-[#60A5FA]/35 bg-[#60A5FA]/10 text-[#93C5FD]" },
  waiting_approval: {
    label: "Waiting approval",
    cls: "border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FBBF24]",
  },
  cancel_requested: {
    label: "Cancel requested",
    cls: "border-[#FBBF24]/35 bg-[#FBBF24]/10 text-[#FBBF24]",
  },
  cancelled: { label: "Cancelled", cls: "border-[#222228] bg-[#16161B] text-[#71717A]" },
  failed: { label: "Failed", cls: "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]" },
  rejected: { label: "Rejected", cls: "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]" },
  published: { label: "Published", cls: "border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]" },
};

function matchesFilter(run: RunRecord, filter: FilterId): boolean {
  if (filter === "all") return true;
  if (filter === "live") return run.mode === "live";
  if (filter === "fixture") return run.mode === "fixture";
  return run.status === filter;
}

export function TracesOverview({
  initialRuns,
  initialError,
}: {
  initialRuns: RunRecord[];
  initialError: string | null;
}) {
  const [runs, setRuns] = useState<RunRecord[]>(initialRuns);
  const [filter, setFilter] = useState<FilterId>("all");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const counts = useMemo(() => {
    const out: Record<FilterId, number> = {
      all: runs.length,
      live: 0,
      fixture: 0,
      waiting_approval: 0,
      published: 0,
      failed: 0,
    };
    for (const r of runs) {
      if (r.mode === "live") out.live += 1;
      else out.fixture += 1;
      if (r.status === "waiting_approval") out.waiting_approval += 1;
      else if (r.status === "published") out.published += 1;
      else if (r.status === "failed") out.failed += 1;
    }
    return out;
  }, [runs]);

  const filteredRuns = useMemo(
    () => runs.filter((r) => matchesFilter(r, filter)),
    [runs, filter],
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const res = await fetchParsed("/api/runs", parseRunList);
    if (res.ok) {
      setRuns(res.data);
      setError(null);
    } else {
      setError(`${res.error.message} (${res.error.code})`);
    }
    setRefreshing(false);
  }, []);

  return (
    <div className="space-y-4">
      {error ? (
        <p
          role="alert"
          className="rounded-md border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
        >
          Unable to load run traces: {error}
        </p>
      ) : null}

      <FadeIn>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="group"
            aria-label="Filter traces by mode or status"
            className="flex flex-wrap items-center gap-1.5"
          >
            {FILTERS.map((item) => {
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(item.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F4F4F5]",
                    active
                      ? "border-[#F4F4F5]/40 bg-[#F4F4F5] font-medium text-[#09090B]"
                      : "border-[#222228] bg-[#101013] text-[#A1A1AA] hover:border-[#34343D] hover:text-[#F4F4F5]",
                  )}
                >
                  <span>{item.label}</span>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active ? "text-[#09090B]/75" : "text-[#71717A]",
                    )}
                  >
                    {counts[item.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void refresh()}
            className="border-[#222228] bg-[#16161B] text-[#A1A1AA] hover:text-[#F4F4F5]"
          >
            {refreshing ? "Refreshing…" : "Refresh traces"}
          </Button>
        </div>
      </FadeIn>

      <FadeIn delay={0.04}>
        <section
          aria-label="Multi-agent run traces table"
          className="rounded-lg border border-[#222228] bg-[#101013]"
          data-testid="traces-overview-table"
        >
          {filteredRuns.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#71717A]">
              No runs match the selected filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs text-[#F4F4F5]">
                <thead>
                  <tr className="border-b border-[#222228] bg-[#16161B] text-[#A1A1AA]">
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Run ID</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Mode</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Model</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Issuers</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Budget caps</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Status</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Created / updated</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Trace</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222228]">
                  {filteredRuns.map((run) => {
                    const st = STATUS_STYLE[run.status];
                    return (
                      <tr key={run.run_id} className="transition-colors hover:bg-[#16161B]/60">
                        <td className="px-3.5 py-2.5 align-top">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[#F4F4F5]">
                              {run.run_id.slice(0, 14)}
                            </span>
                            <CopyButton value={run.run_id} label="Copy" />
                          </div>
                          {run.error ? (
                            <p
                              className="mt-1.5 max-w-xs break-words rounded border border-[#F87171]/35 bg-[#F87171]/10 px-2 py-1 text-[11px] text-[#FCA5A5]"
                              title={run.error}
                            >
                              {run.error}
                            </p>
                          ) : null}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top font-mono text-[#A1A1AA]">
                          {run.mode === "fixture" ? "Fixture" : "Live"}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top font-mono text-[#A1A1AA]">
                          {run.model ?? "—"}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top font-mono text-[#F4F4F5]">
                          {run.issuer_ids.join(", ")}
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top font-mono text-[11px] tabular-nums text-[#A1A1AA]">
                          <div>{run.budget.max_model_calls} calls</div>
                          <div className="text-[#71717A]">
                            {run.budget.max_total_tokens.toLocaleString("en-US")} tok · {run.budget.deadline_seconds}s
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top">
                          <span
                            className={cn(
                              "inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px]",
                              st.cls,
                            )}
                          >
                            {st.label}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top font-mono text-[11px] tabular-nums text-[#71717A]">
                          <div>{fmtTime(run.created_at)}</div>
                          <div className="text-[#A1A1AA]">{fmtTime(run.updated_at)}</div>
                        </td>
                        <td className="whitespace-nowrap px-3.5 py-2.5 align-top">
                          <Link
                            href={`/research/${run.run_id}#trace`}
                            className="inline-flex items-center rounded-md border border-[#222228] bg-[#16161B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#3A3A44] hover:bg-[#1E1E24]"
                          >
                            Open trace
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </FadeIn>
    </div>
  );
}
