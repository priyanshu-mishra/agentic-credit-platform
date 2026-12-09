import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { describeEvent, KNOWN_TYPES } from "@/lib/run-view";
import type { EventEnvelope } from "@/lib/types";

/** Every received event, one row per seq. Unknown types show as a generic status row (plain text only). */
export function EventLog({ events }: { events: EventEnvelope[] }) {
  return (
    <Card className="border-[#222228] bg-[#101013] text-[#F4F4F5]" data-testid="event-log">
      <CardHeader className="flex items-center justify-between border-[#222228]">
        <CardTitle className="text-[13px] font-medium text-[#A1A1AA]">
          Run log ({events.length} events)
        </CardTitle>
        <span className="font-mono text-[11px] text-[#71717A]">append-only</span>
      </CardHeader>
      <CardContent className="p-2">
        <ol
          className="max-h-72 overflow-y-auto rounded-md border border-[#222228] bg-[#09090B] p-2 font-mono text-[11px] leading-5 tabular-nums"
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
                    ? "rounded px-1.5 py-0.5 text-[#D4D4D8] hover:bg-[#16161B]"
                    : "rounded border border-[#FBBF24]/30 bg-[#FBBF24]/10 px-1.5 py-0.5 text-[#FBBF24]"
                }
              >
                <span className="text-[#71717A]">#{e.seq}</span>{" "}
                <span className="text-[#71717A]">{e.ts.slice(11, 23)}</span>{" "}
                <span className={known ? "font-medium text-[#F4F4F5]" : "text-[#FBBF24]"}>
                  {known
                    ? e.type
                    : `Status: unrecognised event type "${e.type}" (shown as status only)`}
                </span>{" "}
                <span className="text-[#A1A1AA]">{describeEvent(e)}</span>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
