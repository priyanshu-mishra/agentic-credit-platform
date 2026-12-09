import { NextResponse } from "next/server";
import { apiBase } from "@/lib/api";
import { badRequest } from "@/lib/proxy";

export const dynamic = "force-dynamic";

const DOC_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{1,127}$/;

function upstreamError(status: number, code: string, message: string, retryable: boolean) {
  return NextResponse.json(
    { code, message, retryable, request_id: `web-${crypto.randomUUID()}` },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ docId: string }> },
) {
  const { docId } = await params;
  if (!DOC_ID_RE.test(docId)) {
    return badRequest("document id is malformed");
  }

  try {
    const res = await fetch(`${apiBase()}/v1/rag/documents/${encodeURIComponent(docId)}`, {
      method: "DELETE",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 204) {
      return new NextResponse(null, { status: 204, headers: { "cache-control": "no-store" } });
    }
    const text = await res.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : { deleted: true, doc_id: docId };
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
      timeout ? "RAG delete request timed out" : "RAG document service unreachable",
      true,
    );
  }
}
