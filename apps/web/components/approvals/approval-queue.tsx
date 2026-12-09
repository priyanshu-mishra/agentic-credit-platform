"use client";
import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { FadeIn, StatusPulse } from "@/components/ui/motion-primitives";
import { fetchParsed } from "@/lib/client";
import { fmtTime } from "@/lib/format";
import {
  parseApproval,
  parseRunDetail,
  parseRunList,
  type RunDetail,
  type RunRecord,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type DecisionFeedback = { kind: "ok" | "error"; text: string };

export function ApprovalQueue({
  initialRuns,
  initialPendingDetails,
  initialError,
}: {
  initialRuns: RunRecord[];
  initialPendingDetails: Record<string, RunDetail>;
  initialError: string | null;
}) {
  const [runs, setRuns] = useState<RunRecord[]>(initialRuns);
  const [detailsByRunId, setDetailsByRunId] =
    useState<Record<string, RunDetail>>(initialPendingDetails);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyByRunId, setBusyByRunId] = useState<Record<string, boolean>>({});
  const [feedbackByRunId, setFeedbackByRunId] = useState<Record<string, DecisionFeedback>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(initialError);

  const pendingRuns = useMemo(
    () => runs.filter((r) => r.status === "waiting_approval"),
    [runs],
  );

  const decidedRuns = useMemo(
    () => runs.filter((r) => r.status === "published" || r.status === "rejected"),
    [runs],
  );

  const refreshQueue = useCallback(async () => {
    setRefreshing(true);
    const listRes = await fetchParsed("/api/runs", parseRunList);
    if (!listRes.ok) {
      setRefreshError(`${listRes.error.message} (${listRes.error.code})`);
      setRefreshing(false);
      return;
    }

    setRefreshError(null);
    setRuns(listRes.data);

    const waiting = listRes.data.filter((r) => r.status === "waiting_approval");
    if (waiting.length > 0) {
      const detailResults = await Promise.all(
        waiting.map(async (r) => {
          const d = await fetchParsed(`/api/runs/${r.run_id}`, parseRunDetail);
          return { runId: r.run_id, d };
        }),
      );
      setDetailsByRunId((prev) => {
        const next = { ...prev };
        for (const item of detailResults) {
          if (item.d.ok) next[item.runId] = item.d.data;
        }
        return next;
      });
    }
    setRefreshing(false);
  }, []);

  async function submitDecision(runId: string, revisionHash: string | null, decision: "approve" | "reject") {
    if (!revisionHash) {
      setFeedbackByRunId((prev) => ({
        ...prev,
        [runId]: { kind: "error", text: "Revision hash is missing; reload the queue to inspect." },
      }));
      return;
    }

    const reasonText = (reasons[runId] ?? "").trim();
    if (decision === "reject" && reasonText.length === 0) {
      setFeedbackByRunId((prev) => ({
        ...prev,
        [runId]: { kind: "error", text: "A written rationale is required before rejecting a revision." },
      }));
      return;
    }

    setBusyByRunId((prev) => ({ ...prev, [runId]: true }));
    setFeedbackByRunId((prev) => {
      const next = { ...prev };
      delete next[runId];
      return next;
    });

    const res = await fetchParsed(`/api/runs/${runId}/approvals`, parseApproval, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        revision_hash: revisionHash,
        decision,
        reason: decision === "reject" ? reasonText : reasonText,
      }),
    });

    if (res.ok) {
      setFeedbackByRunId((prev) => ({
        ...prev,
        [runId]: {
          kind: "ok",
          text: `Recorded ${res.data.decision} decision for ${revisionHash.slice(0, 14)}. Run is resuming on the worker.`,
        },
      }));
      await refreshQueue();
    } else {
      const text =
        res.status === 409
          ? `Refused (409, stale revision): ${res.error.message} Refreshing queue to load the current revision.`
          : `Refused (${res.status}): ${res.error.message}`;
      setFeedbackByRunId((prev) => ({
        ...prev,
        [runId]: { kind: "error", text },
      }));
      if (res.status === 409) {
        await refreshQueue();
      }
    }

    setBusyByRunId((prev) => ({ ...prev, [runId]: false }));
  }

  return (
    <div className="space-y-6">
      {refreshError ? (
        <p
          role="alert"
          className="rounded-md border border-[#F87171]/35 bg-[#F87171]/10 px-3.5 py-2.5 text-xs text-[#FCA5A5]"
        >
          Unable to load approval queue: {refreshError}
        </p>
      ) : null}

      {/* Pending Decisions */}
      <FadeIn>
        <section
          aria-label="Pending revision approvals"
          className="space-y-3"
          data-testid="pending-approvals-section"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <StatusPulse color={pendingRuns.length > 0 ? "amber" : "muted"} active={pendingRuns.length > 0} />
              <h2 className="text-sm font-medium text-[#F4F4F5]">
                Waiting for analyst sign-off ({pendingRuns.length})
              </h2>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={refreshing}
              onClick={() => void refreshQueue()}
              className="border-[#222228] bg-[#16161B] text-[#A1A1AA] hover:text-[#F4F4F5]"
            >
              {refreshing ? "Refreshing…" : "Refresh queue"}
            </Button>
          </div>

          {pendingRuns.length === 0 ? (
            <div className="rounded-lg border border-[#222228] bg-[#101013] px-4 py-8 text-center">
              <p className="text-sm text-[#F4F4F5]">No runs awaiting approval</p>
              <p className="mt-1 text-xs text-[#71717A]">
                Verified drafts paused at the human sign-off gate will appear here for exact-hash approval or rejection.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {pendingRuns.map((run) => {
                const detail = detailsByRunId[run.run_id];
                const rev = detail?.revision ?? null;
                const revHash = rev?.revision_hash ?? run.current_revision_hash;
                const claimsCount = rev?.report.claims.length ?? 0;
                const checks = rev?.verification.checks ?? [];
                const passedChecks = checks.filter((c) => c.passed).length;
                const failedChecks = checks.filter((c) => !c.passed).length;
                const verificationPassed = rev?.verification.passed ?? false;
                const busy = Boolean(busyByRunId[run.run_id]);
                const feedback = feedbackByRunId[run.run_id];

                return (
                  <article
                    key={run.run_id}
                    data-testid={`approval-queue-item-${run.run_id}`}
                    className="rounded-lg border border-[#FBBF24]/30 bg-[#101013]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222228] px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="inline-flex items-center rounded border border-[#FBBF24]/35 bg-[#FBBF24]/10 px-2 py-0.5 font-mono text-[11px] text-[#FBBF24]">
                          Waiting approval
                        </span>
                        <span className="font-mono text-xs text-[#F4F4F5]">{run.run_id}</span>
                        <span className="font-mono text-xs text-[#A1A1AA]">
                          {run.issuer_ids.join(", ")}
                        </span>
                        <span className="font-mono text-[11px] text-[#71717A]">
                          {run.mode === "fixture" ? "Fixture" : run.model ?? "Live model"}
                        </span>
                      </div>
                      <Link
                        href={`/research/${run.run_id}`}
                        className="inline-flex items-center rounded-md border border-[#222228] bg-[#16161B] px-2.5 py-1 text-xs font-medium text-[#F4F4F5] transition-colors hover:border-[#3A3A44] hover:bg-[#1E1E24]"
                      >
                        Open full run
                      </Link>
                    </div>

                    <div className="space-y-4 p-4">
                      <div className="space-y-1.5">
                        <p className="text-xs font-medium text-[#A1A1AA]">Research question</p>
                        <p className="text-sm leading-relaxed text-[#F4F4F5]">{run.question}</p>
                      </div>

                      {rev ? (
                        <div className="rounded-md border border-[#222228] bg-[#09090B] p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-[#A1A1AA]">
                              Draft executive summary
                            </span>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                              <span className="rounded border border-[#222228] bg-[#16161B] px-2 py-0.5 text-[#F4F4F5]">
                                {claimsCount} claim{claimsCount === 1 ? "" : "s"}
                              </span>
                              <span
                                className={cn(
                                  "rounded border px-2 py-0.5",
                                  verificationPassed
                                    ? "border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]"
                                    : "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]",
                                )}
                              >
                                {verificationPassed ? "Verified" : "Checks failed"} ({passedChecks} pass / {failedChecks} fail)
                              </span>
                            </div>
                          </div>
                          <p className="text-xs leading-relaxed text-[#D4D4D8]">
                            {rev.report.summary}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-[#71717A]">
                          Revision summary not loaded yet. Open the full run or refresh the queue.
                        </p>
                      )}

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs text-[#A1A1AA]">Exact revision hash</span>
                          {revHash ? <CopyButton value={revHash} label="Copy hash" /> : null}
                        </div>
                        <div className="rounded-md border border-[#222228] bg-[#09090B] px-3 py-2">
                          <p className="break-all font-mono text-xs text-[#F4F4F5]">
                            {revHash ?? "unavailable"}
                          </p>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label
                          htmlFor={`reason-${run.run_id}`}
                          className="block text-xs text-[#A1A1AA]"
                        >
                          Reviewer note (required to reject)
                        </label>
                        <textarea
                          id={`reason-${run.run_id}`}
                          rows={2}
                          maxLength={1000}
                          disabled={busy}
                          value={reasons[run.run_id] ?? ""}
                          onChange={(e) =>
                            setReasons((prev) => ({ ...prev, [run.run_id]: e.target.value }))
                          }
                          placeholder="Document rationale for rejection or optional sign-off notes…"
                          className="w-full rounded-md border border-[#222228] bg-[#16161B] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus:border-[#F4F4F5]/50 focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busy || !revHash}
                            onClick={() => void submitDecision(run.run_id, revHash, "approve")}
                          >
                            {busy ? "Submitting…" : "Approve revision"}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busy || !revHash}
                            onClick={() => void submitDecision(run.run_id, revHash, "reject")}
                          >
                            Reject revision
                          </Button>
                        </div>
                        <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                          Updated {fmtTime(run.updated_at)}
                        </span>
                      </div>

                      {feedback ? (
                        <p
                          role={feedback.kind === "error" ? "alert" : "status"}
                          className={cn(
                            "rounded-md border px-3 py-2 text-xs",
                            feedback.kind === "error"
                              ? "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]"
                              : "border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]",
                          )}
                        >
                          {feedback.text}
                        </p>
                      ) : null}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </FadeIn>

      {/* Recent Decided Runs Audit Table */}
      <FadeIn delay={0.08}>
        <section
          aria-label="Recent decided runs audit log"
          className="rounded-lg border border-[#222228] bg-[#101013]"
          data-testid="decided-runs-audit"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222228] px-4 py-3">
            <div>
              <h2 className="text-sm font-medium text-[#F4F4F5]">Recent decided runs</h2>
              <p className="text-xs text-[#71717A]">
                Immutable audit history of published and rejected research revisions.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#71717A]">
              {decidedRuns.length} decided
            </span>
          </div>

          {decidedRuns.length === 0 ? (
            <p className="px-4 py-6 text-xs text-[#71717A]">
              No published or rejected runs recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs text-[#F4F4F5]">
                <thead>
                  <tr className="border-b border-[#222228] bg-[#16161B] text-[#A1A1AA]">
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Run ID</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Decision</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Issuers</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Mode / model</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Revision hash</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Decided / updated</th>
                    <th scope="col" className="whitespace-nowrap px-3.5 py-2.5 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#222228]">
                  {decidedRuns.map((run) => (
                    <tr key={run.run_id} className="transition-colors hover:bg-[#16161B]/60">
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#F4F4F5]">
                        {run.run_id.slice(0, 14)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <span
                          className={cn(
                            "inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px]",
                            run.status === "published"
                              ? "border-[#34D399]/35 bg-[#34D399]/10 text-[#34D399]"
                              : "border-[#F87171]/35 bg-[#F87171]/10 text-[#FCA5A5]",
                          )}
                        >
                          {run.status === "published" ? "Published" : "Rejected"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#F4F4F5]">
                        {run.issuer_ids.join(", ")}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[#A1A1AA]">
                        {run.mode === "fixture" ? "Fixture" : run.model ?? "Live"}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] text-[#71717A]">
                        {run.current_revision_hash ? `${run.current_revision_hash.slice(0, 14)}…` : "n/a"}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5 font-mono text-[11px] tabular-nums text-[#71717A]">
                        {fmtTime(run.updated_at)}
                      </td>
                      <td className="whitespace-nowrap px-3.5 py-2.5">
                        <Link
                          href={`/research/${run.run_id}`}
                          className="text-xs font-medium text-[#F4F4F5] underline decoration-[#71717A] underline-offset-4 transition-colors hover:decoration-[#F4F4F5]"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </FadeIn>
    </div>
  );
}
