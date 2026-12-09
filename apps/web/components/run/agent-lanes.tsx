import { Badge } from "@/components/ui/badge";
import { fmtMs, warningText } from "@/lib/format";
import type { ModelItem, NodeItem, RunView, ToolItem } from "@/lib/run-view";

const statusVariant = (s: string) => (s === "ok" ? "accent" : s === "running" ? "default" : "danger") as "accent" | "default" | "danger";
const STATUS_TEXT: Record<string, string> = { ok: "OK", running: "RUNNING", error: "ERROR", rejected: "REJECTED", failed: "FAILED" };
const st = (s: string) => STATUS_TEXT[s] ?? s.toUpperCase();

function ToolCard({ t }: { t: ToolItem }) {
  return (
    <li className="rounded border border-slate-300 bg-white p-2 text-xs" data-testid="tool-card" data-call-id={t.id}>
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-mono font-semibold">{t.tool}</span>
        <Badge variant={statusVariant(t.status)}>{st(t.status)}</Badge>
        <span className="ml-auto text-slate-600">{fmtMs(t.duration_ms)}</span>
      </div>
      <p className="break-all font-mono text-slate-600">args: {JSON.stringify(t.args)}</p>
      {t.summary ? <p>{t.summary}</p> : null}
      {t.error ? <p className="text-red-800">Error: {t.error}</p> : null}
      {t.warnings.map((w) => <Badge key={w} variant="warning" className="mr-1 normal-case tracking-normal">Warning: {warningText(w)}</Badge>)}
      {t.calculation_ids.length > 0 ? <p className="text-slate-600">{t.calculation_ids.length} calculation(s), {t.evidence_ids.length} evidence id(s)</p> : null}
    </li>
  );
}

function ModelCard({ m }: { m: ModelItem }) {
  const tok = m.input_tokens === null && m.output_tokens === null ? "tokens unknown" : `${m.input_tokens ?? "?"} in / ${m.output_tokens ?? "?"} out`;
  return (
    <li className="rounded border border-slate-300 bg-slate-50 p-2 text-xs" data-testid="model-card" data-call-id={m.id}>
      <div className="flex flex-wrap items-center gap-1">
        <span className="font-semibold">Model call</span>
        <Badge>{m.role ?? "?"}</Badge>
        <span className="ml-auto text-slate-600">{fmtMs(m.duration_ms)}</span>
      </div>
      <p className="text-slate-600">{m.provider ?? "?"}{m.model ? ` / ${m.model}` : ""} / {tok} / cost {m.cost_usd === null ? "unknown" : `$${m.cost_usd}`}</p>
    </li>
  );
}

function Lane({ title, items, nodes, testId }: { title: string; items: (ToolItem | ModelItem)[]; nodes: NodeItem[]; testId: string }) {
  return (
    <section aria-label={`${title} lane`} className="min-w-0 rounded-md border border-slate-300 bg-white" data-testid={testId}>
      <h3 className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-3 py-2 text-sm font-semibold">
        {title}
        {nodes.map((n) => <Badge key={n.key} variant={statusVariant(n.status)} className="normal-case tracking-normal">{n.node}: {st(n.status)}</Badge>)}
      </h3>
      <ul className="space-y-2 p-2">
        {items.length === 0 ? <li className="text-xs text-slate-600">No activity yet.</li> : null}
        {items.map((i) => i.kind === "tool" ? <ToolCard key={`t-${i.id}`} t={i} /> : <ModelCard key={`m-${i.id}`} m={i} />)}
      </ul>
    </section>
  );
}

/** One column per analyst branch (side by side), plus a coordinator lane for planner/synthesis/verify work. */
export function AgentLanes({ view, issuerIds }: { view: RunView; issuerIds: string[] }) {
  const branches = [...new Set([...issuerIds, ...view.branches])];
  const bySeq = (a: { seq: number }, b: { seq: number }) => a.seq - b.seq;
  return (
    <div className="space-y-3" data-testid="agent-lanes">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(17rem, 1fr))" }} data-testid="analyst-lanes">
        {branches.map((b) => (
          <Lane key={b} testId={`lane-${b}`} title={`Analyst: ${b}`} nodes={view.nodes.filter((n) => n.branch === b)} items={view.items.filter((i) => i.branch === b).sort(bySeq)} />
        ))}
      </div>
      <Lane testId="lane-coordinator" title="Coordinator (plan, synthesis, verify, repair)" nodes={view.nodes.filter((n) => n.branch === null)} items={view.items.filter((i) => i.branch === null).sort(bySeq)} />
    </div>
  );
}
