import Link from "next/link";
import { MetricsView } from "@/components/issuers/metrics-view";
import { upstream } from "@/lib/api";
import { DEFAULT_AS_OF } from "@/lib/format";
import { ID } from "@/lib/proxy";
import { parseIssuerMetrics } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function IssuerPage({ params, searchParams }: { params: Promise<{ issuerId: string }>; searchParams: Promise<{ as_of?: string }> }) {
  const { issuerId } = await params;
  const { as_of } = await searchParams;
  const asOf = as_of && /^[0-9T:.+\-Z]{10,40}$/.test(as_of) ? as_of : DEFAULT_AS_OF;
  const r = ID.issuer.test(issuerId) ? await upstream(`/v1/issuers/${issuerId}/metrics?as_of=${encodeURIComponent(asOf)}`, parseIssuerMetrics, { timeoutMs: 15000 }) : null;
  return (
    <div className="space-y-3">
      <p className="text-xs"><Link className="text-teal-800 underline" href="/issuers">Issuers</Link> / {issuerId}</p>
      <h2 className="text-lg font-semibold">{issuerId} credit metrics</h2>
      {!r || !r.ok ? (
        <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-red-900" data-testid="issuer-error">
          {r ? `Cannot load metrics: ${r.error.message} (${r.error.code}, HTTP ${r.status})` : "Malformed issuer id."}
        </p>
      ) : <MetricsView metrics={r.data} />}
    </div>
  );
}
