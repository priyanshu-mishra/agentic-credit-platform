import { proxy, badRequest, ID } from "@/lib/proxy";
import { parseIssuerMetrics } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ issuerId: string }> }) {
  const { issuerId } = await params;
  if (!ID.issuer.test(issuerId)) return badRequest("issuer id is malformed");
  const asOf = new URL(req.url).searchParams.get("as_of") ?? "";
  if (!/^[0-9T:.+\-Z]{10,40}$/.test(asOf)) return badRequest("as_of must be an ISO-8601 timestamp");
  return proxy(`/v1/issuers/${issuerId}/metrics?as_of=${encodeURIComponent(asOf)}`, parseIssuerMetrics);
}
