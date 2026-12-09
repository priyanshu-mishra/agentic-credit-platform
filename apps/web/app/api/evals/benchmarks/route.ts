import { NextResponse } from "next/server";
import { apiBase } from "@/lib/api";
import { badRequest, smallBody } from "@/lib/proxy";

export const dynamic = "force-dynamic";

function upstreamError(status: number, code: string, message: string, retryable: boolean) {
  return NextResponse.json(
    { code, message, retryable, request_id: `web-${crypto.randomUUID()}` },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export async function GET(req: Request) {
  const { search } = new URL(req.url);
  try {
    const res = await fetch(`${apiBase()}/v1/evals/benchmarks${search}`, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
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
      timeout ? "Benchmark service timed out" : "Benchmark service unreachable",
      true,
    );
  }
}

export async function POST(req: Request) {
  const raw = await smallBody(req);
  if (!raw) {
    return badRequest("request body must be non-empty and at most 16 KiB");
  }
  try {
    JSON.parse(raw);
  } catch {
    return badRequest("request body must be valid JSON");
  }

  try {
    const res = await fetch(`${apiBase()}/v1/evals/benchmarks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw,
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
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
      timeout ? "Paired benchmark execution timed out" : "Benchmark service unreachable",
      true,
    );
  }
}
