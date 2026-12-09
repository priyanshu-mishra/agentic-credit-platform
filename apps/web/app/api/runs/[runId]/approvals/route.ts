import { proxy, badRequest, smallBody, ID } from "@/lib/proxy";
import { parseApproval } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!ID.run.test(runId)) return badRequest("run id is malformed");
  const key = req.headers.get("idempotency-key") ?? "";
  if (key.length < 8 || key.length > 128) return badRequest("Idempotency-Key header (8-128 chars) is required");
  const body = await smallBody(req);
  if (body === null) return badRequest("Request body missing or too large");
  return proxy(`/v1/runs/${runId}/approvals`, parseApproval, { method: "POST", body, headers: { "content-type": "application/json", "idempotency-key": key } });
}
