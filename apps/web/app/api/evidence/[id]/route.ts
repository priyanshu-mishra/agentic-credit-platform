import { proxy, badRequest, ID } from "@/lib/proxy";
import { parseEvidence } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID.evidence.test(id)) return badRequest("evidence id is malformed");
  return proxy(`/v1/evidence/${id}`, parseEvidence);
}
