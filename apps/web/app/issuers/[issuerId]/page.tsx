import Link from "next/link";
import { MetricsView } from "@/components/issuers/metrics-view";
import { upstream } from "@/lib/api";
import { DEFAULT_AS_OF } from "@/lib/format";
import { ID } from "@/lib/proxy";
import { parseIssuerMetrics } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function IssuerPage({
  params,
  searchParams,
}: {
  params: Promise<{ issuerId: string }>;
  searchParams: Promise<{ as_of?: string }>;
}) {
  const { issuerId } = await params;
  const { as_of } = await searchParams;
  const asOf = as_of && /^[0-9T:.+\-Z]{10,40}$/.test(as_of) ? as_of : DEFAULT_AS_OF;
  const r = ID.issuer.test(issuerId)
    ? await upstream(`/v1/issuers/${issuerId}/metrics?as_of=${encodeURIComponent(asOf)}`, parseIssuerMetrics, {
        timeoutMs: 15000,
      })
    : null;
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="font-mono text-xs text-[#8B929C]">
          <Link
            className="text-[#2DD4BF] underline-offset-4 transition-colors hover:text-[#5EEAD4] hover:underline"
            href="/issuers"
          >
            Issuers
          </Link>{" "}
          <span aria-hidden="true">/</span> <span className="text-[#E6E8EB]">{issuerId}</span>
        </p>
        <h2 className="text-xl font-semibold tracking-tight text-[#E6E8EB]">{issuerId} credit metrics</h2>
      </div>
      {!r || !r.ok ? (
        <p
          role="alert"
          className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 p-3 text-xs text-[#FCA5A5]"
          data-testid="issuer-error"
        >
          {r
            ? `Cannot load metrics: ${r.error.message} (${r.error.code}, HTTP ${r.status})`
            : "Malformed issuer id."}
        </p>
      ) : (
        <MetricsView metrics={r.data} />
      )}
    </div>
  );
}
