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
      className={
        waiting
          ? "border-[#FBBF24]/50 bg-[#141418] text-[#F4F4F5]"
          : "border-[#222228] bg-[#101013] text-[#F4F4F5]"
      }
    >
      <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-[#222228]">
        <div className="flex items-center gap-2">
          <CardTitle className="text-sm font-semibold text-[#F4F4F5]">Approval</CardTitle>
          <Badge variant={waiting ? "warning" : "muted"}>
            {waiting ? "DECISION NEEDED" : "NOT ACTIONABLE"}
          </Badge>
        </div>
        {waiting ? <StatusPulse color="amber" active /> : null}
      </CardHeader>

      <CardContent className="space-y-3">
        {waiting ? (
          <div className="flex items-start gap-2 rounded-md border border-[#FBBF24]/30 bg-[#FBBF24]/[0.06] px-3 py-2 text-xs text-[#FBBF24]">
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
            <p className="text-xs font-medium text-[#A1A1AA]">Exact revision to approve</p>
            {revisionHash ? <CopyButton value={revisionHash} label="Copy hash" /> : null}
          </div>
          <div className="rounded-md border border-[#222228] bg-[#09090B] px-2.5 py-2">
            <p
              className="break-all font-mono text-xs text-[#F4F4F5]"
              data-testid="approval-hash"
            >
              {revisionHash ?? "none yet"}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            className="block text-xs font-medium text-[#A1A1AA]"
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
            className="border-[#222228] bg-[#16161B] text-xs text-[#F4F4F5] placeholder:text-[#71717A] focus-visible:border-[#52525B] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F4F4F5]/50"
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
                ? "rounded-md border border-[#F87171]/35 bg-[#F87171]/10 px-3 py-2 text-xs text-[#F87171]"
                : "rounded-md border border-[#34D399]/35 bg-[#34D399]/10 px-3 py-2 text-xs text-[#34D399]"
            }
          >
            {msg.text}
          </p>
        ) : null}

        {approvals.length > 0 ? (
          <>
            <Separator />
            <div className="space-y-1.5">
              <h3 className="text-[13px] font-medium text-[#A1A1AA]">
                Approval history ({approvals.length})
              </h3>
              <ul className="space-y-1.5 text-xs" aria-label="Decisions">
                {approvals.map((a) => (
                  <li
                    key={`${a.revision_hash}-${a.decided_at}`}
                    className="rounded-md border border-[#222228] bg-[#16161B] px-2.5 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <Badge variant={a.decision === "approve" ? "accent" : "danger"}>
                          {a.decision.toUpperCase()}
                        </Badge>
                        <span className="font-medium text-[#F4F4F5]">{a.reviewer}</span>
                      </div>
                      <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                        {fmtTime(a.decided_at)}
                      </span>
                    </div>
                    {a.reason ? <p className="mt-1 text-[#D4D4D8]">{a.reason}</p> : null}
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
