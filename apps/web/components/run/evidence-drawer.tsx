"use client";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/ui/copy-button";
import { FadeIn } from "@/components/ui/motion-primitives";
import { Separator } from "@/components/ui/separator";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Num } from "@/components/num";
import { fetchParsed } from "@/lib/client";
import { fmtTime, metricLabel } from "@/lib/format";
import {
  parseCalcRecord,
  parseEvidence,
  type CalcRecord,
  type EvidenceDetail,
  type Result,
} from "@/lib/types";

type State =
  | { s: "loading" }
  | { s: "error"; message: string }
  | { s: "ready"; calc: CalcRecord; evidence: Result<EvidenceDetail>[]; more: number };

const MAX_EVIDENCE = 12;

function LoadingSkeleton() {
  return (
    <div role="status" aria-label="Loading calculation and evidence" className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-48" />
        <Skeleton className="h-7 w-32" />
        <Skeleton className="h-10 w-full" />
      </div>
      <Separator />
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
      <Separator />
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-28" />
        <Skeleton className="h-32 w-full" />
      </div>
    </div>
  );
}

function Body({ id }: { id: string }) {
  const [state, setState] = useState<State>({ s: "loading" });

  useEffect(() => {
    let live = true;
    (async () => {
      const c = await fetchParsed(`/api/calculations/${id}`, parseCalcRecord);
      if (!live) return;
      if (!c.ok) return setState({ s: "error", message: `${c.error.message} (${c.error.code})` });
      const ids = c.data.evidence_ids.slice(0, MAX_EVIDENCE);
      const evidence = await Promise.all(
        ids.map((e) => fetchParsed(`/api/evidence/${e}`, parseEvidence)),
      );
      if (live)
        setState({
          s: "ready",
          calc: c.data,
          evidence,
          more: c.data.evidence_ids.length - ids.length,
        });
    })();
    return () => {
      live = false;
    };
  }, [id]);

  if (state.s === "loading") return <LoadingSkeleton />;

  if (state.s === "error") {
    return (
      <div
        role="alert"
        className="rounded-md border border-[#F87171]/35 bg-[#F87171]/10 p-3 text-xs text-[#F87171]"
      >
        <p className="font-semibold">Unable to load calculation provenance</p>
        <p className="mt-1 font-mono text-[11px] opacity-90">Error: {state.message}</p>
      </div>
    );
  }

  const { calc } = state;

  return (
    <FadeIn>
      <div className="space-y-5" data-testid="evidence-body">
        <section aria-label="Calculation" className="space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="default">{calc.issuer_id}</Badge>
            <span className="text-xs font-medium text-[#F4F4F5]">{metricLabel(calc.metric)}</span>
            <span className="rounded border border-[#222228] bg-[#16161B] px-2 py-0.5 font-mono text-[11px] text-[#A1A1AA]">
              {calc.period_label}
            </span>
            <span className="font-mono text-[11px] text-[#71717A]">end {calc.period_end}</span>
          </div>

          <div className="text-xl leading-tight text-[#F4F4F5]">
            <Num output={calc.output} unit={calc.unit} warnings={calc.warnings} />
          </div>

          <div className="rounded-md border border-[#222228] bg-[#09090B] px-3 py-2.5">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#71717A]">
                Formula ({calc.formula_version})
              </span>
            </div>
            <p className="break-words font-mono text-xs text-[#F4F4F5]">{calc.formula}</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#222228] bg-[#16161B] px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#71717A]">Calculation ID</p>
              <p className="break-all font-mono text-[11px] text-[#D4D4D8]">
                {calc.calculation_id}
              </p>
            </div>
            <CopyButton value={calc.calculation_id} label="Copy ID" />
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="text-[13px] font-medium text-[#A1A1AA]">
              Inputs ({calc.inputs.length})
            </h3>
            <ul className="space-y-2">
              {calc.inputs.map((i) => (
                <li
                  key={i.name}
                  className="rounded-md border border-[#222228] bg-[#16161B] p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-mono font-semibold text-[#F4F4F5]">{i.name}</span>
                    <span className="font-mono tabular-nums text-[#F4F4F5]">
                      {i.value ?? "n/a"} {i.unit}
                    </span>
                  </div>
                  <p className="mt-1 break-words text-[11px] text-[#71717A]">
                    <span className="text-[#A1A1AA]">Concepts:</span>{" "}
                    <span className="font-mono">{i.concepts.join(", ") || "none"}</span>
                    {i.derivation ? ` · derivation: ${i.derivation}` : ""} · {i.fact_ids.length}{" "}
                    fact(s)
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Separator />

        <section aria-label="Evidence" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[13px] font-medium text-[#A1A1AA]">
              Evidence ({calc.evidence_ids.length})
            </h3>
          </div>

          {calc.evidence_ids.length === 0 ? (
            <p className="text-xs text-[#71717A]">No evidence recorded for this calculation.</p>
          ) : null}

          {state.evidence.map((r, i) =>
            r.ok ? (
              <article
                key={r.data.evidence_id}
                className="rounded-md border border-[#222228] bg-[#16161B] p-3 text-xs"
                data-testid="evidence-item"
              >
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2 border-b border-[#222228] pb-2">
                  <p className="break-all font-mono text-xs font-semibold text-[#F4F4F5]">
                    {r.data.concept}
                  </p>
                  <Badge variant="default">{r.data.form}</Badge>
                </div>

                <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1.5 text-xs">
                  <dt className="text-[#71717A]">Period</dt>
                  <dd className="font-mono tabular-nums text-[#F4F4F5]">
                    {r.data.period_start ? `${r.data.period_start} to ` : "instant "}
                    {r.data.period_end}
                  </dd>

                  <dt className="text-[#71717A]">Value</dt>
                  <dd className="font-mono font-semibold tabular-nums text-[#F4F4F5]">
                    {r.data.value} {r.data.unit}
                  </dd>

                  <dt className="text-[#71717A]">Accession</dt>
                  <dd className="flex flex-wrap items-center gap-1.5">
                    <span className="break-all font-mono text-[#F4F4F5]">{r.data.accession}</span>
                    <CopyButton value={r.data.accession} label="Copy" />
                  </dd>

                  <dt className="text-[#71717A]">Available at</dt>
                  <dd className="font-mono tabular-nums text-[#D4D4D8]">
                    {fmtTime(r.data.available_at)}
                  </dd>

                  <dt className="text-[#71717A]">Evidence ID</dt>
                  <dd className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[#D4D4D8]" title={r.data.evidence_id}>
                      {r.data.evidence_id.slice(0, 18)}…
                    </span>
                    <CopyButton value={r.data.evidence_id} label="Copy" />
                  </dd>

                  <dt className="text-[#71717A]">Source</dt>
                  <dd className="break-all">
                    {r.data.source_url.startsWith("https://") ? (
                      <a
                        href={r.data.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-baseline gap-1 text-[#F4F4F5] underline decoration-[#52525B] underline-offset-2 transition-colors hover:text-white hover:decoration-[#A1A1AA]"
                      >
                        <span>{r.data.source_url}</span>
                      </a>
                    ) : (
                      <span className="text-[#FBBF24]">
                        Link withheld (not https): {r.data.source_url}
                      </span>
                    )}
                  </dd>

                  <dt className="text-[#71717A]">License</dt>
                  <dd className="text-[#A1A1AA]">{r.data.license_note}</dd>
                </dl>
              </article>
            ) : (
              <p
                key={i}
                role="alert"
                className="rounded-md border border-[#FBBF24]/35 bg-[#FBBF24]/10 p-2.5 text-xs text-[#FBBF24]"
              >
                Evidence unavailable: {r.error.message}
              </p>
            ),
          )}

          {state.more > 0 ? (
            <p className="font-mono text-[11px] text-[#71717A]">
              {state.more} more evidence item(s) not shown.
            </p>
          ) : null}
        </section>
      </div>
    </FadeIn>
  );
}

export function EvidenceDrawer({
  calculationId,
  onClose,
}: {
  calculationId: string | null;
  onClose: () => void;
}) {
  return (
    <Sheet open={calculationId !== null} onClose={onClose} title="Calculation and evidence">
      {calculationId ? <Body key={calculationId} id={calculationId} /> : null}
    </Sheet>
  );
}

export function CitationChip({
  calculationId,
  onOpen,
}: {
  calculationId: string;
  onOpen: (id: string) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(calculationId)}
      data-testid="citation-chip"
      aria-label={`Open evidence for calculation ${calculationId.slice(0, 13)}`}
      className="inline-flex items-center gap-1 rounded-md border border-[#222228] bg-[#101013] px-2 py-0.5 font-mono text-xs text-[#D4D4D8] transition-colors duration-150 hover:border-[#3F3F46] hover:bg-[#1C1C22] hover:text-[#F4F4F5] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#F4F4F5]/60"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        className="h-3 w-3 opacity-70"
      >
        <path d="M4.5 3.5h7v9h-7z" />
        <path d="M6.5 6.5h3M6.5 9.5h2" strokeLinecap="round" />
      </svg>
      <span>{calculationId.slice(0, 13)}</span>
    </button>
  );
}
