<div align="center">

# AEGIS

### Deterministic Credit Research Kernel & Multi-Agent Institutional Workbench

[![Python 3.12](https://img.shields.io/badge/Python-3.12-0A0B0D?style=for-the-badge&logo=python&logoColor=2DD4BF)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165-0A0B0D?style=for-the-badge&logo=fastapi&logoColor=2DD4BF)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/LangGraph-Multi--Agent-0A0B0D?style=for-the-badge&logoColor=2DD4BF)](https://langchain-ai.github.io/langgraph/)
[![Gemini API](https://img.shields.io/badge/Gemini-4%20%2F%203.5%20Flash--Lite-0A0B0D?style=for-the-badge&logo=googlegemini&logoColor=2DD4BF)](https://ai.google.dev/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16.5-0A0B0D?style=for-the-badge&logo=nextdotjs&logoColor=E6E8EB)](https://nextjs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-3D%20Constellation-0A0B0D?style=for-the-badge&logo=threedotjs&logoColor=2DD4BF)](https://threejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0A0B0D?style=for-the-badge&logoColor=E6E8EB)](LICENSE)

**Point-in-time credit analysis, orchestrated live — where LLMs never invent a single financial number.**

[Overview](#overview) · [Architecture](#multi-agent-orchestration) · [Workbench Tour](#workbench-tour) · [Engineering Invariants](#engineering-invariants) · [Quickstart](#quickstart)

</div>

---

## Overview

**Aegis** is a public-data institutional credit research platform that pairs a **deterministic Python financial kernel** (SEC EDGAR + ESEF XBRL filings, strict point-in-time `as-of` selection, `Decimal` ratio math, and content-addressed evidence lineage) with a **parallel multi-agent research runtime** (LangGraph + PostgresSaver + Gemini API) and a **dark-mode institutional workbench** built with Next.js 16, Three.js, ECharts, and `motion/react`.

Every peer credit comparison runs through an auditable workflow: a planner decomposes the question, parallel issuer analyst agents query stored kernel tools in isolation, a synthesizer drafts structured claims, a deterministic verifier cross-checks every figure and filing cutoff (triggering bounded repair cycles on failure), and a **fail-closed human approval gate** binds publication to an exact SHA-256 `revision_hash`.

<p align="center">
  <img src="docs/assets/aegis-overview.png" alt="Aegis Institutional Workbench Overview with 3D Agent Constellation" width="100%" />
  <br />
  <em>Overview terminal featuring the live Three.js 3D Agent Constellation, architecture summary, and real-time run status.</em>
</p>

---

## Multi-Agent Orchestration

Aegis runs a durable, checkpointed LangGraph state machine (`PostgresSaver`) backed by a leased background worker (`aegis worker`) streaming append-only SSE events (`Last-Event-ID` reconnect + sequence deduplication) to the workbench.

```mermaid
flowchart LR
    U["Research Composer\n(Issuers · As-Of · Question)"] --> P["Plan Agent\n(Task Decomposition)"]
    P --> A1["Analyst Agent: UPS\n(SEC US-GAAP Tools)"]
    P --> A2["Analyst Agent: VOD\n(IFRS / 20-F Tools)"]
    P --> A3["Analyst Agent: CMCSA\n(SEC US-GAAP Tools)"]
    A1 --> S["Synthesis Agent\n(Structured Claims)"]
    A2 --> S
    A3 --> S
    S --> V{"Deterministic Verifier\n(Recompute · As-Of · Lineage)"}
    V -- "Hard failure (≤ 2 cycles)" --> R["Repair Agent\n(Targeted Fix)"]
    R --> V
    V -- "Verified" --> G["Human Approval Gate\n(Exact SHA-256 revision_hash)"]
    G -- "Approve" --> PUB["Published Report\n(Immutable Artifact)"]
    G -- "Reject + Reason" --> REJ["Rejected Revision"]
```

### Resilient Gemini Harness
- **High-throughput multi-agent execution** via `google-genai` supporting `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, and `gemini-4-hydrogen` with per-model RPM pacing (`configs/models.yaml`), thought-signature round-tripping, and strict JSON-schema structured outputs.
- **Automatic 429 quota failover:** If a primary model hits a rate or daily quota limit (`429 RESOURCE_EXHAUSTED`), `GeminiProvider` transparently fails over to the next configured model in `AEGIS_GEMINI_FALLBACK_MODELS` while recording the exact answering model ID on every trace span.
- **Record & deterministic replay:** Every live Gemini run is automatically recorded to `data/model-fixtures/demo.json` (keyed by canonical request SHA-256) for offline, zero-cost fixture replay and reproducible CI verification.

---

## Workbench Tour

### 1. Multi-Agent Harness Studio & Eval Matrix (`/harness`)
Dispatch 1 to 4 concurrent multi-agent research runs in parallel with institutional workflow presets (*Peer credit matrix*, *Temporal as-of sensitivity*, *Single-issuer deep verification*), shared token/call/deadline budget guardrails, live swarm monitoring, ECharts telemetry, and a deterministic verification audit matrix.

<p align="center">
  <img src="docs/assets/aegis-harness.png" alt="Aegis Multi-Agent Harness Studio with Parallel Batch Launcher and ECharts Eval Matrix" width="100%" />
</p>

### 2. Issuer Credit Analytics & Lineage Drill-Down (`/issuers/[id]`)
Eight-period credit trajectory charts (ECharts: Gross/Net Leverage, Interest Coverage, Free Cash Flow) paired with a tabular-numeral metric matrix. Every single cell links directly to its immutable `calculation_id` and SEC/ESEF XBRL source facts.

<p align="center">
  <img src="docs/assets/aegis-issuer-metrics.png" alt="UPS 8-Period Credit Metrics and ECharts Trajectory" width="100%" />
</p>

### 3. Interactive LangGraph Topology & Custom Document RAG Studio (`/research/[runId]`, `/rag`)
Pan, zoom, and click any node in the live multi-agent DAG to inspect tool calls, model telemetry, and raw SSE payloads (in **Developer Mode**, `Cmd+Shift+D`), compare issuers side-by-side in the **Portfolio Manager Horizontal Peer Matrix**, or upload custom credit memos & covenants in `/rag` for 3-agent retrieval, risk extraction, and citation-grounded synthesis.

<p align="center">
  <img src="docs/assets/aegis-live-run.png" alt="Interactive LangGraph-style Multi-Agent DAG Canvas and Node Inspector" width="100%" />
</p>

<p align="center">
  <img src="docs/assets/aegis-rag.png" alt="Aegis Custom Document RAG and 3-Agent Synthesis Studio" width="100%" />
</p>

---

## Engineering Invariants

| Principle | Implementation |
| --- | --- |
| **Zero LLM-invented numbers** | Python owns all financial calculations (`Decimal`, `credit-metrics/1`). The UI renders every figure from `revision.calculations[id]`, never parsed from prose. |
| **Zero temporal leakage (`as-of`)** | Every fact is filtered by SEC acceptance / ESEF publication timestamp `≤ as_of`. Missing inputs stay `null` (`n/a`), never silently coerced to `0`. |
| **Fail-closed verification** | A 9-check deterministic verifier validates calculation IDs, recomputes ratios at `as_of`, checks filing availability, and enforces comparability disclosures before human review. |
| **Exact-revision approval** | `POST /v1/runs/{id}/approvals` requires an `Idempotency-Key` and exact `rev_<sha256>`. Stale revisions fail with `409 Conflict`. |
| **Strict runtime boundary** | Next.js is presentation-only; all API/model credentials stay server-side (`ADR-002`). Zero external CDN/font requests at build or run time. |
| **Accessibility & motion safety** | WCAG AA contrast on dark surfaces, keyboard focus traps on drawers, `Pause motion` control on 3D views, and automatic static SVG fallback under `prefers-reduced-motion`. |

---

## Quickstart

### Prerequisites
- **[uv](https://docs.astral.sh/uv/)** (manages Python 3.12 automatically)
- **Node 22** (`.nvmrc`) + **Corepack / pnpm 11**
- **Docker** or **Colima** (`brew install colima docker docker-compose && colima start`) for PostgreSQL 18 + pgvector

### 1. Setup & Database
```bash
cp .env.example .env
docker compose up -d --wait db
uv sync --frozen
uv run alembic upgrade head
corepack pnpm install --frozen-lockfile
```

### 2. Run in Live Gemini Mode (Multi-Agent)
Add your `AEGIS_GEMINI_API_KEY` to `.env`, then start the API, background worker, and web workbench:

```bash
# Terminal 1 — FastAPI backend
AEGIS_MODE=live AEGIS_GEMINI_MODEL=gemini-3.5-flash-lite \
  uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000

# Terminal 2 — Durable LangGraph multi-agent worker
AEGIS_MODE=live AEGIS_GEMINI_MODEL=gemini-3.5-flash-lite \
  uv run aegis worker

# Terminal 3 — Next.js institutional workbench (http://127.0.0.1:3000)
corepack pnpm --filter @aegis/web dev
```

> **Offline / Zero-Key Fixture Mode:** Omit `AEGIS_MODE=live` (defaults to `AEGIS_MODE=fixture`) to replay recorded runs with zero external network calls or API keys.

### 3. Run Verification Suite
```bash
# Python lint, formatting, strict mypy (107 files), unit tests, and web build
scripts/check.sh

# Full browser Playwright E2E suite (smoke + workbench + responsive snapshots)
scripts/check.sh --e2e
```

---

## Repository Structure

```text
├── src/aegis/
│   ├── analytics/       # Deterministic credit metrics kernel (credit-metrics/1)
│   ├── agents/          # Planner, parallel analyst, synthesis & repair prompts/schemas
│   ├── api/             # FastAPI routes, SSE event streaming, health/readiness
│   ├── contracts/       # Frozen Pydantic v2 API, report & EventEnvelope contracts
│   ├── data/            # SEC EDGAR & ESEF adapters, normalizer, as-of period engine
│   ├── harness/         # GeminiProvider (pacing + 429 model failover), recording, budgets
│   ├── orchestration/   # LangGraph multi-agent graph & deterministic verifier
│   ├── runs/            # Append-only run/event/revision/approval repository
│   └── worker/          # Leased background worker with heartbeats & fencing
├── apps/web/            # Next.js 16 + React 19 + Tailwind v4 + Three.js + ECharts UI
├── configs/             # Issuer universe, US-GAAP/IFRS concept mappings, model pacing
├── migrations/          # Alembic PostgreSQL 18 migrations (0001–0004)
├── docs/                # Architecture, ADRs, UI blueprint, harness spec, screenshots
└── tests/               # Unit, known-answer filing tests, Postgres integration & Playwright E2E
```

---

## Documentation & Governance
- **Architecture & ADRs:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/adr/](docs/adr/)
- **Agent Harness & UI Blueprints:** [docs/HARNESS.md](docs/HARNESS.md) · [docs/UI.md](docs/UI.md)
- **Progress & Acceptance Evidence:** [PROGRESS.md](PROGRESS.md) · [acceptance.json](acceptance.json) · [docs/LICENSES.md](docs/LICENSES.md)

---

<sub>Independent public-data portfolio project. Not affiliated with any employer. No investment advice. All synthetic or fixture datasets are explicitly labelled in the UI and API.</sub>
