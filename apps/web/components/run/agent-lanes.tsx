"use client";
import { Badge } from "@/components/ui/badge";
import { FadeIn } from "@/components/ui/motion-primitives";
import { fmtMs, warningText } from "@/lib/format";
import type { ModelItem, NodeItem, RunView, ToolItem } from "@/lib/run-view";

const statusVariant = (s: string) =>
  (s === "ok" ? "accent" : s === "running" ? "default" : "danger") as
    | "accent"
    | "default"
    | "danger";

const STATUS_TEXT: Record<string, string> = {
  ok: "OK",
  running: "RUNNING",
  error: "ERROR",
  rejected: "REJECTED",
  failed: "FAILED",
};
const st = (s: string) => STATUS_TEXT[s] ?? s.toUpperCase();

const LANE_ACCENTS = [
  "border-t-2 border-t-[#52525B]",
  "border-t-2 border-t-[#71717A]",
  "border-t-2 border-t-[#A1A1AA]",
] as const;

/** Keep the latest status per node name so resumed nodes (e.g. approval) do not render duplicate pills. */
function dedupeNodesByName(nodes: NodeItem[]): NodeItem[] {
  const byName = new Map<string, NodeItem>();
  for (const n of nodes) {
    byName.set(n.node, n);
  }
  return Array.from(byName.values());
}

function ToolCard({ t }: { t: ToolItem }) {
  return (
    <li
      className="rounded-md border border-[#222228] bg-[#16161B] p-2.5 text-xs text-[#F4F4F5]"
      data-testid="tool-card"
      data-call-id={t.id}
    >
      <FadeIn>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono font-semibold text-[#F4F4F5]">{t.tool}</span>
          <Badge variant={statusVariant(t.status)}>{st(t.status)}</Badge>
          <span className="ml-auto font-mono text-[11px] tabular-nums text-[#71717A]">
            {fmtMs(t.duration_ms)}
          </span>
        </div>
        <p className="mt-1 break-all font-mono text-[11px] text-[#71717A]">
          args: {JSON.stringify(t.args)}
        </p>
        {t.summary ? <p className="mt-1 text-[#D4D4D8]">{t.summary}</p> : null}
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
          <p className="mt-1 font-mono text-[11px] tabular-nums text-[#71717A]">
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
      className="rounded-md border border-[#222228] bg-[#09090B] p-2.5 text-xs text-[#F4F4F5]"
      data-testid="model-card"
      data-call-id={m.id}
    >
      <FadeIn>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-[#F4F4F5]">Model call</span>
          <Badge variant="default" className="normal-case tracking-normal">
            {m.role ?? "?"}
          </Badge>
          <span className="ml-auto font-mono text-[11px] tabular-nums text-[#71717A]">
            {fmtMs(m.duration_ms)}
          </span>
        </div>
        <p className="mt-1 font-mono text-[11px] tabular-nums text-[#71717A]">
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
      className={`min-w-0 rounded-lg border border-[#222228] bg-[#101013] ${accentClass ?? ""}`}
      data-testid={testId}
    >
      <h3 className="flex flex-wrap items-center gap-1.5 border-b border-[#222228] px-3 py-2 text-[13px] font-medium text-[#F4F4F5]">
        <span>{title}</span>
        {nodes.map((n) => (
          <Badge
            key={n.key}
            variant={statusVariant(n.status)}
            className="normal-case tracking-normal"
          >
            {n.node}: {st(n.status)}
          </Badge>
        ))}
      </h3>
      <ul className="space-y-2 p-2.5">
        {items.length === 0 ? (
          <li className="text-xs text-[#71717A]">No activity yet.</li>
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

  const coordinatorNodes = dedupeNodesByName(view.nodes.filter((n) => n.branch === null));

  return (
    <div className="space-y-3" data-testid="agent-lanes">
      <div className={`grid gap-3 ${gridCols}`} data-testid="analyst-lanes">
        {branches.map((b, idx) => (
          <Lane
            key={b}
            testId={`lane-${b}`}
            title={`Analyst: ${b}`}
            accentClass={LANE_ACCENTS[idx % LANE_ACCENTS.length]}
            nodes={dedupeNodesByName(view.nodes.filter((n) => n.branch === b))}
            items={view.items.filter((i) => i.branch === b).sort(bySeq)}
          />
        ))}
      </div>
      <Lane
        testId="lane-coordinator"
        title="Coordinator (plan, synthesis, verify, repair)"
        nodes={coordinatorNodes}
        items={view.items.filter((i) => i.branch === null).sort(bySeq)}
      />
    </div>
  );
}
