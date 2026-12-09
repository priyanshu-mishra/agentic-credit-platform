<div align="center">

# AEGIS

### Deterministic Credit Research Kernel & Multi-Agent Institutional Workbench

[![Version](https://img.shields.io/badge/Version-v0.1.0-0A0B0D?style=for-the-badge&logoColor=2DD4BF)](pyproject.toml)
[![Python 3.12](https://img.shields.io/badge/Python-3.12-0A0B0D?style=for-the-badge&logo=python&logoColor=2DD4BF)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.165-0A0B0D?style=for-the-badge&logo=fastapi&logoColor=2DD4BF)](https://fastapi.tiangolo.com/)
[![LangGraph](https://img.shields.io/badge/LangGraph-1.3-0A0B0D?style=for-the-badge&logoColor=2DD4BF)](https://langchain-ai.github.io/langgraph/)
[![Gemini API](https://img.shields.io/badge/Gemini-3.5%20%2F%203.1%20%2F%204-0A0B0D?style=for-the-badge&logo=googlegemini&logoColor=2DD4BF)](https://ai.google.dev/)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-0A0B0D?style=for-the-badge&logo=nextdotjs&logoColor=E6E8EB)](https://nextjs.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGL-0A0B0D?style=for-the-badge&logo=threedotjs&logoColor=2DD4BF)](https://threejs.org/)
[![ECharts](https://img.shields.io/badge/ECharts-Analytics-0A0B0D?style=for-the-badge&logo=apacheecharts&logoColor=2DD4BF)](https://echarts.apache.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-0A0B0D?style=for-the-badge&logoColor=E6E8EB)](LICENSE)

**Point-in-time institutional credit research, orchestrated live, where LLMs never invent a single financial number.**

[**Live Documentation Site ↗**](https://priyanshu-mishra.github.io/agentic-credit-platform/)

[Platform Tour](#visual-platform-tour) · [Architecture](#system-architecture--5-stage-multi-agent-pipeline) · [v0.1.0 Status](#v010-status-matrix--honest-scope) · [API Reference](#rest--sse-api-reference) · [Quickstart](#quickstart)

</div>

---

## Executive Summary

**Aegis** is an independent, public-data institutional credit research platform that enforces a strict architectural separation between **deterministic quantitative computation** and **agentic research orchestration**:

- **Deterministic Financial Kernel (Python + PostgreSQL 18):** Ingests raw SEC EDGAR and ESEF XBRL filings, enforces point-in-time `as_of` visibility by acceptance/publication timestamp, computes credit ratios in exact `Decimal` arithmetic (`credit-metrics/1`), and persists content-addressed calculation & evidence lineage.
- **5-Stage Parallel Multi-Agent Runtime (LangGraph + Gemini API):** Decomposes peer credit comparisons into isolated per-issuer analyst lanes, synthesizes structured claims bound to immutable `calculation_id`s, runs a **9-check deterministic verifier** with bounded repair cycles, and gates publication behind an **exact-revision SHA-256 human approval contract**.
- **Institutional Research Workbench (Next.js 16 + Three.js + ECharts):** Dark-mode *Ink & Bone* terminal featuring interactive LangGraph DAG inspection, split-pane swarm harness & single-vs-multi-agent benchmarks, deterministic portfolio DV01/spread stress testing, 3-agent custom document RAG, live SEC EDGAR issuer discovery, and a global Developer Mode (`Cmd+Shift+D`).

---

## Visual Platform Tour

### 1. Overview & 5-Chapter Interactive Architecture (`/`)
An interactive Three.js 3D particle nebula and custom SVG architecture blueprints walk through the Aegis stack in 5 single-viewport chapters, from raw XBRL ingestion to deterministic verification and publication, with `Pause motion` controls and static SVG fallbacks for `prefers-reduced-motion`.

<p align="center">
  <img src="docs/assets/aegis-overview.png" alt="Aegis Overview: 5-Chapter 3D Particle Nebula and Custom SVG Blueprints" width="100%" />
  <br />
  <em>5-Chapter 3D Particle Nebula, custom architectural blueprints, and live workbench navigation.</em>
</p>

---

### 2. Live Multi-Agent Execution, DAG Inspector & PM Peer Matrix (`/research/[runId]`)
Track every LangGraph node in real time over append-only Server-Sent Events (`Last-Event-ID` resumable). Pan, zoom, and click any node to inspect tool calls, model failover telemetry, and raw SSE frames (`Cmd+Shift+D`), compare issuers side-by-side in the **Portfolio Manager Horizontal Peer Matrix**, drill down into filing evidence, and approve or reject exact `rev_<sha256>` revisions.

<p align="center">
  <img src="docs/assets/aegis-live-run.png" alt="Aegis Live Run: Interactive LangGraph DAG, Node Inspector, and PM Peer Matrix" width="100%" />
  <br />
  <em>Interactive LangGraph execution topology, per-node inspector, and Portfolio Manager peer comparison matrix.</em>
</p>

---

### 3. Split-Pane Swarm Harness & Paired Architecture Benchmarks (`/harness`)
Dispatch concurrent multi-agent research runs with institutional workflow presets and shared call/token/deadline guardrails, then evaluate **Single-Agent vs. Multi-Agent** architectures head-to-head on latency, token spend, verification pass rates, and claim accuracy.

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/aegis-harness.png" alt="Aegis Split-Pane Swarm Harness" width="100%" />
      <br />
      <p align="center"><em>Split-pane multi-agent swarm launcher, budget controls, and live telemetry.</em></p>
    </td>
    <td width="50%">
      <img src="docs/assets/aegis-benchmarks.png" alt="Aegis Paired Single vs Multi-Agent Benchmarks" width="100%" />
      <br />
      <p align="center"><em>Paired single-agent vs. multi-agent benchmark evaluation matrix.</em></p>
    </td>
  </tr>
</table>

---

### 4. Deterministic Portfolio Risk & Rate/Spread Stress Engine (`/portfolio`)
Compute bond-level and book-level **DV01**, **Modified Duration**, **CS01**, sector concentration, and instantaneous **parallel rate & credit-spread shock P&L** in Python `Decimal` math across a clearly labelled 12-bond `[SYNTHETIC PORTFOLIO]` book.

<p align="center">
  <img src="docs/assets/aegis-portfolio.png" alt="Aegis Deterministic Portfolio Risk and Rate/Spread Stress Engine" width="100%" />
  <br />
  <em>Deterministic portfolio risk analytics, rate/spread shock sliders, and bond-level P&L attribution.</em>
</p>

---

### 5. Custom Document RAG 3-Agent Studio (`/rag`)
Upload internal credit memos, indentures, or covenant summaries and run a 3-agent **Retrieval → Risk Extraction → Citation-Grounded Synthesis** pipeline with inline source chunk attribution.

<p align="center">
  <img src="docs/assets/aegis-rag.png" alt="Aegis Custom Document RAG 3-Agent Studio" width="100%" />
  <br />
  <em>3-agent custom document RAG studio with chunk-level citation inspection.</em>
</p>

---

### 6. Live SEC EDGAR Issuer Discovery (`/issuers`)
Search live SEC EDGAR tickers and CIKs directly from the workbench, inspect filing coverage across US-GAAP and IFRS issuers, and trigger deterministic ingestion into the credit kernel.

<p align="center">
  <img src="docs/assets/aegis-discovery.png" alt="Aegis Live SEC EDGAR Issuer Discovery" width="100%" />
  <br />
  <em>Live SEC EDGAR ticker/CIK discovery and deterministic issuer ingestion console.</em>
</p>

---

## System Architecture & 5-Stage Multi-Agent Pipeline

Aegis separates deterministic financial computation from LLM reasoning across five core subsystems backed by PostgreSQL 18, FastAPI, and a leased background worker (`aegis worker`).

```mermaid
flowchart TB
    subgraph Data["1. Deterministic Financial Kernel (Python Decimal)"]
        SEC["SEC EDGAR / ESEF XBRL\n(Raw Immutable Artifacts)"] --> NORM["Concept Normalizer &\nPoint-in-Time As-Of Filter"]
        NORM --> METRICS["credit-metrics/1 Engine\n(Content-Addressed calculation_id)"]
    end

    subgraph Pipeline["2. LangGraph 5-Stage Multi-Agent Pipeline (PostgresSaver)"]
        P["Stage 1: Planner\n(Decompose Peer Scope)"] --> A1["Stage 2: Parallel Analysts\n(Isolated Per-Issuer Lanes)"]
        A1 --> S["Stage 3: Synthesizer\n(Structured Claim Drafts)"]
        S --> V{"Stage 4: 9-Check\nDeterministic Verifier"}
        V -- "Hard failure (≤ 2 cycles)" --> R["Bounded Repair Agent"]
        R --> V
        V -- "Verified" --> G["Stage 5: Human Approval Gate\n(Exact SHA-256 rev_hash)"]
        G -- "Approve" --> PUB["Immutable Publication"]
        G -- "Reject + Reason" --> REJ["Rejected Revision"]
    end

    subgraph Aux["3. Analytical Studios"]
        PORT["Portfolio Stress Engine\n(DV01 · Duration · CS01 · Shocks)"]
        RAG["Document RAG Studio\n(Retriever · Risk · Synthesizer)"]
        EVAL["Paired Eval Benchmarks\n(Single vs. Multi-Agent)"]
    end

    METRICS <--> |"Policy-Gated Read Tools\n(as_of injected)"| A1
    METRICS <--> |"Recompute & Lineage Check"| V
    Pipeline --> |"Append-Only SSE\n(Last-Event-ID)"| UI["Next.js 16 Workbench\n(Ink & Bone Terminal)"]
    Aux --> UI
```

### How the Subsystems Fit Together
1. **Deterministic Financial Kernel (`src/aegis/data`, `src/aegis/analytics`):** Every raw SEC/ESEF filing is archived verbatim. Facts are filtered strictly by filing acceptance/publication timestamp `≤ as_of` (zero temporal leakage). Missing inputs remain `null` (`n/a`) and are never coerced to zero. Every computed ratio is stored with a deterministic SHA-256 `calculation_id` linking back to exact XBRL facts.
2. **LangGraph Parallel Specialists (`src/aegis/orchestration`, `src/aegis/agents`):** A leased worker (`aegis worker`) executes the checkpointed `PostgresSaver` graph. The Planner fans out parallel per-issuer analyst lanes via LangGraph `Send`. Tool calls pass through a strict policy gate (role allowlist, `extra="forbid"`, injected `as_of`, issuer scope enforcement, max 4 calls/turn).
3. **Gemini Harness (`src/aegis/harness`):** Supports `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, and `gemini-4-hydrogen` via `google-genai` with per-model RPM pacing (`configs/models.yaml`), thought-signature round-tripping, strict JSON-schema outputs, opt-in disclosed `429 RESOURCE_EXHAUSTED` failover (`AEGIS_MODEL_FAILOVER=off` by default, set `disclosed` to enable `AEGIS_GEMINI_FALLBACK_MODELS`), and canonical SHA-256 request recording/replay for offline fixture runs.
4. **9-Check Deterministic Verifier & Repair:** Before any draft reaches human review, Python deterministically verifies every claim: calculation existence & issuer/metric/period scope, exact recomputation at `as_of`, evidence timestamp availability, issuer-to-figure attribution with currency & precision checks, zero ungrounded figures in summary/assumptions, zero post-`as_of` dates or number words, comparison period basis, and mandatory comparability disclosures. Hard failures trigger up to 2 bounded repair cycles.
5. **Document RAG & Portfolio Stress Studios (`src/aegis/retrieval/rag.py`, `src/aegis/analytics/portfolio.py`):** Run alongside the core credit kernel via FastAPI, providing deterministic bond-level rate/spread shock analytics in Python `Decimal` (with USD and EUR totals kept separate) and a 3-agent document RAG workflow with positive-score chunk citations and explicit verification disclosures.

---

## `v0.1.0` Status Matrix (Honest Scope)

Aegis is actively engineered with explicit acceptance criteria and transparent reporting of what is verified versus what remains in progress.

### Working & Verified (`v0.1.0`)

| Capability | Verification & Notes |
| --- | --- |
| **SEC / ESEF Credit Kernel** | `UPS`, `VOD`, and `CMCSA` have complete **8/8 period** point-in-time coverage; **301 unit tests** + **10/10 Playwright E2E** tests passing (`360` total pytest cases including PostgreSQL integration tests). |
| **Durable LangGraph Runs & SSE** | Checkpointed `PostgresSaver` multi-agent state machine, leased worker with heartbeat/fencing, and resumable append-only SSE (`Last-Event-ID` + sequence deduplication). |
| **Gemini Harness & Opt-In Failover** | Per-model RPM pacing and opt-in disclosed `429` failover (`AEGIS_MODEL_FAILOVER=off` by default); every span records the exact answering model. |
| **9-Check Deterministic Verifier + Repair** | Recomputes every ratio at `as_of`, validates evidence cutoffs & attribution, enforces comparability disclosures, and runs ≤ 2 bounded repair cycles on hard failures. |
| **Exact-Revision Approval Gate** | `POST /v1/runs/{id}/approvals` requires `Idempotency-Key` and exact `rev_<sha256>`; stale revisions fail closed with `409 Conflict`. |
| **Portfolio Risk & Stress Engine (`/portfolio`)** | Deterministic Python `Decimal` DV01, Modified Duration, and parallel rate/spread shock P&L across 12 synthetic credit positions with USD and EUR currency totals separated. |
| **Custom Document RAG (`/rag`)** | 3-agent Retrieval → Risk Extraction → Citation-Grounded Synthesis studio with positive-score chunk filtering, honest `extractive_fallback` status, and unverified live-prose disclosure. |
| **Paired Architecture Benchmarks (`/harness`)** | Benchmark UI and comparison telemetry currently backed by explicitly flagged **`PLACEHOLDER SIMULATION`** trials (`simulated=true`) until live paired graph runs are wired in Phase 1. |
| **SEC EDGAR Directory & Preview (`/issuers`)** | Live ticker/CIK search against SEC EDGAR plus on-demand SEC submissions/companyfacts fetch preview (`status="previewed"`; database persistence planned for Phase 1). |
| **Global Developer Mode (`Cmd+Shift+D`)** | Toggles raw SSE frames, `calculation_id` / `revision_hash` metadata, and model telemetry overlays across the workbench. |

### Known Limitations & Not Yet Built (Current Scope)

| Area | Current Limitation / Planned Milestone |
| --- | --- |
| **Issuer XBRL Mapping Gaps** | `VZ` and `FDX` are ingested into the fact store but currently have **`0/8` complete periods** due to unmapped XBRL concept variants (tracked for the M2a known-answer pass). |
| **Pending Raw Filings** | `ATT`, `DHL`, and `DTE` raw SEC/ESEF filings have not yet been ingested into the local corpus. |
| **Synthetic Portfolio Book** | `/portfolio` operates on a clearly labelled 12-bond **`[SYNTHETIC PORTFOLIO]`** book rather than live market pricing or custodian feeds. |
| **In-Memory RAG Store** | `/rag` currently uses an in-memory store pre-seeded with 3 **`[SYNTHETIC SAMPLE]`** credit notes. Persistent `pgvector` indexing is planned for **M3/M8**. |
| **Authentication & RBAC** | No multi-user authentication or RBAC yet; approval decisions currently record `reviewer="owner"`. |
| **Model Cost Accounting** | Per-token pricing in `configs/models.yaml` is intentionally `null` (reported as `cost unknown`) until verified against official provider pricing URLs. |
| **Process-Local Locks** | Client-side RPM pacing and fixture recording locks are per-process only (not distributed across multi-worker deployments). |

---

## REST & SSE API Reference

All endpoints are served by the FastAPI application (`src/aegis/api/app.py`) with `X-Request-ID` propagation and structured `ErrorResponse` envelopes.

| Domain | Method & Path | Description |
| --- | --- | --- |
| **Health** | `GET /healthz` | Liveness probe (never touches the database); reports version and mode. |
| | `GET /readyz` | Readiness probe verifying PostgreSQL connectivity (`503` if unavailable). |
| **Credit Kernel** | `GET /v1/issuers` | List configured issuers with accounting standard, currency, and identifiers. |
| | `GET /v1/issuers/{issuer_id}/metrics` | Compute/retrieve point-in-time `as_of` credit metrics (`credit-metrics/1`) with `calculation_id`s. |
| | `GET /v1/calculations/{calculation_id}` | Retrieve an immutable calculation record, formula, inputs, and evidence links. |
| | `GET /v1/evidence/{evidence_id}` | Inspect raw filing evidence provenance, XBRL tag, acceptance timestamp, and source URL. |
| | `GET /v1/coverage` | Point-in-time period completeness report across the issuer universe. |
| **Multi-Agent Runs** | `POST /v1/runs` | Enqueue a durable multi-agent research run (`202 Accepted`, supports `Idempotency-Key`). |
| | `GET /v1/runs` | List recent research runs (`limit` up to 200). |
| | `GET /v1/runs/{run_id}` | Fetch full run status, budget ledger, latest revision, and approval history. |
| | `GET /v1/runs/{run_id}/events` | Resumable **SSE** stream of append-only `EventEnvelope` frames (`Last-Event-ID` supported). |
| | `POST /v1/runs/{run_id}/approvals` | Approve or reject an exact `rev_<sha256>` (`Idempotency-Key` required; `409` on stale hash). |
| | `POST /v1/runs/{run_id}/cancel` | Request cooperative cancellation of an active run (`202 Accepted`). |
| | `GET /v1/reports/{revision_hash}` | Fetch an immutable `ReportRevision` by its SHA-256 `rev_<64-hex>` hash. |
| **Portfolio Risk** | `GET /v1/portfolio` | Baseline (`0 bps` shock) risk metrics for the 12-bond `[SYNTHETIC PORTFOLIO]` book. |
| | `POST /v1/portfolio/stress` | Apply deterministic rate & credit-spread shocks and return stressed DV01, duration, and P&L. |
| **Document RAG** | `GET /v1/rag/documents` | List documents in the RAG studio (pre-seeded with 3 `[SYNTHETIC SAMPLE]` notes). |
| | `POST /v1/rag/documents` | Upload and chunk a custom credit memo, indenture, or covenant document (`201 Created`). |
| | `DELETE /v1/rag/documents/{doc_id}` | Remove a document from the RAG store. |
| | `POST /v1/rag/query` | Execute the 3-agent Retrieval → Risk Extraction → Citation-Grounded Synthesis workflow. |
| **Evals** | `GET /v1/evals/benchmarks` | List recorded paired Single-Agent vs. Multi-Agent benchmark results. |
| | `POST /v1/evals/benchmarks` | Run and record a new paired architecture benchmark trial (`201 Created`). |
| **Discovery** | `GET /v1/discovery/search` | Search live SEC EDGAR issuers by ticker, company name, or CIK. |
| | `POST /v1/discovery/ingest` | Ingest a discovered SEC EDGAR issuer's XBRL company facts into the kernel. |

---

## Quickstart

### Prerequisites
- **[uv](https://docs.astral.sh/uv/)** (automatically provisions Python 3.12)
- **Node 22** (`.nvmrc`) + **Corepack / pnpm 11**
- **Docker** or **Colima** (`brew install colima docker docker-compose && colima start`) for PostgreSQL 18 + pgvector

### 1. Bootstrap Environment & Database
```bash
cp .env.example .env
docker compose up -d --wait db
uv sync --frozen
uv run alembic upgrade head
corepack pnpm install --frozen-lockfile
```

### 2. Run in Offline Fixture Mode (Zero API Keys)
By default, `AEGIS_MODE=fixture` replays recorded deterministic runs with zero external network calls or LLM credentials:

```bash
# Terminal 1: FastAPI backend (http://127.0.0.1:8000)
uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000

# Terminal 2: Durable LangGraph worker
uv run aegis worker

# Terminal 3: Next.js 16 institutional workbench (http://127.0.0.1:3000)
corepack pnpm --filter @aegis/web dev
```

### 3. Run in Live Gemini Mode (Multi-Agent)
Set `AEGIS_GEMINI_API_KEY` in `.env` (failover is off by default; set `AEGIS_MODEL_FAILOVER=disclosed` to opt into `AEGIS_GEMINI_FALLBACK_MODELS`), then launch with `AEGIS_MODE=live`:

```bash
# Terminal 1: FastAPI backend (live mode)
AEGIS_MODE=live AEGIS_GEMINI_MODEL=gemini-3.5-flash-lite \
  uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000

# Terminal 2: Durable LangGraph worker (live mode + automatic fixture recording)
AEGIS_MODE=live AEGIS_GEMINI_MODEL=gemini-3.5-flash-lite \
  uv run aegis worker

# Terminal 3: Next.js 16 workbench (http://127.0.0.1:3000)
corepack pnpm --filter @aegis/web dev
```

> Recorded flash-lite fixtures live in `data/model-fixtures/demo-flash-lite.json` (keyed by canonical request SHA-256) so recorded runs can be replayed deterministically in fixture mode.

---

## Verification Suite

```bash
# Full static & unit gate: ruff lint/format, strict mypy, pytest unit suite, and Next.js build
scripts/check.sh

# Full-stack Playwright E2E suite (real API + worker + browser assertions across workbench routes)
scripts/check.sh --e2e

# Run pytest including PostgreSQL integration tests
AEGIS_TEST_DATABASE_URL="postgresql+psycopg://aegis:aegis@127.0.0.1:5432/aegis_test" \
  uv run pytest -q
```

---

## Repository Structure

```text
├── src/aegis/
│   ├── analytics/       # Deterministic credit metrics kernel (Decimal, credit-metrics/1)
│   ├── agents/          # Planner, parallel analyst, synthesis & repair prompts/schemas
│   ├── api/             # FastAPI app factory, REST routes, SSE event streaming, health/readiness
│   ├── contracts/       # Frozen Pydantic v2 API, report, portfolio, RAG & EventEnvelope models
│   ├── data/            # SEC EDGAR & ESEF adapters, XBRL normalizer, as-of period engine
│   ├── harness/         # GeminiProvider (RPM pacing + 429 failover), recording, budget ledger
│   ├── orchestration/   # LangGraph 5-stage graph, policy-gated tools & 9-check verifier
│   ├── portfolio/       # Deterministic bond DV01, modified duration, CS01 & shock stress engine
│   ├── rag/             # In-memory document chunker & 3-agent citation-grounded RAG workflow
│   ├── runs/            # Append-only run, event, revision, approval & publication repository
│   └── worker/          # Leased background worker with heartbeats & fencing epochs
├── apps/web/            # Next.js 16 + React 19 + Tailwind v4 + Three.js + ECharts workbench
├── configs/             # Issuer universe, US-GAAP/IFRS concept mappings, model pacing config
├── migrations/          # Alembic PostgreSQL 18 migrations (0001–0004)
├── docs/                # Architecture, ADRs, harness spec, UI blueprints & Ink & Bone screenshots
└── tests/               # Unit, known-answer filing tests, Postgres integration & Playwright E2E
```

---

## Governance & Documentation

- **Live Documentation Site:** [priyanshu-mishra.github.io/agentic-credit-platform](https://priyanshu-mishra.github.io/agentic-credit-platform/)
- **Architecture & Decisions:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/adr/](docs/adr/)
- **Agent Harness & UI Blueprints:** [docs/HARNESS.md](docs/HARNESS.md) · [docs/UI.md](docs/UI.md)
- **Progress, Acceptance & Licensing:** [PROGRESS.md](PROGRESS.md) · [acceptance.json](acceptance.json) · [docs/LICENSES.md](docs/LICENSES.md) · [LICENSE](LICENSE)

---

<sub>Independent public-data portfolio project. Not affiliated with any employer. No investment advice. All synthetic or fixture datasets (`[SYNTHETIC PORTFOLIO]`, `[SYNTHETIC SAMPLE]`, `scripted` fixtures) are explicitly labelled in both the API and UI.</sub>
