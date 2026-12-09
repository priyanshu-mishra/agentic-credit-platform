import { NextResponse } from "next/server";
import { apiBase } from "@/lib/api";
import { badRequest } from "@/lib/proxy";

export const dynamic = "force-dynamic";

const MAX_DOC_BODY_BYTES = 512 * 1024; // 512 KiB for custom memos/filings

function upstreamError(status: number, code: string, message: string, retryable: boolean) {
  return NextResponse.json(
    { code, message, retryable, request_id: `web-${crypto.randomUUID()}` },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export async function GET() {
  try {
    const res = await fetch(`${apiBase()}/v1/rag/documents`, {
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
      timeout ? "RAG document service timed out" : "RAG document service unreachable",
      true,
    );
  }
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!raw || raw.length > MAX_DOC_BODY_BYTES) {
    return badRequest("request body must be non-empty and at most 512 KiB");
  }
  try {
    JSON.parse(raw);
  } catch {
    return badRequest("request body must be valid JSON");
  }

  try {
    const res = await fetch(`${apiBase()}/v1/rag/documents`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: raw,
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
      timeout ? "RAG document upload timed out" : "RAG document service unreachable",
      true,
    );
  }
}
