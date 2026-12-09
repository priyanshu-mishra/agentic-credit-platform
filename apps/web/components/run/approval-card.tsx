"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { StatusPulse } from "@/components/ui/motion-primitives";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { fetchParsed } from "@/lib/client";
import { fmtTime } from "@/lib/format";
import { parseApproval, type ApprovalRecord } from "@/lib/types";

export function ApprovalCard({
  runId,
  status,
  revisionHash,
  approvals,
  onChanged,
}: {
  runId: string;
  status: string;
  revisionHash: string | null;
  approvals: ApprovalRecord[];
  onChanged: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const waiting = status === "waiting_approval";
  const enabled = waiting && revisionHash !== null && !busy;

  async function decide(decision: "approve" | "reject") {
    if (!revisionHash) return;
    if (decision === "reject" && reason.trim() === "") {
      return setMsg({ kind: "error", text: "A reason is required to reject." });
    }
    setBusy(true);
    setMsg(null);
    const r = await fetchParsed(`/api/runs/${runId}/approvals`, parseApproval, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        revision_hash: revisionHash,
        decision,
        reason: decision === "reject" ? reason.trim() : "",
      }),
    });
    if (r.ok) {
      setMsg({
        kind: "ok",
        text: `Decision recorded: ${r.data.decision}. The run resumes on a worker.`,
      });
    } else {
      setMsg({
        kind: "error",
        text:
          r.status === 409
            ? `Refused (409, stale revision): ${r.error.message} Reload the run to review the current revision.`
            : `Refused (${r.status}): ${r.error.message}`,
      });
    }
    await onChanged();
    setBusy(false);
  }

  return (
    <Card
      data-testid="approval-card"
      className={waiting ? "border-[#F59E0B]/40" : undefined}
    >
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CardTitle>Approval</CardTitle>
          <Badge variant={waiting ? "warning" : "muted"}>
            {waiting ? "DECISION NEEDED" : "NOT ACTIONABLE"}
          </Badge>
        </div>
        {waiting ? <StatusPulse color="amber" active /> : null}
      </CardHeader>

      <CardContent className="space-y-3">
        {waiting ? (
          <div className="flex items-start gap-2 rounded-md border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FBBF24]">
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
            >
              <path d="M8 2.2 14 13H2L8 2.2Z" strokeLinejoin="round" />
              <path d="M8 6.2v3M8 11h.01" strokeLinecap="round" />
            </svg>
            <span>Action required — review and sign off exact revision</span>
          </div>
        ) : null}

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#8B929C]">
              Exact revision to approve
            </p>
            {revisionHash ? <CopyButton value={revisionHash} label="Copy hash" /> : null}
          </div>
          <div className="rounded-md border border-[#23272E] bg-[#0A0B0D] px-2.5 py-2">
            <p
              className="break-all font-mono text-xs text-[#E6E8EB]"
              data-testid="approval-hash"
            >
              {revisionHash ?? "none yet"}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            className="block text-xs font-medium text-[#C8CDD5]"
            htmlFor="reject-reason"
          >
            Reason (required to reject)
          </label>
          <Textarea
            id="reject-reason"
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={!enabled}
            maxLength={1000}
            placeholder="Document rationale for rejection or sign-off notes..."
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            disabled={!enabled}
            onClick={() => void decide("approve")}
          >
            Approve revision
          </Button>
          <Button
            variant="danger"
            disabled={!enabled}
            onClick={() => void decide("reject")}
          >
            Reject
          </Button>
        </div>

        {msg ? (
          <p
            role={msg.kind === "error" ? "alert" : "status"}
            data-testid="approval-message"
            className={
              msg.kind === "error"
                ? "rounded-md border border-[#F87171]/40 bg-[#F87171]/10 px-3 py-2 text-xs text-[#FCA5A5]"
                : "rounded-md border border-[#2DD4BF]/40 bg-[#2DD4BF]/10 px-3 py-2 text-xs text-[#2DD4BF]"
            }
          >
            {msg.text}
          </p>
        ) : null}

        {approvals.length > 0 ? (
          <>
            <Separator />
            <div className="space-y-1.5">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#8B929C]">
                Approval history ({approvals.length})
              </h3>
              <ul className="space-y-1.5 text-xs" aria-label="Decisions">
                {approvals.map((a) => (
                  <li
                    key={`${a.revision_hash}-${a.decided_at}`}
                    className="rounded-md border border-[#23272E] bg-[#16191E] px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <Badge variant={a.decision === "approve" ? "accent" : "danger"}>
                          {a.decision.toUpperCase()}
                        </Badge>
                        <span className="font-medium text-[#E6E8EB]">{a.reviewer}</span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#8B929C]">
                        {fmtTime(a.decided_at)}
                      </span>
                    </div>
                    {a.reason ? (
                      <p className="mt-1 text-[#C8CDD5]">{a.reason}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
