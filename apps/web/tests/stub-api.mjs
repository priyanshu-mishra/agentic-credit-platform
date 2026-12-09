// Tiny stub of the Aegis API for browser tests. Serves SYNTHETIC recorded fixtures from ./fixtures.
// Scenarios are selected by run id (last hex digit): 1 = complete run awaiting approval (approve -> 409),
// 2 = SSE drops once then resumes via Last-Event-ID (with one overlapping event),
// 3 = unknown event type plus a malformed frame, 5 = published (no events), 6 = failed (no events).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const load = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")).body;
const issuers = load("issuers.json");
const metrics = load("issuer-metrics.json");
const calcs = load("calculations.json");
const evidence = load("evidence.json");
const baseDetail = load("run-detail.json");
const baseEvents = load("events.json");
const BASE_ID = baseDetail.run.run_id;
const PORT = Number(process.env.STUB_PORT ?? 8100);

const runId = (n) => "run_" + n.toString(16).padStart(32, "0");
const scenarioOf = (id) => (/^run_[0-9a-f]{32}$/.test(id) ? parseInt(id.slice(-4), 16) : null);
const swap = (obj, id) => JSON.parse(JSON.stringify(obj).replaceAll(BASE_ID, id));

function eventsFor(n, id) {
  const evs = swap(baseEvents, id);
  if (n === 3) {
    evs.splice(5, 0, { schema_version: 1, run_id: id, seq: 0, type: "ext.future_event", ts: evs[4].ts, payload: { note: "unrecognised type" } });
    evs.forEach((e, i) => (e.seq = i + 1));
  }
  return n === 5 || n === 6 ? [] : evs;
}
function detailFor(n, id) {
  const d = swap(baseDetail, id);
  if (n === 3) d.last_seq += 1;
  if (n === 5 || n === 6) {
    d.revision = null;
    d.last_seq = 0;
    d.run.status = n === 5 ? "published" : "failed";
    d.run.error = n === 6 ? "Model budget exhausted (SYNTHETIC FIXTURE)" : null;
    d.run.current_revision_hash = null;
  }
  return d;
}
const known = (n) => [1, 2, 3, 5, 6].includes(n);

const log = [];
let conns = {};
const err = (res, status, code, message) => json(res, status, { code, message, retryable: false, request_id: "stub" });
function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}
const frame = (e) => `id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`;
const readBody = (req) => new Promise((r) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => r(b)); });

function sse(req, res, id, n) {
  const c = (conns[id] = (conns[id] ?? 0) + 1);
  const last = Number(req.headers["last-event-id"] ?? 0) || 0;
  log.push({ method: "GET", path: `/v1/runs/${id}/events`, lastEventId: req.headers["last-event-id"] ?? null, connection: c });
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  const all = eventsFor(n, id);
  let list;
  if (n === 2 && c === 1) {
    // Drop after 20 events, repeating the 20th (at-least-once delivery): the client must dedupe.
    list = all.slice(0, 20).concat(all[19]);
    for (const e of list) res.write(frame(e));
    return res.end();
  }
  list = n === 2 ? all.filter((e) => e.seq >= last) : all.filter((e) => e.seq > last);
  if (n === 3 && last === 0) res.write("id: 99\nevent: ping\ndata: {not json\n\n");
  for (const e of list) res.write(frame(e));
  const hb = setInterval(() => res.write(": heartbeat\n\n"), 15000);
  req.on("close", () => clearInterval(hb));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://stub");
  const p = url.pathname;
  const m = (re) => p.match(re);
  if (p === "/__control/requests") return json(res, 200, log);
  if (p === "/__control/reset") { log.length = 0; conns = {}; return json(res, 200, { ok: true }); }
  if (req.method === "POST") {
    const body = await readBody(req);
    log.push({ method: "POST", path: p, idempotencyKey: req.headers["idempotency-key"] ?? null, body });
    if (p === "/v1/runs") {
      const key = String(req.headers["idempotency-key"] ?? "");
      if (key.length < 8) return err(res, 422, "invalid_request", "Idempotency-Key header is required");
      return json(res, 202, detailFor(1, runId(1)).run);
    }
    let r;
    if ((r = m(/^\/v1\/runs\/(run_[0-9a-f]{32})\/approvals$/))) {
      return err(res, 409, "stale_revision", "Revision is stale: the run now has a newer revision. (SYNTHETIC FIXTURE)");
    }
    if ((r = m(/^\/v1\/runs\/(run_[0-9a-f]{32})\/cancel$/))) {
      const d = detailFor(1, r[1]).run;
      return json(res, 202, { ...d, status: "cancelled" });
    }
    return err(res, 404, "not_found", "route not found");
  }
  log.push({ method: req.method, path: p + url.search });
  if (p === "/healthz") return json(res, 200, { status: "ok", service: "aegis-api-stub", version: "0.0.0-stub", mode: "fixture", synthetic_data: true });
  if (p === "/v1/issuers") return json(res, 200, issuers);
  if (p === "/v1/coverage") {
    return json(res, 200, {
      as_of: url.searchParams.get("as_of") ?? "2026-11-30T00:00:00Z",
      snapshot_ids: Object.fromEntries(issuers.map((i) => [i.issuer_id, `snp_${i.issuer_id.toLowerCase()}`])),
      issuers: issuers.map((i) => ({
        issuer_id: i.issuer_id,
        snapshot_id: `snp_${i.issuer_id.toLowerCase()}`,
        source: "sec",
        accounting_standard: i.accounting_standard,
        currency: i.currency ?? "USD",
        frequency: i.frequency ?? "quarterly",
        lease_basis: "finance_leases_only",
        periods_returned: 8,
        periods_complete: 8,
        null_counts: {},
        warning_counts: {},
        latest_filing_accepted_at: "2026-11-04T21:53:44Z",
        facts_considered: 1200,
        facts_rejected: 0,
        rejection_reasons: {},
        known_gaps: [],
      })),
      mixed_lease_basis: false,
      mixed_currency: true,
      mixed_frequency: true,
      comparability_notes: [],
    });
  }
  if (p === "/v1/runs") return json(res, 200, [1, 5, 6].map((n) => detailFor(n, runId(n)).run));
  let r;
  if ((r = m(/^\/v1\/runs\/(run_[0-9a-f]{32})$/))) {
    const n = scenarioOf(r[1]);
    return known(n) ? json(res, 200, detailFor(n, r[1])) : err(res, 404, "not_found", "run not found");
  }
  if ((r = m(/^\/v1\/runs\/(run_[0-9a-f]{32})\/events$/))) {
    const n = scenarioOf(r[1]);
    return known(n) ? sse(req, res, r[1], n) : err(res, 404, "not_found", "run not found");
  }
  if ((r = m(/^\/v1\/calculations\/(calc_[0-9a-f]{64})$/))) return calcs[r[1]] ? json(res, 200, calcs[r[1]]) : err(res, 404, "not_found", "calculation not found");
  if ((r = m(/^\/v1\/evidence\/(evd_[0-9a-f]{64})$/))) return evidence[r[1]] ? json(res, 200, evidence[r[1]]) : err(res, 404, "not_found", "evidence not found");
  if ((r = m(/^\/v1\/issuers\/([A-Z][A-Z0-9]{1,9})\/metrics$/))) return metrics[r[1]] ? json(res, 200, metrics[r[1]]) : err(res, 404, "not_found", "issuer not found");
  return err(res, 404, "not_found", "route not found");
});
server.listen(PORT, "127.0.0.1", () => console.log(`stub api on ${PORT}`));
