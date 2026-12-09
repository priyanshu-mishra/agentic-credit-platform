import Link from "next/link";
import { IssuerDiscovery } from "@/components/issuers/issuer-discovery";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { upstream } from "@/lib/api";
import { parseIssuers } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Issuers | Aegis" };

export default async function IssuersPage() {
  const r = await upstream("/v1/issuers", parseIssuers);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[#8B929C]">
            Coverage Universe
          </p>
          <h2 className="mt-0.5 text-xl font-semibold tracking-tight text-[#E6E8EB]">Issuers</h2>
        </div>
        {r.ok ? (
          <Badge variant="muted" className="tabular-nums">
            {r.data.length} covered
          </Badge>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Covered issuers</CardTitle>
        </CardHeader>
        <CardContent>
          {!r.ok ? (
            <p
              role="alert"
              className="rounded-md border border-[#F87171]/40 bg-[#F87171]/10 p-3 text-xs text-[#FCA5A5]"
            >
              Cannot load issuers: {r.error.message} ({r.error.code})
            </p>
          ) : r.data.length === 0 ? (
            <p className="text-sm text-[#8B929C]">No issuers configured.</p>
          ) : (
            <Table aria-label="Issuers">
              <THead>
                <TR>
                  <TH>Issuer</TH>
                  <TH>Name</TH>
                  <TH>Country</TH>
                  <TH>Standard</TH>
                  <TH>Currency</TH>
                  <TH>Frequency</TH>
                </TR>
              </THead>
              <TBody>
                {r.data.map((i) => (
                  <TR key={i.issuer_id} className="transition-colors hover:bg-[#16191E]">
                    <TD>
                      <Link
                        className="font-mono font-semibold text-[#2DD4BF] underline-offset-4 transition-colors hover:text-[#5EEAD4] hover:underline"
                        href={`/issuers/${i.issuer_id}`}
                      >
                        {i.issuer_id}
                      </Link>
                    </TD>
                    <TD className="text-[#E6E8EB]">{i.name}</TD>
                    <TD className="font-mono text-[#8B929C]">{i.country}</TD>
                    <TD>
                      <Badge variant="muted">{i.accounting_standard}</Badge>
                    </TD>
                    <TD className="font-mono text-[#E6E8EB]">{i.reporting_currency}</TD>
                    <TD className="font-mono text-[#8B929C]">{i.frequency}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <IssuerDiscovery trackedTickers={r.ok ? r.data.map((i) => i.issuer_id) : []} />
    </div>
  );
}
