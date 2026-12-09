# Handoff: Aegis workbench UI (for Gemini Neon + subagents)

You are building the **web UI only** for Aegis, a public-data credit research platform with a
multi-agent workflow. A Claude Code session builds the backend (Python) in parallel. Read this
file fully, then `CLAUDE.md`, `docs/UI.md`, `docs/adr/ADR-002-frontend-runtime-boundary.md`.

## 0. Baseline (owner decision 2026-12-09: extend, don't restart)
`apps/web` already contains a working workbench built by Claude/Sonnet. Restyle and extend it to
§3–§5 rather than rewriting from scratch. What's there:
- `/research`, `/research/[runId]`, `/issuers` and `/issuers/[issuerId]`;
- `app/api/**` server-side proxies, including the SSE pass-through;
- `lib/types.ts` (runtime parsers mirroring the contracts) and `lib/use-run-events.ts` (dedupe by seq,
  Last-Event-ID reconnect);
- `components/run/*`: plan, parallel analyst lanes, report, evidence drawer, verification, approval
  and trace.

Tests: `tests/workbench.spec.ts` runs against a stub API with recorded SYNTHETIC fixtures, and
`tests/demo.spec.ts` drives the real stack when `E2E_FULL_STACK=1`. Keep both green, or replace each
with an equivalent. The real API endpoints in §6 exist and run; `GET /v1/reports/{revision_hash}` is
also available. The §8 mock mode is optional: `tests/stub-api.mjs` already serves recorded runs.

## 1. Hard rules (non-negotiable)
- **You own only `apps/web/**`** plus `docs/handoff/gemini-log.md`. Never edit `src/`, `tests/`,
  `migrations/`, `configs/`, `pyproject.toml`, `uv.lock`, `PROGRESS.md`, `acceptance.json`.
- Work in your own git worktree on branch `ui-workbench` (see §7). Never push to `main`.
- The UI is **presentation only**. It never computes a financial number, never calls a model,
  never holds secrets. Every number shown comes from the API (`calculations[...]` / metrics).
- The browser never calls FastAPI directly: Next.js server code / route handlers call
  `process.env.API_BASE_URL` (default `http://127.0.0.1:8000`). No `NEXT_PUBLIC_` secrets.
- No external network at build or run time: no CDN fonts, no remote images/HDRIs, no analytics.
  Self-host fonts with `next/font/local` or system stack. Playwright fails on non-localhost requests.
- No model-generated HTML/JS is ever rendered. Statements are plain text; sanitize links.
- Synthetic / fixture / live mode is always shown as **text**, from the API, never color alone.
- Accessibility: keyboard reachable, visible focus, `prefers-reduced-motion` disables all
  non-essential motion (including 3D), WCAG AA contrast, charts have a table alternative.

## 2. Stack (already installed; add deps only with a pinned version + MIT/Apache license)
Next.js 16.5.1 App Router, React 19.3, TypeScript 6, Tailwind v4, Playwright 1.65, ESLint 9,
`echarts@6.1.0`. Existing: `apps/web/components/ui/{badge,card}.tsx`, `lib/api.ts` (server-only
fetch + runtime shape guard pattern — copy it), `lib/utils.ts` (`cn`), `tests/smoke.spec.ts`.
pnpm via `corepack pnpm` (lockfile `pnpm-lock.yaml` at repo root — commit it with any dep change).

Allowed additions (verify license/version on npm first, record in gemini-log):
- **shadcn/ui** (MIT): `corepack pnpm dlx shadcn@latest init` inside `apps/web`, then add only
  the components you use (button, dialog/sheet, tabs, table, tooltip, scroll-area, separator,
  skeleton, sonner). Components are copied source — that is fine.
- **motion** (`motion/react`, MIT) for transitions — Emil Kowalski style: short (150–250 ms),
  ease-out `cubic-bezier(0.32,0.72,0,1)`, no bounce on data, animate opacity/transform only.
- **three + @react-three/fiber + @react-three/drei** (MIT) — ONLY for one hero element: the
  agent-graph "constellation" on the run page header (§5). Lazy-load (`next/dynamic`, ssr:false),
  static fallback for reduced motion / no WebGL. Never put numbers in 3D.
- **Aceternity UI** (copy-paste components; check each component's license note) — at most 1–2
  restrained effects (e.g. subtle spotlight/grid background on `/`). No sparkles on data views.
- `vaul` (MIT, Emil Kowalski) for the evidence drawer if you want; shadcn Sheet is also fine.
Do NOT add: assistant-ui, CopilotKit, AG-UI, Vercel AI SDK, any chat SDK, any state library.

## 3. Design direction — "dark, minimal, cinematic, institutional"
Dense research terminal, not a chat clone. Use the impeccable-style process: write a short
design brief (audience: credit analyst; feel: calm, precise, trustworthy), pick tokens, build,
then critique against the brief before polishing.
- Palette: near-black ink `#0A0B0D` / surfaces `#111317`, `#16191E`; hairlines `#23272E`;
  text `#E6E8EB` / muted `#8B929C`; accent teal `#2DD4BF`; warning amber `#F59E0B`; negative
  `#F87171`; agent lanes use desaturated hues (indigo, teal, amber) at low opacity.
- Type: one sans (Geist or Inter, self-hosted), tabular numerals (`font-variant-numeric:
  tabular-nums`) for every figure; mono for IDs/hashes, truncated with copy button.
- Space: 4 px grid, 1px hairlines instead of heavy cards, generous whitespace around dense tables.
- Motion: events stream in with 180 ms fade/translate-y 4px; status pills cross-fade; the active
  node pulses softly (respect reduced motion). No layout shift when events arrive.
- Cinematic moments (only two): (1) `/` hero with the 3D agent constellation idle-orbiting;
  (2) run page: when the run reaches `waiting_approval`, a slow focus transition dims the trace
  and raises the approval card. Everything else is quiet.

## 4. Routes and components (see docs/UI.md for full component list)
- `/` — hero + mode/data badges (existing health fetch) + "New research" CTA + recent runs.
- `/research` — composer: issuer multi-select (from `GET /v1/issuers`), as-of datetime (UTC,
  must be ≤ now), question; submit → `POST /v1/runs` with `Idempotency-Key` (uuid) → navigate.
- `/research/[run]` — the core view, 3 columns on desktop, stacked on mobile:
  - left: **Plan card** + **agent graph** (plan → analyst×N in parallel → synthesis → verify →
    repair? → approval → publish), node state from events; lanes per analyst with **tool cards**
    (tool, args, duration, warnings, calc/evidence counts).
  - center: **Report**: summary, claim cards; numbers rendered from `revision.calculations[id]`
    (output + unit + period + warnings), never parsed from `statement`. Citation chips per claim.
  - right: **Evidence drawer** (on chip click: `GET /v1/evidence/{id}` → fact concept, period,
    value, unit, form, accession, accepted time, artifact sha, `source_url` link), **Verification
    panel** (each check pass/fail, hard/soft, repair cycle), **Approval card** (shows exact
    `revision_hash`; approve/reject with reason; 409 → "report changed, reload"), **Trace
    timeline** (waterfall of node/tool/model events: duration, tokens, cost or "unknown").
- `/issuers/[id]` — 8-period metric table (`GET /v1/issuers/{id}/metrics?as_of=`) + ECharts
  leverage line chart; every cell links its `calculation_id`.
- States for every view: empty, loading (skeleton), error, partial, cancelled, stale.

## 5. Agent constellation (three.js hero)
Nodes = workflow steps (plan, analyst per issuer, synthesis, verify, approval, publish) as small
emissive spheres on a dark field, edges as thin lines; active node glows teal, failed red, done
dim white. Driven by the same event state as the 2D graph (one source of truth: a reducer over
events). Cap DPR at 1.5, < 2 ms/frame, pause when off-screen/tab hidden.

## 6. API contract (source of truth = Python models; read them, don't guess)
- `src/aegis/contracts/runs.py` — `RunCreate`, `RunRecord`, `RunDetail`, `ApprovalRequest`,
  `EventEnvelope` (docstring lists every event type and payload), statuses.
- `src/aegis/contracts/report.py` — `ReportRevision`, `Report`, `MetricClaim`,
  `ComparisonClaim`, `CalculationSummary`, `VerificationResult`.
- Existing: `src/aegis/contracts/{evidence,metrics,coverage,errors}.py`; errors are
  `{code,message,retryable,request_id}`.
Endpoints (being built by Claude; until they exist use the mock in §8):
`GET /healthz`, `GET /v1/issuers`, `GET /v1/issuers/{id}/metrics?as_of=`, `GET /v1/evidence/{id}`,
`GET /v1/calculations/{id}`, `GET /v1/coverage?as_of=`, `POST /v1/runs`, `GET /v1/runs`,
`GET /v1/runs/{id}`, `GET /v1/runs/{id}/events` (SSE: `id: seq`, `event: type`, `data: envelope`,
honors `Last-Event-ID`), `POST /v1/runs/{id}/approvals`, `POST /v1/runs/{id}/cancel`.
SSE client: proxy through `app/api/runs/[id]/events/route.ts` (server-side fetch, stream
through), `EventSource` in the browser, **dedupe by seq**, on reconnect send `Last-Event-ID`, on
a seq gap refetch `GET /v1/runs/{id}`. Unknown event types render a generic status row.
Hand-write TS types mirroring the Pydantic models + runtime guards (like `lib/api.ts`); when
OpenAPI is available run type generation instead.

## 7. Running in parallel with Claude Code — how the two tie together
1. Create your worktree (once):
   `git -C /Users/priyanshum/Developer/Aegis-Dev worktree add ../Aegis-ui -b ui-workbench demo-agentic-workbench`
   and work only in `/Users/priyanshum/Developer/Aegis-ui`.
2. Contract sync: Claude commits contract changes to `demo-agentic-workbench`. Pull them with
   `git merge demo-agentic-workbench` (never edit Python). If you need a contract change, write
   the request in `docs/handoff/gemini-log.md` under "Requests to Claude" and tell the owner.
3. Log every session in `docs/handoff/gemini-log.md`: what changed, commands run with real
   results, open questions, next step. Claude reads this file; you read `PROGRESS.md`.
4. Integration: the owner merges `ui-workbench` into `demo-agentic-workbench` (or asks Claude
   to). Claude then runs the full-stack Playwright demo against the real API.
5. Run the stack: API `uv run uvicorn aegis.api.app:create_app --factory --port 8000`, web
   `corepack pnpm --dir apps/web dev` (127.0.0.1:3000).

## 8. Before the API exists: mock mode
`apps/web/mocks/run-ups-vod.ndjson` — a recorded event stream you write by hand that matches
`EventEnvelope` (plan → 2 analysts in parallel with tool calls → synthesis → verify fail →
repair → verify pass → approval.required). Serve it from `app/api/mock/...` route handlers only
when `AEGIS_UI_MOCK=1` (server env). The UI must display "MOCK DATA" when mocked. Delete the mock
path once real endpoints land, or keep it test-only.

## 9. Definition of done (per page)
`corepack pnpm --dir apps/web lint && typecheck && build` clean; Playwright tests for: start run,
stream with reconnect (no duplicate rows), open evidence drawer from a claim, approve exact
revision, stale approval 409 message, cancel, keyboard-only flow, no console errors, no
non-localhost requests, reduced-motion snapshot. Screenshots at 1440×900 and 390×844 attached
to the log. Never claim a test passed without its output in the log.

## 10. Suggested Gemini subagent split
- **Designer**: brief, tokens, `globals.css`, shadcn init, typography, motion primitives.
- **Run view**: SSE hook + event reducer, plan/agent graph, tool cards, trace timeline.
- **Report/evidence/approval**: claim cards, evidence drawer, verification, approval flows.
- **Hero/3D + issuer page**: constellation, ECharts page, landing.
- **QA**: Playwright suite, a11y, screenshots, log entry.
Subagents share §1 rules; only one subagent edits a given file at a time.
