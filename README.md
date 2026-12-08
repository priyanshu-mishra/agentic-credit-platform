# Aegis | Implementation handoff v0.1
Decision-ready design package, 8 December 2026. No application has been implemented or benchmarked.

Read in order: CLAUDE.md, docs/CONTEXT.md, docs/PRD.md, docs/ARCHITECTURE.md, docs/HARNESS.md, docs/UI.md, docs/RESEARCH.md, docs/ROADMAP.md. `acceptance.json` is the initial machine-readable feature checklist; all entries start unverified. `PROGRESS.md` is the session handoff.

## Start in Claude Code
Extract this folder into a new project directory, initialize Git if desired, open Claude Code there and paste:

> Read CLAUDE.md and all handoff documents. Enter plan mode. Review architecture contradictions, dependency compatibility, licensing and scope. Propose an M0 implementation plan with files, tests and acceptance evidence. Do not implement M1 or install dependencies until I approve. Keep all acceptance statuses false until verified. After approval, implement only M0, run checks, and update PROGRESS.md.

The first demo should work without an LLM key or network using labelled fixtures. Live ingestion and model evaluation are explicit opt-in modes. The research register distinguishes inspected sources from leads requiring validation.

## Local setup (M0)
Independent public-data portfolio project. Not affiliated with any employer. No investment advice. All portfolio data is synthetic and labelled.

Prerequisites: [uv](https://docs.astral.sh/uv/) (Python 3.12 is managed by uv), Node 22 (`.nvmrc`), corepack (bundled with Node; pnpm version comes from `packageManager`), and a Docker-compatible runtime for PostgreSQL (e.g. Colima: `brew install colima docker docker-compose && colima start`). No API or model keys are needed.

```bash
cp .env.example .env            # optional; defaults already match
docker compose up -d --wait db  # PostgreSQL 18 + pgvector image, loopback only
uv sync --frozen
uv run alembic upgrade head
corepack pnpm install --frozen-lockfile
scripts/dev.sh                  # API on http://127.0.0.1:8000, web on http://localhost:3000
```

Checks: `scripts/check.sh` (lint, types, unit tests, web build); add `--e2e` for the Playwright smoke test. Set `AEGIS_TEST_DATABASE_URL` to also run the database tests.

Endpoints: `GET /healthz` (liveness, reports mode) and `GET /readyz` (503 unless the database is reachable and migrations are at head). `AEGIS_MODE=live` deliberately refuses to start until live ingestion exists.

Decisions: `docs/adr/`. Dependency licenses: `docs/LICENSES.md`. Progress and acceptance evidence: `PROGRESS.md`, `acceptance.json`.
