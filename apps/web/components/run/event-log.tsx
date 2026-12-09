import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { describeEvent, KNOWN_TYPES } from "@/lib/run-view";
import type { EventEnvelope } from "@/lib/types";

/** Every received event, one row per seq. Unknown types show as a generic status row (plain text only). */
export function EventLog({ events }: { events: EventEnvelope[] }) {
  return (
    <Card className="border-[#23272E] bg-[#111317] text-[#E6E8EB]" data-testid="event-log">
      <CardHeader className="flex items-center justify-between border-[#23272E]">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-[#8B929C]">
          Run log ({events.length} events)
        </CardTitle>
        <span className="font-mono text-[11px] text-[#8B929C]">append-only</span>
      </CardHeader>
      <CardContent className="p-2">
        <ol
          className="max-h-72 overflow-y-auto rounded border border-[#23272E] bg-[#0A0B0D] p-2 font-mono text-[11px] leading-5 tabular-nums"
          tabIndex={0}
          aria-label="Event log"
        >
          {events.map((e) => {
            const known = KNOWN_TYPES.includes(e.type);
            return (
              <li
                key={e.seq}
                data-seq={e.seq}
                data-testid={known ? "log-row" : "unknown-event-row"}
                className={
                  known
                    ? "rounded px-1.5 py-0.5 text-[#C8CDD5] hover:bg-[#16191E]"
                    : "rounded border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[#F59E0B]"
                }
              >
                <span className="text-[#8B929C]">#{e.seq}</span>{" "}
                <span className="text-[#8B929C]">{e.ts.slice(11, 23)}</span>{" "}
                <span className={known ? "text-[#2DD4BF]" : "text-[#F59E0B]"}>
                  {known
                    ? e.type
                    : `Status: unrecognised event type "${e.type}" (shown as status only)`}
                </span>{" "}
                <span className="text-[#E6E8EB]">{describeEvent(e)}</span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
