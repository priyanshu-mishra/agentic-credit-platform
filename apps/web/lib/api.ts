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
