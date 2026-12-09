import { proxy, badRequest, ID } from "@/lib/proxy";
import { parseRunRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!ID.run.test(runId)) return badRequest("run id is malformed");
  return proxy(`/v1/runs/${runId}/cancel`, parseRunRecord, { method: "POST" });
}
