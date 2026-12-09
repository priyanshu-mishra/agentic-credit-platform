import { NextResponse } from "next/server";
import { apiBase } from "@/lib/api";
import { badRequest, ID } from "@/lib/proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Streaming pass-through of the API SSE stream. Forwards Last-Event-ID (or ?after=); no buffering or parsing. */
export async function GET(req: Request, { params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  if (!ID.run.test(runId)) return badRequest("run id is malformed");
  const headers: Record<string, string> = { accept: "text/event-stream" };
  const last = req.headers.get("last-event-id");
  if (last && /^\d{1,12}$/.test(last)) headers["last-event-id"] = last;
  const after = new URL(req.url).searchParams.get("after");
  const qs = after && /^\d{1,12}$/.test(after) ? `?after=${after}` : "";

  // The timeout only covers connecting; once headers arrive the stream may live as long as the client does.
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  req.signal.addEventListener("abort", onAbort);
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const up = await fetch(`${apiBase()}/v1/runs/${runId}/events${qs}`, { headers, cache: "no-store", signal: ctrl.signal });
    clearTimeout(timer);
    if (!up.ok || !up.body) {
      return NextResponse.json({ code: "upstream_error", message: `Event stream unavailable (HTTP ${up.status})`, retryable: up.status >= 500, request_id: `web-${crypto.randomUUID()}` }, { status: up.status === 404 ? 404 : 502 });
    }
    return new Response(up.body, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
  } catch {
    clearTimeout(timer);
    return NextResponse.json({ code: "upstream_unreachable", message: "API unreachable", retryable: true, request_id: `web-${crypto.randomUUID()}` }, { status: 502 });
  }
}
