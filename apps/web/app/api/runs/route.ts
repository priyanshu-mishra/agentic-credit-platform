import { proxy, badRequest, smallBody } from "@/lib/proxy";
import { parseRunList, parseRunRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export const GET = () => proxy("/v1/runs?limit=50", parseRunList);

export async function POST(req: Request) {
  const key = req.headers.get("idempotency-key") ?? "";
  if (key.length < 8 || key.length > 128) return badRequest("Idempotency-Key header (8-128 chars) is required");
  const body = await smallBody(req);
  if (body === null) return badRequest("Request body missing or too large");
  return proxy("/v1/runs", parseRunRecord, { method: "POST", body, headers: { "content-type": "application/json", "idempotency-key": key } });
}
