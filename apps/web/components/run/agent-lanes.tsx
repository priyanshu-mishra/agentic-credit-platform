"use client";
import { Badge } from "@/components/ui/badge";
import { FadeIn } from "@/components/ui/motion-primitives";
import { fmtMs, warningText } from "@/lib/format";
import type { ModelItem, NodeItem, RunView, ToolItem } from "@/lib/run-view";

const statusVariant = (s: string) =>
  (s === "ok" ? "accent" : s === "running" ? "default" : "danger") as "accent" | "default" | "danger";

const STATUS_TEXT: Record<string, string> = {
  ok: "OK",
  running: "RUNNING",
  error: "ERROR",
  rejected: "REJECTED",
  failed: "FAILED",
};
const st = (s: string) => STATUS_TEXT[s] ?? s.toUpperCase();

const LANE_ACCENTS = [
  "border-t-2 border-t-indigo-400/60",
  "border-t-2 border-t-teal-400/60",
  "border-t-2 border-t-amber-400/60",
] as const;

function ToolCard({ t }: { t: ToolItem }) {
  return (
    <li
      className="rounded border border-[#23272E] bg-[#16191E] p-2.5 text-xs text-[#E6E8EB]"
      data-testid="tool-card"
      data-call-id={t.id}
    >
      <FadeIn>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono font-semibold text-[#2DD4BF]">{t.tool}</span>
          <Badge variant={statusVariant(t.status)}>{st(t.status)}</Badge>
          <span className="ml-auto font-mono text-[11px] tabular-nums text-[#8B929C]">
            {fmtMs(t.duration_ms)}
          </span>
        </div>
        <p className="mt-1 break-all font-mono text-[11px] text-[#8B929C]">
          args: {JSON.stringify(t.args)}
        </p>
        {t.summary ? <p className="mt-1 text-[#C8CDD5]">{t.summary}</p> : null}
        {t.error ? <p className="mt-1 text-[#F87171]">Error: {t.error}</p> : null}
        {t.warnings.length > 0 ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {t.warnings.map((w) => (
              <Badge key={w} variant="warning" className="normal-case tracking-normal">
                Warning: {warningText(w)}
              </Badge>
            ))}
          </div>
        ) : null}
        {t.calculation_ids.length > 0 ? (
          <p className="mt-1 font-mono text-[11px] tabular-nums text-[#8B929C]">
            {t.calculation_ids.length} calculation(s), {t.evidence_ids.length} evidence id(s)
          </p>
        ) : null}
      </FadeIn>
    </li>
  );
}

function ModelCard({ m }: { m: ModelItem }) {
  const tok =
    m.input_tokens === null && m.output_tokens === null
      ? "tokens unknown"
      : `${m.input_tokens ?? "?"} in / ${m.output_tokens ?? "?"} out`;
  return (
    <li
      className="rounded border border-[#23272E] bg-[#0A0B0D]/80 p-2.5 text-xs text-[#E6E8EB]"
      data-testid="model-card"
      data-call-id={m.id}
    >
      <FadeIn>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-semibold text-[#E6E8EB]">Model call</span>
          <Badge>{m.role ?? "?"}</Badge>
          <span className="ml-auto font-mono text-[11px] tabular-nums text-[#8B929C]">
            {fmtMs(m.duration_ms)}
          </span>
        </div>
        <p className="mt-1 font-mono text-[11px] tabular-nums text-[#8B929C]">
          {m.provider ?? "?"}
          {m.model ? ` / ${m.model}` : ""} / {tok} / cost{" "}
          {m.cost_usd === null ? "unknown" : `$${m.cost_usd}`}
        </p>
      </FadeIn>
    </li>
  );
}

function Lane({
  title,
  items,
  nodes,
  testId,
  accentClass,
}: {
  title: string;
  items: (ToolItem | ModelItem)[];
  nodes: NodeItem[];
  testId: string;
  accentClass?: string;
}) {
  return (
    <section
      aria-label={`${title} lane`}
      className={`min-w-0 rounded-md border border-[#23272E] bg-[#111317] ${accentClass ?? ""}`}
      data-testid={testId}
    >
      <h3 className="flex flex-wrap items-center gap-1.5 border-b border-[#23272E] px-3 py-2 text-xs font-semibold tracking-wide text-[#E6E8EB]">
        <span>{title}</span>
        {nodes.map((n) => (
          <Badge key={n.key} variant={statusVariant(n.status)} className="normal-case tracking-normal">
            {n.node}: {st(n.status)}
          </Badge>
        ))}
      </h3>
      <ul className="space-y-2 p-2.5">
        {items.length === 0 ? (
          <li className="text-xs text-[#8B929C]">No activity yet.</li>
        ) : null}
        {items.map((i) =>
          i.kind === "tool" ? (
            <ToolCard key={`t-${i.id}`} t={i} />
          ) : (
            <ModelCard key={`m-${i.id}`} m={i} />
          ),
        )}
      </ul>
    </section>
  );
}

/** One column per analyst branch (side by side), plus a coordinator lane for planner/synthesis/verify work. */
export function AgentLanes({ view, issuerIds }: { view: RunView; issuerIds: string[] }) {
  const branches = [...new Set([...issuerIds, ...view.branches])];
  const bySeq = (a: { seq: number }, b: { seq: number }) => a.seq - b.seq;
  const gridCols =
    branches.length <= 1
      ? "grid-cols-1"
      : branches.length === 2
        ? "grid-cols-1 md:grid-cols-2"
        : "grid-cols-1 md:grid-cols-3";

  return (
    <div className="space-y-3" data-testid="agent-lanes">
      <div className={`grid gap-3 ${gridCols}`} data-testid="analyst-lanes">
        {branches.map((b, idx) => (
          <Lane
            key={b}
            testId={`lane-${b}`}
            title={`Analyst: ${b}`}
            accentClass={LANE_ACCENTS[idx % LANE_ACCENTS.length]}
            nodes={view.nodes.filter((n) => n.branch === b)}
            items={view.items.filter((i) => i.branch === b).sort(bySeq)}
          />
        ))}
      </div>
      <Lane
        testId="lane-coordinator"
        title="Coordinator (plan, synthesis, verify, repair)"
        nodes={view.nodes.filter((n) => n.branch === null)}
        items={view.items.filter((i) => i.branch === null).sort(bySeq)}
      />
    </div>
  );
}
