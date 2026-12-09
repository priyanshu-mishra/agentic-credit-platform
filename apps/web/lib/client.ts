// Browser-side fetch helper: same-origin /api/* only, always parsed, never throws.
import type { Result } from "@/lib/types";
import { parseApiError, ShapeError } from "@/lib/types";

const netFail = (status: number, message: string): Result<never> => ({
  ok: false,
  status,
  error: { code: "network_error", message, retryable: true, request_id: "client" },
});

export async function fetchParsed<T>(
  url: string,
  parse: (v: unknown) => T,
  init: { method?: "GET" | "POST"; headers?: Record<string, string>; body?: string } = {},
): Promise<Result<T>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, cache: "no-store" });
  } catch {
    return netFail(0, "Network error: could not reach the workbench server");
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return netFail(res.status, `Unreadable response (HTTP ${res.status})`);
  }
  if (!res.ok) {
    try {
      return { ok: false, status: res.status, error: parseApiError(body) };
    } catch {
      return netFail(res.status, `Unexpected error response (HTTP ${res.status})`);
    }
  }
  try {
    return { ok: true, status: res.status, data: parse(body) };
  } catch (err) {
    return netFail(502, `Response failed validation (${err instanceof ShapeError ? err.message : "unknown"})`);
  }
}
