# Progress

## 2026-12-08: M0 foundation (complete: all M0 acceptance items verified)

### Changes
- Repo: `git init`, `.gitignore`, MIT `LICENSE`, README setup section. **No commits yet.**
- Backend (`src/aegis`): pydantic-settings config (fixture mode by default, live mode refuses to start, DB URL as SecretStr, inputs hidden in validation errors); typed error contract; `/healthz` (liveness only) and `/readyz` (503 unless DB reachable and migrations at head, with every stage time-bounded); request-id middleware; `ModelProvider` protocol and `FixtureModelProvider` (exact-match only by default, never fabricates); empty layer packages per ADR-001.
- Migrations: Alembic with URL from env only; `0001_baseline` creates `schema_meta`. pgvector extension intentionally not created (M3).
- Web (`apps/web`): Next.js 16.5.1 shell. Bound to 127.0.0.1. Server-side health fetch with a runtime shape guard. FIXTURE MODE / SYNTHETIC DATA text badges come from the API; the unreachable state shows MODE UNKNOWN and never fakes a status. Skip link, h1, visible focus, disabled nav placeholders (M1+).
- Infra: `compose.yaml` (pgvector 0.8.7-pg18, loopback only, PG18 volume layout, init script creates `aegis_test`), CI workflow (python+Postgres job, web+Playwright job, read-only permissions, no persisted credentials), `scripts/dev.sh`, `scripts/check.sh [--e2e]`, `.env.example` (no secrets).
- Docs: ADR-001 (modular monolith), ADR-002 (frontend/runtime boundary), `docs/LICENSES.md` (generated from installed metadata).
- `acceptance.json`: added M0-01..M0-09. Evidence recorded only for verified items. All original P0/P1 entries remain false.

### Commands and results (actual)
- `uv sync` resolved: fastapi 0.165.2, pydantic 2.14.4, sqlalchemy 2.1.10, alembic 1.20.1, psycopg 3.3.9, uvicorn 0.56.0, pytest 9.2.0, ruff 0.17.6, mypy 2.4.1. Also opentelemetry-api 1.46.1, a required transitive dependency of fastapi.
- `corepack pnpm install` (pnpm 11.29.0): next 16.5.1, react 19.3.1, typescript 6.0.3, eslint 9.39.5, tailwindcss 4.3.5, @playwright/test 1.65.2. `pnpm peers check` reports no issues. ESLint was moved from 10 to 9 because eslint-config-next's plugins declare support up to ^9 only.
- Clean-checkout run (untracked files copied to a scratch dir) with `CI=true scripts/check.sh --e2e`: **rc=0, 24 s** (warm caches; not a cold-start measurement):
  - ruff clean; mypy strict, 32 files, no issues; pytest **37 passed**, 2 db tests deselected.
  - eslint, tsc, next build clean; Playwright **3 passed**.
- Client bundle scan of `.next/static`: no DB credentials, `API_BASE_URL` or API URL present.
- An independent Opus review found no critical issues. All 3 important and 8 minor findings were fixed with tests, except SHA-pinning (see follow-ups). Confirmed and fixed:
  - DB password tail leaked in the live-mode validation error. Reproduced, then fixed with `hide_input_in_errors` and a field validator; the test checks every 4-character fragment.
  - The layering scanner missed relative imports and `from aegis import x`.
  - `/readyz` could hang on a stalled peer. Fixed with NullPool, statement_timeout, tcp_user_timeout and keepalives. Test: a silent loopback server gets 503 in about 2 s.

### Database verification (after owner started Colima)
- `docker-compose up -d --wait db`: healthy in 32 s, including the first image pull. PostgreSQL 18.7, bound to 127.0.0.1:5432; `aegis_test` created by the init script.
- `alembic upgrade head` → `0001_baseline (head)`. `pytest -m db`: **2 passed**. The suite refuses to run against the non-`_test` database (verified).
- Live uvicorn: `/readyz` 200 → DB stopped: 503 "database unreachable" (<1 s) → `alembic downgrade base`: 503 "migrations not at head" → upgrade: 200. No password in the server log.
- Clean-checkout `CI=true AEGIS_TEST_DATABASE_URL=… scripts/check.sh --e2e`: **rc=0, 25 s** (warm caches). 37 unit + 2 db + 3 browser tests passed.
- Local Docker note: `~/.docker/config.json` still has `"credsStore": "desktop"` from an old Docker Desktop install, so pulls fail with `docker-credential-desktop not found`. The checks ran with a temporary empty `DOCKER_CONFIG` plus `DOCKER_HOST` pointing at Colima's socket. Owner fix (not applied): remove the `credsStore` line.

### Acceptance status
Verified true: M0-01 through M0-09 (owner confirmed ADR-001/002 on 2026-12-08). All original P0/P1 entries remain false.

### Repository and CI
- Commit `ab7aeba` pushed to the **private** repo https://github.com/priyanshu-mishra/agentic-credit-platform (renamed from Aegis at the owner's request; the product name inside the code is unchanged). Author is set repo-locally to the GitHub no-reply address.
- CI run 47956325045: **success**.
  - python job (39 s): ruff, mypy, alembic on the pgvector pg18 service; pytest **39 passed**.
  - web job (81 s): lint, typecheck, build; Playwright **3 passed**.
- Kept private because `docs/CONTEXT.md` names the target employer and role. Before going public: scrub that file, pin actions to commit SHAs and the image to a digest.

M0-01 caveat: compose ran from the working tree, not from a git clone (no commits yet).

### Known limitations / follow-ups
- The test network guard covers Python sockets only. libpq and uvloop are native and bypass it; db tests are restricted to loopback `*_test` databases.
- Starlette deprecation warning: TestClient using `httpx`, suggests `httpx2`. Evaluate before M1; it is not an error.
- CI actions and the Postgres image are pinned by tag, not commit SHA or digest. Pin before the repo goes public.
- Open owner decisions (before M3/M4/M6): LLM provider and budget, deployment target, data-redistribution policy for SEC/FRED, assistant-ui vs plain React spike, auth model for public deployment.

### Next task
M1 (financial kernel: one issuer, raw fixture, canonical facts, as-of, leverage/FCF, evidence IDs) only after owner approval. Plan it in plan mode first.
