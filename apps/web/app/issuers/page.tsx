import Link from "next/link";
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
      <h2 className="text-lg font-semibold">Issuers</h2>
      <Card>
        <CardHeader><CardTitle>Covered issuers</CardTitle></CardHeader>
        <CardContent>
          {!r.ok ? <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-red-900">Cannot load issuers: {r.error.message} ({r.error.code})</p>
            : r.data.length === 0 ? <p className="text-slate-600">No issuers configured.</p>
            : (
              <Table aria-label="Issuers">
                <THead><TR><TH>Issuer</TH><TH>Name</TH><TH>Country</TH><TH>Standard</TH><TH>Currency</TH><TH>Frequency</TH></TR></THead>
                <TBody>
                  {r.data.map((i) => (
                    <TR key={i.issuer_id}>
                      <TD><Link className="font-mono text-teal-800 underline" href={`/issuers/${i.issuer_id}`}>{i.issuer_id}</Link></TD>
                      <TD>{i.name}</TD><TD>{i.country}</TD><TD>{i.accounting_standard}</TD><TD>{i.reporting_currency}</TD><TD>{i.frequency}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            )}
        </CardContent>
      </Card>
    </div>
  );
}
