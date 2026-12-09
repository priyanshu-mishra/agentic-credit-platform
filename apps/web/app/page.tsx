import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  return (
    <div className="max-w-2xl space-y-3">
      <Card>
        <CardHeader>
          <CardTitle>Analyst workbench</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <p>
            Start a peer credit comparison, watch the agent plan, tool calls, verification and trace live, then approve
            the exact report revision. Every number shown is read from a stored kernel calculation; all data is
            synthetic unless the badge above says otherwise.
          </p>
          <ul className="list-disc pl-5">
            <li><Link className="text-teal-800 underline" href="/research">Research</Link>: compose a run and review recent runs</li>
            <li><Link className="text-teal-800 underline" href="/issuers">Issuers</Link>: eight-period credit metrics with calculation drill-down</li>
          </ul>
          <p className="text-slate-600">The status above is read from the API health endpoint at request time.</p>
        </CardContent>
      </Card>
    </div>
  );
}
