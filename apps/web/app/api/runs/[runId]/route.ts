import { proxy, badRequest, ID } from "@/lib/proxy";
import { parseRunDetail } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!ID.run.test(runId)) return badRequest("run id is malformed");
  return proxy(`/v1/runs/${runId}`, parseRunDetail);
}
