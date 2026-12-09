import "server-only";

export type ApiHealth = {
  status: "ok";
  service: string;
  version: string;
  mode: "fixture" | "live";
  synthetic_data: boolean;
};

export type ApiHealthResult =
  | { kind: "ok"; health: ApiHealth }
  | { kind: "unreachable"; reason: string };

function isApiHealth(value: unknown): value is ApiHealth {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    v.status === "ok" &&
    typeof v.service === "string" &&
    typeof v.version === "string" &&
    (v.mode === "fixture" || v.mode === "live") &&
    typeof v.synthetic_data === "boolean"
  );
}

export async function getApiHealth(): Promise<ApiHealthResult> {
  const base = process.env.API_BASE_URL ?? "http://127.0.0.1:8000";
  try {
    const res = await fetch(`${base}/healthz`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return { kind: "unreachable", reason: `HTTP ${res.status}` };
    const body: unknown = await res.json();
    if (!isApiHealth(body)) {
      return { kind: "unreachable", reason: "Unexpected response shape" };
    }
    return { kind: "ok", health: body };
  } catch (err) {
    return {
      kind: "unreachable",
      reason: err instanceof Error ? err.name : "Unknown error",
    };
  }
}

// ---- generic upstream access used by pages and route handlers ----
import type { ApiError, Result } from "@/lib/types";
import { parseApiError, ShapeError } from "@/lib/types";

export const apiBase = () => process.env.API_BASE_URL ?? "http://127.0.0.1:8000";

const fail = (status: number, code: string, message: string, retryable: boolean): Result<never> => ({
  ok: false,
  status,
  error: { code, message, retryable, request_id: `web-${crypto.randomUUID()}` },
});

export async function upstream<T>(
  path: string,
  parse: (v: unknown) => T,
  init: { method?: "GET" | "POST"; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {},
): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(`${apiBase()}${path}`, {
      method: init.method ?? "GET",
      headers: init.headers,
      body: init.body,
      cache: "no-store",
      signal: AbortSignal.timeout(init.timeoutMs ?? 8000),
    });
  } catch (err) {
    const timeout = err instanceof Error && err.name === "TimeoutError";
    return fail(timeout ? 504 : 502, "upstream_unreachable", timeout ? "API timed out" : "API unreachable", true);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return fail(502, "bad_upstream_shape", `API returned a non-JSON response (HTTP ${res.status})`, true);
  }
  if (!res.ok) {
    try {
      const error: ApiError = parseApiError(body);
      return { ok: false, status: res.status, error };
    } catch {
      return fail(res.status >= 500 ? 502 : res.status, "bad_upstream_shape", `API error without a valid error envelope (HTTP ${res.status})`, res.status >= 500);
    }
  }
  try {
    return { ok: true, status: res.status, data: parse(body), raw: body };
  } catch (err) {
    const field = err instanceof ShapeError ? err.message : "unknown";
    return fail(502, "bad_upstream_shape", `API response failed validation (field: ${field})`, false);
  }
}
