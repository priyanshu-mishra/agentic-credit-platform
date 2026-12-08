# ADR-002: Frontend/runtime boundary

Status: Proposed in the approved M0 plan, 2026-12-08; owner to confirm this text.

## Context
The UI must show evidence, calculations, approvals and run progress, but must never compute financial numbers, hold model credentials, or execute model-generated code. UI.md proposes assistant-ui, but RESEARCH.md requires a selection spike first.

## Decision
- Next.js (App Router, TypeScript) is presentation only. It calls the FastAPI service **server-side** using `API_BASE_URL`; the browser never holds API or model credentials. No `NEXT_PUBLIC_` variable may carry a secret.
- The server owns run state, approval state and every material number. The UI renders typed artifacts fetched by ID and treats streamed text as draft.
- Transport: REST plus SSE (from M4) with the `{schema_version, run_id, seq, type, ts, payload}` envelope; the client dedupes by `seq` and reconnects with `Last-Event-ID`.
- Contract drift: from M1, TypeScript types are generated from the FastAPI OpenAPI schema and checked in CI. M0 has a single endpoint and validates its shape with a hand-written runtime guard.
- Chat primitives: **not chosen in M0.** assistant-ui (custom runtime) versus plain React is decided by the spike planned for M4/M6. CopilotKit and AG-UI need a separate ADR. Only one may be adopted for P0.
- UI component source: shadcn/ui-style components (MIT) and Tailwind v4. No external font or CDN requests at build or run time.
- Fixture mode and synthetic data are always visible as text labels, not color alone.

## Consequences
+ No credentials or financial logic in the bundle; the UI cannot drift from verified values.
+ Server-side fetching avoids CORS configuration in M0.
- Each card kind requires a typed schema and a static component (intended).
- Generated client types add a build step from M1.

## Verification
The Playwright smoke test aborts and fails on any non-localhost request, fails on console errors, and asserts the fixture/synthetic labels come from the live API response. A second test points the same build at a closed port and asserts "MODE UNKNOWN" and "SYNTHETIC DATA (UNVERIFIED)", never a fabricated status.
