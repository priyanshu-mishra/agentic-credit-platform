import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { describeEvent, KNOWN_TYPES } from "@/lib/run-view";
import type { EventEnvelope } from "@/lib/types";

/** Every received event, one row per seq. Unknown types show as a generic status row (plain text only). */
export function EventLog({ events }: { events: EventEnvelope[] }) {
  return (
    <Card data-testid="event-log">
      <CardHeader><CardTitle>Run log ({events.length} events)</CardTitle></CardHeader>
      <CardContent>
        <ol className="max-h-64 overflow-y-auto font-mono text-xs" tabIndex={0} aria-label="Event log">
          {events.map((e) => {
            const known = KNOWN_TYPES.includes(e.type);
            return (
              <li key={e.seq} data-seq={e.seq} data-testid={known ? "log-row" : "unknown-event-row"} className={known ? "" : "bg-amber-50 text-amber-900"}>
                #{e.seq} {e.ts.slice(11, 23)} {known ? e.type : `Status: unrecognised event type "${e.type}" (shown as status only)`} {describeEvent(e)}
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
