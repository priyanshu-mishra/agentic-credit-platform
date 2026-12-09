import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtMs } from "@/lib/format";
import type { RunView } from "@/lib/run-view";

type Span = { key: string; kind: "node" | "tool" | "model"; label: string; branch: string | null; start: number; end: number; detail: string };
const COLOR = { node: "bg-slate-500", tool: "bg-teal-600", model: "bg-amber-600" } as const;

/** CSS waterfall from event timestamps and durations. No hidden reasoning is shown, only spans and usage. */
export function TraceTimeline({ view }: { view: RunView }) {
  const spans: Span[] = [];
  for (const n of view.nodes) spans.push({ key: `n-${n.key}`, kind: "node", label: n.node, branch: n.branch, start: n.start, end: n.end ?? view.t1, detail: n.end === null ? "running" : fmtMs(n.duration_ms ?? n.end - n.start) });
  for (const i of view.items) {
    if (i.kind === "tool") {
      if (i.start === null || i.end === null) continue;
      spans.push({ key: `t-${i.id}`, kind: "tool", label: i.tool, branch: i.branch, start: i.start, end: i.end, detail: `${fmtMs(i.duration_ms)} ${i.status}` });
    } else {
      const tok = i.input_tokens === null && i.output_tokens === null ? "tokens unknown" : `${(i.input_tokens ?? 0) + (i.output_tokens ?? 0)} tokens`;
      spans.push({ key: `m-${i.id}`, kind: "model", label: `model:${i.role ?? "?"}`, branch: i.branch, start: i.start, end: i.end, detail: `${fmtMs(i.duration_ms)} / ${tok} / cost ${i.cost_usd === null ? "unknown" : `$${i.cost_usd}`}` });
    }
  }
  spans.sort((a, b) => a.start - b.start);
  const t0 = Math.min(view.t0, ...spans.map((s) => s.start));
  const total = Math.max(1, Math.max(view.t1, ...spans.map((s) => s.end)) - t0);
  return (
    <Card data-testid="trace-timeline">
      <CardHeader className="flex flex-wrap items-center gap-3">
        <CardTitle>Trace</CardTitle>
        <span className="text-xs text-slate-600">Total {fmtMs(spans.length ? total : null)} / {view.calls} model call(s) / {view.tokens.toLocaleString("en-US")} tokens{view.unknownTokenCalls ? ` (+${view.unknownTokenCalls} unknown)` : ""} / cost {view.costUnknown ? "unknown" : `$${view.costTotal}`}</span>
        <span className="ml-auto flex gap-2 text-xs"><span><i className="mr-1 inline-block size-2 bg-slate-500" />node</span><span><i className="mr-1 inline-block size-2 bg-teal-600" />tool</span><span><i className="mr-1 inline-block size-2 bg-amber-600" />model</span></span>
      </CardHeader>
      <CardContent>
        {spans.length === 0 ? <p className="text-slate-600">No spans yet.</p> : (
          <ol className="space-y-0.5" aria-label="Span waterfall">
            {spans.map((s) => (
              <li key={s.key} className="grid grid-cols-[8rem_1fr] items-center gap-2 text-xs md:grid-cols-[14rem_1fr_14rem]" data-testid="trace-row" data-kind={s.kind}>
                <span className="truncate font-mono" title={`${s.label}${s.branch ? ` [${s.branch}]` : ""}`}>{s.label}{s.branch ? ` [${s.branch}]` : ""}</span>
                <span className="relative h-3 rounded bg-slate-100" aria-hidden="true">
                  <span className={`absolute top-0 h-3 rounded ${COLOR[s.kind]}`} style={{ left: `${((s.start - t0) / total) * 100}%`, width: `${Math.max(0.6, ((s.end - s.start) / total) * 100)}%` }} />
                </span>
                <span className="col-span-2 pl-[8.5rem] text-slate-600 md:col-span-1 md:pl-0">{s.detail}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
