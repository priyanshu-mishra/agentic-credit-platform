"use client";
import { useEffect, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { Num } from "@/components/num";
import { fetchParsed } from "@/lib/client";
import { fmtTime, metricLabel } from "@/lib/format";
import { parseCalcRecord, parseEvidence, type CalcRecord, type EvidenceDetail, type Result } from "@/lib/types";

type State =
  | { s: "loading" }
  | { s: "error"; message: string }
  | { s: "ready"; calc: CalcRecord; evidence: Result<EvidenceDetail>[]; more: number };

const MAX_EVIDENCE = 12;

function Body({ id }: { id: string }) {
  const [state, setState] = useState<State>({ s: "loading" });
  useEffect(() => {
    let live = true;
    (async () => {
      const c = await fetchParsed(`/api/calculations/${id}`, parseCalcRecord);
      if (!live) return;
      if (!c.ok) return setState({ s: "error", message: `${c.error.message} (${c.error.code})` });
      const ids = c.data.evidence_ids.slice(0, MAX_EVIDENCE);
      const evidence = await Promise.all(ids.map((e) => fetchParsed(`/api/evidence/${e}`, parseEvidence)));
      if (live) setState({ s: "ready", calc: c.data, evidence, more: c.data.evidence_ids.length - ids.length });
    })();
    return () => { live = false; };
  }, [id]);

  if (state.s === "loading") return <p role="status">Loading calculation and evidence...</p>;
  if (state.s === "error") return <p role="alert" className="rounded border border-red-700 bg-red-50 p-2 text-red-900">Error: {state.message}</p>;
  const { calc } = state;
  return (
    <div className="space-y-4" data-testid="evidence-body">
      <section aria-label="Calculation" className="space-y-1">
        <p className="text-xs uppercase text-slate-600">{calc.issuer_id} / {metricLabel(calc.metric)} / {calc.period_label} (period end {calc.period_end})</p>
        <p><Num output={calc.output} unit={calc.unit} warnings={calc.warnings} /></p>
        <p className="font-mono text-xs">{calc.formula}</p>
        <p className="text-xs text-slate-600">Formula version {calc.formula_version} / <span className="break-all font-mono">{calc.calculation_id}</span></p>
        <h3 className="pt-2 text-xs font-semibold uppercase">Inputs</h3>
        <ul className="space-y-1">
          {calc.inputs.map((i) => (
            <li key={i.name} className="rounded border border-slate-200 p-2 text-xs">
              <span className="font-semibold">{i.name}</span>: <span className="font-mono">{i.value ?? "n/a"} {i.unit}</span>
              <br />Concepts: {i.concepts.join(", ") || "none"}{i.derivation ? ` / derivation: ${i.derivation}` : ""} / {i.fact_ids.length} fact(s)
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Evidence" className="space-y-2">
        <h3 className="text-xs font-semibold uppercase">Evidence ({calc.evidence_ids.length})</h3>
        {calc.evidence_ids.length === 0 ? <p className="text-slate-600">No evidence recorded for this calculation.</p> : null}
        {state.evidence.map((r, i) =>
          r.ok ? (
            <article key={r.data.evidence_id} className="rounded border border-slate-300 p-2 text-xs" data-testid="evidence-item">
              <p className="font-semibold">{r.data.concept}</p>
              <dl className="grid grid-cols-[7rem_1fr] gap-x-2">
                <dt className="text-slate-600">Period</dt><dd>{r.data.period_start ? `${r.data.period_start} to ` : "instant "}{r.data.period_end}</dd>
                <dt className="text-slate-600">Value</dt><dd className="font-mono">{r.data.value} {r.data.unit}</dd>
                <dt className="text-slate-600">Form</dt><dd>{r.data.form}</dd>
                <dt className="text-slate-600">Accession</dt><dd className="break-all font-mono">{r.data.accession}</dd>
                <dt className="text-slate-600">Available at</dt><dd>{fmtTime(r.data.available_at)}</dd>
                <dt className="text-slate-600">Source</dt>
                <dd className="break-all">
                  {r.data.source_url.startsWith("https://") ? (
                    <a href={r.data.source_url} target="_blank" rel="noopener noreferrer" className="text-teal-800 underline">{r.data.source_url}</a>
                  ) : <span>Link withheld (not https): {r.data.source_url}</span>}
                </dd>
                <dt className="text-slate-600">License</dt><dd>{r.data.license_note}</dd>
              </dl>
            </article>
          ) : (
            <p key={i} role="alert" className="rounded border border-amber-600 bg-amber-50 p-2 text-xs">Evidence unavailable: {r.error.message}</p>
          ),
        )}
        {state.more > 0 ? <p className="text-xs text-slate-600">{state.more} more evidence item(s) not shown.</p> : null}
      </section>
    </div>
  );
}

export function EvidenceDrawer({ calculationId, onClose }: { calculationId: string | null; onClose: () => void }) {
  return (
    <Sheet open={calculationId !== null} onClose={onClose} title="Calculation and evidence">
      {calculationId ? <Body key={calculationId} id={calculationId} /> : null}
    </Sheet>
  );
}

export function CitationChip({ calculationId, onOpen }: { calculationId: string; onOpen: (id: string) => void }) {
  return (
    <button type="button" onClick={() => onOpen(calculationId)} data-testid="citation-chip" aria-label={`Open evidence for calculation ${calculationId.slice(0, 13)}`} className="rounded-full border border-teal-700 bg-teal-50 px-2 py-0.5 font-mono text-xs text-teal-900 hover:bg-teal-100">
      {calculationId.slice(0, 13)}
    </button>
  );
}
