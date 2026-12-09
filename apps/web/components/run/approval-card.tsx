"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { fetchParsed } from "@/lib/client";
import { fmtTime } from "@/lib/format";
import { parseApproval, type ApprovalRecord } from "@/lib/types";

export function ApprovalCard({ runId, status, revisionHash, approvals, onChanged }: { runId: string; status: string; revisionHash: string | null; approvals: ApprovalRecord[]; onChanged: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const enabled = status === "waiting_approval" && revisionHash !== null && !busy;

  async function decide(decision: "approve" | "reject") {
    if (!revisionHash) return;
    if (decision === "reject" && reason.trim() === "") return setMsg({ kind: "error", text: "A reason is required to reject." });
    setBusy(true);
    setMsg(null);
    const r = await fetchParsed(`/api/runs/${runId}/approvals`, parseApproval, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
      body: JSON.stringify({ revision_hash: revisionHash, decision, reason: decision === "reject" ? reason.trim() : "" }),
    });
    if (r.ok) setMsg({ kind: "ok", text: `Decision recorded: ${r.data.decision}. The run resumes on a worker.` });
    else setMsg({ kind: "error", text: r.status === 409 ? `Refused (409, stale revision): ${r.error.message} Reload the run to review the current revision.` : `Refused (${r.status}): ${r.error.message}` });
    await onChanged();
    setBusy(false);
  }

  return (
    <Card data-testid="approval-card">
      <CardHeader className="flex flex-wrap items-center gap-2">
        <CardTitle>Approval</CardTitle>
        <Badge variant={status === "waiting_approval" ? "warning" : "default"}>{status === "waiting_approval" ? "DECISION NEEDED" : "NOT ACTIONABLE"}</Badge>
      </CardHeader>
      <CardContent className="space-y-2">
        <p className="text-xs text-slate-600">Exact revision to approve:</p>
        <p className="break-all font-mono text-xs" data-testid="approval-hash">{revisionHash ?? "none yet"}</p>
        <label className="block text-xs font-medium" htmlFor="reject-reason">Reason (required to reject)</label>
        <Textarea id="reject-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} disabled={!enabled} maxLength={1000} />
        <div className="flex gap-2">
          <Button variant="primary" disabled={!enabled} onClick={() => void decide("approve")}>Approve revision</Button>
          <Button variant="danger" disabled={!enabled} onClick={() => void decide("reject")}>Reject</Button>
        </div>
        {msg ? <p role={msg.kind === "error" ? "alert" : "status"} data-testid="approval-message" className={msg.kind === "error" ? "rounded border border-red-700 bg-red-50 p-2 text-xs text-red-900" : "rounded border border-teal-700 bg-teal-50 p-2 text-xs text-teal-900"}>{msg.text}</p> : null}
        {approvals.length > 0 ? (
          <ul className="text-xs" aria-label="Decisions">
            {approvals.map((a) => <li key={`${a.revision_hash}-${a.decided_at}`}>{a.decision.toUpperCase()} by {a.reviewer} at {fmtTime(a.decided_at)}{a.reason ? `: ${a.reason}` : ""}</li>)}
          </ul>
        ) : null}
      </CardContent>
    </Card>
  );
}
