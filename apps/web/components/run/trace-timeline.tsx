import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fmtMs } from "@/lib/format";
import type { RunView } from "@/lib/run-view";

type Span = {
  key: string;
  kind: "node" | "tool" | "model";
  label: string;
  branch: string | null;
  start: number;
  end: number;
  detail: string;
};

const COLOR = {
  node: "bg-[#A1A1AA]",
  tool: "bg-[#60A5FA]",
  model: "bg-[#FBBF24]",
} as const;

/** CSS waterfall from event timestamps and durations. No hidden reasoning is shown, only spans and usage. */
export function TraceTimeline({ view }: { view: RunView }) {
  const spans: Span[] = [];
  for (const n of view.nodes) {
    spans.push({
      key: `n-${n.key}`,
      kind: "node",
      label: n.node,
      branch: n.branch,
      start: n.start,
      end: n.end ?? view.t1,
      detail: n.end === null ? "running" : fmtMs(n.duration_ms ?? n.end - n.start),
    });
  }
  for (const i of view.items) {
    if (i.kind === "tool") {
      if (i.start === null || i.end === null) continue;
      spans.push({
        key: `t-${i.id}`,
        kind: "tool",
        label: i.tool,
        branch: i.branch,
        start: i.start,
        end: i.end,
        detail: `${fmtMs(i.duration_ms)} ${i.status}`,
      });
    } else {
      const tok =
        i.input_tokens === null && i.output_tokens === null
          ? "tokens unknown"
          : `${(i.input_tokens ?? 0) + (i.output_tokens ?? 0)} tokens`;
      spans.push({
        key: `m-${i.id}`,
        kind: "model",
        label: `model:${i.role ?? "?"}`,
        branch: i.branch,
        start: i.start,
        end: i.end,
        detail: `${fmtMs(i.duration_ms)} / ${tok} / cost ${i.cost_usd === null ? "unknown" : `$${i.cost_usd}`}`,
      });
    }
  }
  spans.sort((a, b) => a.start - b.start);
  const t0 = Math.min(view.t0, ...spans.map((s) => s.start));
  const total = Math.max(1, Math.max(view.t1, ...spans.map((s) => s.end)) - t0);

  return (
    <Card
      id="trace"
      className="scroll-mt-16 border-[#222228] bg-[#101013] text-[#F4F4F5]"
      data-testid="trace-timeline"
    >
      <CardHeader className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-[#222228]">
        <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">Trace</CardTitle>
        <span className="font-mono text-xs tabular-nums text-[#71717A]">
          Total {fmtMs(spans.length ? total : null)} / {view.calls} model call(s) /{" "}
          {view.tokens.toLocaleString("en-US")} tokens
          {view.unknownTokenCalls ? ` (+${view.unknownTokenCalls} unknown)` : ""} / cost{" "}
          {view.costUnknown ? "unknown" : `$${view.costTotal}`}
        </span>
        <span className="ml-auto flex items-center gap-3 text-[11px] text-[#A1A1AA]">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-xs bg-[#A1A1AA]" aria-hidden="true" />
            node
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-xs bg-[#60A5FA]" aria-hidden="true" />
            tool
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-xs bg-[#FBBF24]" aria-hidden="true" />
            model
          </span>
        </span>
      </CardHeader>
      <CardContent>
        {spans.length === 0 ? (
          <p className="text-xs text-[#71717A]">No spans yet.</p>
        ) : (
          <ol className="space-y-1" aria-label="Span waterfall">
            {spans.map((s) => (
              <li
                key={s.key}
                className="grid grid-cols-[8rem_1fr] items-center gap-2 rounded px-1 py-0.5 text-xs transition-colors hover:bg-[#16161B] md:grid-cols-[14rem_1fr_16rem]"
                data-testid="trace-row"
                data-kind={s.kind}
              >
                <span
                  className="truncate font-mono text-[#F4F4F5]"
                  title={`${s.label}${s.branch ? ` [${s.branch}]` : ""}`}
                >
                  {s.label}
                  {s.branch ? <span className="text-[#71717A]"> [{s.branch}]</span> : null}
                </span>
                <span
                  className="relative h-2.5 overflow-hidden rounded-xs border border-[#222228] bg-[#09090B]"
                  aria-hidden="true"
                >
                  <span
                    className={`absolute top-0 h-full rounded-xs ${COLOR[s.kind]}`}
                    style={{
                      left: `${((s.start - t0) / total) * 100}%`,
                      width: `${Math.max(0.8, ((s.end - s.start) / total) * 100)}%`,
                    }}
                  />
                </span>
                <span className="col-span-2 truncate pl-[8.5rem] font-mono text-[11px] tabular-nums text-[#71717A] md:col-span-1 md:pl-0 md:text-right">
                  {s.detail}
                </span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
