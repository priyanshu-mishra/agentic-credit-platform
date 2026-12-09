import "server-only";
import { NextResponse } from "next/server";
import { upstream } from "@/lib/api";

export const ID = {
  run: /^run_[0-9a-f]{32}$/,
  calc: /^calc_[0-9a-f]{64}$/,
  evidence: /^evd_[0-9a-f]{64}$/,
  issuer: /^[A-Z][A-Z0-9]{1,9}$/,
};

export function badRequest(message: string) {
  return NextResponse.json({ code: "invalid_request", message, retryable: false, request_id: `web-${crypto.randomUUID()}` }, { status: 400 });
}

/** Validates the upstream response with `parse` (bad shape -> 502 envelope), then re-emits the validated body. */
export async function proxy<T>(
  path: string,
  parse: (v: unknown) => T,
  init?: Parameters<typeof upstream>[2],
) {
  const r = await upstream(path, parse, init);
  return r.ok
    ? NextResponse.json(r.raw, { status: r.status, headers: { "cache-control": "no-store" } })
    : NextResponse.json(r.error, { status: r.status, headers: { "cache-control": "no-store" } });
}

/** Reads a small JSON request body (16 KiB cap) as text; null if too large or empty. */
export async function smallBody(req: Request): Promise<string | null> {
  const text = await req.text();
  return text.length > 0 && text.length <= 16_384 ? text : null;
}
