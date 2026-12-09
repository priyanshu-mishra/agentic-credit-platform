import { proxy, badRequest, ID } from "@/lib/proxy";
import { parseCalcRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ID.calc.test(id)) return badRequest("calculation id is malformed");
  return proxy(`/v1/calculations/${id}`, parseCalcRecord);
}
