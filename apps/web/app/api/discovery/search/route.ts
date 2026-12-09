import { NextResponse } from "next/server";
import { apiBase } from "@/lib/api";

export const dynamic = "force-dynamic";

function upstreamError(status: number, code: string, message: string, retryable: boolean) {
  return NextResponse.json(
    { code, message, retryable, request_id: `web-${crypto.randomUUID()}` },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const limit = searchParams.get("limit");

  const upstreamParams = new URLSearchParams();
  upstreamParams.set("q", q);
  if (limit !== null && limit.trim() !== "") {
    upstreamParams.set("limit", limit);
  }

  try {
    const res = await fetch(`${apiBase()}/v1/discovery/search?${upstreamParams.toString()}`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      return upstreamError(
        502,
        "bad_upstream_shape",
        `API returned a non-JSON response (HTTP ${res.status})`,
        true,
      );
    }
    return NextResponse.json(body, {
      status: res.status,
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    const timeout = err instanceof Error && err.name === "TimeoutError";
    return upstreamError(
      timeout ? 504 : 502,
      "upstream_unreachable",
      timeout ? "SEC EDGAR discovery search timed out" : "SEC EDGAR discovery service unreachable",
      true,
    );
  }
}
