"use client";
// Live run state: SSE over fetch (so Last-Event-ID is sent explicitly), dedupe by seq, reconnect with backoff,
// RunDetail refetch on a seq gap and on approval/terminal/artifact events. Unknown event types are kept, not dropped.
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchParsed } from "@/lib/client";
import { parseEnvelope, parseRunDetail, TERMINAL, type EventEnvelope, type RunDetail } from "@/lib/types";

export type Conn = "connecting" | "live" | "reconnecting" | "closed";
const REFETCH_ON = new Set(["run.started", "artifact.created", "verification.completed", "approval.required", "approval.recorded", "run.terminal"]);

export function useRunEvents(runId: string, initial: RunDetail) {
  const [detail, setDetail] = useState(initial);
  const [events, setEvents] = useState<EventEnvelope[]>([]);
  const [conn, setConn] = useState<Conn>("connecting");
  const [malformed, setMalformed] = useState(0);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const detailRef = useRef(detail);
  const refetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    const r = await fetchParsed(`/api/runs/${runId}`, parseRunDetail);
    if (r.ok) {
      detailRef.current = r.data;
      setDetail(r.data);
      setRefreshError(null);
    } else {
      setRefreshError(r.error.message);
    }
  }, [runId]);

  useEffect(() => {
    let stopped = false;
    let ctrl: AbortController | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    let contiguous = 0;
    let gapFor = -1;
    let terminal = false;
    const seen = new Map<number, EventEnvelope>();
    const scheduleRefetch = () => {
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
      refetchTimer.current = setTimeout(() => void refresh(), 150);
    };

    const handleBlock = (block: string): boolean => {
      let data = "";
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith("data:")) data += (data ? "\n" : "") + line.slice(5).replace(/^ /, "");
      }
      if (!data) return false; // comment/heartbeat
      try {
        const env = parseEnvelope(JSON.parse(data));
        if (seen.has(env.seq)) return false;
        seen.set(env.seq, env);
        if (REFETCH_ON.has(env.type)) scheduleRefetch();
        if (env.type === "run.terminal") terminal = true;
        return true;
      } catch {
        setMalformed((m) => m + 1);
        return false;
      }
    };

    async function connect() {
      if (stopped) return;
      ctrl = new AbortController();
      let gapAbort = false;
      try {
        const res = await fetch(`/api/runs/${runId}/events`, {
          headers: contiguous > 0 ? { "Last-Event-ID": String(contiguous) } : {},
          signal: ctrl.signal,
          cache: "no-store",
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        setConn("live");
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const parts = buf.split(/\r?\n\r?\n/);
          buf = parts.pop() ?? "";
          let added = false;
          for (const part of parts) added = handleBlock(part) || added;
          if (!added) continue;
          attempt = 0;
          while (seen.has(contiguous + 1)) contiguous += 1;
          const max = Math.max(...seen.keys());
          setEvents([...seen.values()].sort((a, b) => a.seq - b.seq));
          if (max > contiguous) {
            // Gap: refetch state, and re-request the missing range once from the last contiguous seq.
            scheduleRefetch();
            if (gapFor !== contiguous) {
              gapFor = contiguous;
              gapAbort = true;
              ctrl.abort();
              break;
            }
            contiguous = max;
          }
        }
      } catch {
        // fall through to reconnect handling
      }
      if (stopped) return;
      const d = detailRef.current;
      if (terminal || (TERMINAL.includes(d.run.status) && contiguous >= d.last_seq)) {
        setConn("closed");
        return;
      }
      setConn("reconnecting");
      const delay = gapAbort ? 0 : Math.min(500 * 2 ** attempt, 8000);
      attempt += 1;
      retry = setTimeout(() => void connect(), delay);
    }

    void connect();
    return () => {
      stopped = true;
      ctrl?.abort();
      if (retry) clearTimeout(retry);
      if (refetchTimer.current) clearTimeout(refetchTimer.current);
    };
  }, [runId, refresh]);

  return { detail, events, conn, malformed, refreshError, refresh };
}
