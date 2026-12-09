# Aegis

> **Can an AI multi-agent system write an institutional credit memo without inventing a single financial number?** We built Aegis to separate parallel AI reasoning from deterministic Python arithmetic, then wrapped it in a live full-stack workbench.

**[Open the live interactive site](https://priyanshu-mishra.github.io/agentic-credit-platform/)** · **[How it works](#aegis-in-60-seconds)** · **[Multi-agent orchestration](#how-the-multi-agent-system-works)** · **[Honest v0.1.0 status](#honest-status-what-works-and-what-does-not-yet)** · **[Run it locally](#run-it-locally)**

[![Aegis Overview: 5-Chapter Interactive Architecture and Live Workbench](docs/assets/aegis-overview.png)](https://priyanshu-mishra.github.io/agentic-credit-platform/)
*Click the screenshot to open the live interactive documentation site, or scroll down to inspect the architecture, multi-agent runtime, and local setup.*

> **Data & integrity note (read first):** Aegis separates real regulatory filings from demo sandboxes and labels every boundary in both the API and UI. Core credit metrics for `UPS`, `VOD`, and `CMCSA` are computed from real **SEC EDGAR** and **ESEF XBRL** filings. The `/portfolio` stress engine runs on an explicitly labelled 12-bond **`[SYNTHETIC PORTFOLIO]`** book, `/rag` pre-seeds 3 **`[SYNTHETIC SAMPLE]`** credit notes in memory, and `/harness` paired benchmarks are explicitly flagged **`PLACEHOLDER SIMULATION`** (`simulated=true`) until live paired graph runs are wired.

---

## Aegis in 60 seconds

**What corporate credit research is.** When a bank or asset manager lends money to a company like UPS, Vodafone, or Comcast, analysts read the company's audited public filings (10-K, 10-Q, 20-F) to answer a basic question: *can this borrower comfortably service its debt?* They compute standard ratios such as gross leverage (total debt divided by EBITDA) and interest coverage, compare peer companies side by side, and write a credit memo for a portfolio manager to sign off on.

**Why standard LLMs fail at it.** Out-of-the-box language models are strong at summarizing text and terrible at regulated arithmetic. Left to their own devices, they round or hallucinate ratios in prose, mix numbers from different reporting dates, ignore accounting differences between US-GAAP and IFRS, and produce memos that an auditor cannot trace back to a single official filing line item.

**How Aegis fixes it.** Aegis splits the job into two layers that never blur together:

1. **Deterministic Python arithmetic (`Decimal`):** Raw SEC EDGAR and ESEF XBRL filings are archived verbatim and filtered strictly by filing acceptance timestamp (`<= as_of`, preventing look-ahead bias). Every financial ratio is computed in Python `Decimal` math and stamped with a content-addressed SHA-256 `calculation_id` linked back to its exact XBRL evidence (`evidence_id`). Missing data stays `null` (`n/a`) and is never coerced to zero.
2. **Parallel multi-agent orchestration (LangGraph + Gemini):** Isolated specialist agents analyze each company concurrently using policy-gated read tools, synthesize a structured peer memo bound to `calculation_id`s, and pass the draft through a **9-check deterministic verifier** (with up to 2 bounded repair cycles) before pausing at an **exact-revision SHA-256 human approval gate**.

---

## How the multi-agent system works

Aegis runs a durable, checkpointed 5-stage LangGraph state machine (`PostgresSaver`) executed by a leased background worker (`aegis worker`) and streamed live to the browser over resumable Server-Sent Events (`Last-Event-ID`).

```mermaid
flowchart TB
    subgraph Kernel["1. Deterministic Financial Kernel (Python Decimal)"]
        SEC["SEC EDGAR / ESEF XBRL\n(Raw Immutable Filings)"] --> PIT["Concept Normalizer &\nPoint-in-Time As-Of Filter"]
        PIT --> CALC["credit-metrics/1 Engine\n(Content-Addressed calc_id)"]
    end

    subgraph Agents["2. LangGraph 5-Stage Parallel Runtime (PostgresSaver)"]
        PLAN["Stage 1: Planner\n(Decompose Peer Scope)"] --> FAN["Stage 2: Parallel Analysts\n(Isolated Per-Issuer Lanes via Send)"]
        FAN --> SYN["Stage 3: Synthesizer\n(Structured Claims Bound to calc_id)"]
        SYN --> VER{"Stage 4: 9-Check\nDeterministic Verifier"}
        VER -- "Hard failure (<= 2 cycles)" --> REP["Bounded Repair Agent"]
        REP --> VER
        VER -- "All checks pass" --> GATE["Stage 5: Human Approval Gate\n(Exact SHA-256 rev_hash)"]
        GATE -- "Approve" --> PUB["Immutable Publication"]
        GATE -- "Reject + Reason" --> REJ["Rejected Revision"]
    end

    subgraph Studios["3. Analytical Studios"]
        PORT["Portfolio Stress Engine\n(DV01 · Duration · CS01 · Shocks)"]
        RAG["Document RAG Studio\n(Retriever · Risk · Synthesizer)"]
        EVAL["Paired Eval Benchmarks\n(Placeholder Simulation)"]
    end

    CALC <--> |"Policy-Gated Tools\n(as_of injected, max 4/turn)"| FAN
    CALC <--> |"Independent Recompute\n& Lineage Check"| VER
    Agents --> |"Append-Only SSE\n(Last-Event-ID)"| UI["Next.js 16 Workbench"]
    Studios --> UI
```

### Stage-by-stage walkthrough

1. **Stage 1: Planner (`src/aegis/agents/planner.py`)**
   Inspects the user's credit question, resolves the target issuer universe and `as_of` cutoff date, and emits a structured peer research plan with explicit accounting-standard context (US-GAAP vs. IFRS).
2. **Stage 2: Isolated Parallel Analysts (`LangGraph Send` fan-out)**
   Fans out one specialist analyst lane per issuer (`UPS`, `VOD`, `CMCSA`) concurrently. Each analyst can only call policy-gated read tools scoped to its own issuer: the runtime enforces a role allowlist, `extra="forbid"` schemas, injected `as_of` timestamps, and a hard cap of 4 tool calls per turn. No analyst can see post-cutoff filings or cross-contaminate another issuer's numbers.
3. **Stage 3: Peer Synthesizer**
   Collects all per-issuer analyst outputs and writes a structured credit memo where every quantitative claim references an immutable `calculation_id` and supporting `evidence_id`s.
4. **Stage 4: 9-Check Deterministic Verifier & Bounded Repair (`src/aegis/orchestration/verifier.py`)**
   Before any human sees the draft, pure Python verifies every claim independently:
   - Calculation existence plus issuer, metric, and period scope match.
   - Exact `Decimal` recomputation at `as_of` matches the claimed figure.
   - Evidence filing acceptance timestamps are strictly `<= as_of`.
   - Issuer-to-figure attribution, currency, and precision checks pass.
   - Zero ungrounded numbers appear in executive summaries or assumptions.
   - Zero post-`as_of` dates or ungrounded number words slip into prose.
   - Comparison period basis and US-GAAP vs. IFRS comparability disclosures are present.
   Hard failures route to a **Bounded Repair Agent** (maximum 2 repair cycles) with structured diagnostics; if a draft still fails, the run halts cleanly rather than publishing bad math.
5. **Stage 5: Exact-Revision Human Approval Gate**
   Verified drafts pause in `WAITING_APPROVAL` bound to an exact content-addressed hash (`rev_<sha256>`). Submitting an approval via `POST /v1/runs/{run_id}/approvals` requires an `Idempotency-Key` and the exact `revision_hash`; stale revisions fail closed with `409 Conflict`.

### Gemini harness, rate-limit failover, and circuit breaker

The model harness (`src/aegis/harness/gemini.py`) supports `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, and `gemini-4-hydrogen` via `google-genai` with per-model RPM pacing (`configs/models.yaml`), strict JSON-schema outputs, and thought-signature round-tripping:

- **Default fail-closed behavior (`AEGIS_MODEL_FAILOVER=off`):** By default, Aegis never silently swaps models behind your back.
- **Opt-in disclosed failover (`AEGIS_MODEL_FAILOVER=disclosed`):** When enabled with `AEGIS_GEMINI_FALLBACK_MODELS`, transient `429 RESOURCE_EXHAUSTED` or `503 UNAVAILABLE` responses trip a **30-second per-model cooldown circuit breaker** and route the call to the next fallback model. Every span, SSE event, and budget record explicitly discloses the answering model and failover reason.
- **Deterministic offline replay:** Every live call can be recorded by canonical request SHA-256 into `data/model-fixtures/demo-flash-lite.json` so anyone can replay full multi-agent runs offline with zero API keys.

---

## Platform Workspaces

### 1. Live Multi-Agent Execution, DAG Inspector & Peer Matrix (`/research/[runId]`)
Watch LangGraph nodes execute in real time over append-only SSE (`Last-Event-ID` resumable). Pan, zoom, and click any node to inspect tool calls, model failover telemetry, and raw SSE frames (`Cmd+Shift+D`), compare issuers side by side in the Portfolio Manager Peer Matrix, drill down to SEC filing evidence, and approve or reject exact `rev_<sha256>` revisions.

![Aegis Live Run: Interactive LangGraph DAG, Node Inspector, and PM Peer Matrix](docs/assets/aegis-live-run.png)
*Interactive LangGraph execution topology, per-node inspector, and Portfolio Manager horizontal peer matrix.*

### 2. Split-Pane Swarm Harness & Paired Benchmarks (`/harness`)
Dispatch concurrent multi-agent runs with shared call/token/deadline budgets, and inspect the paired **Single-Agent vs. Multi-Agent** evaluation dashboard (currently backed by explicitly labelled `PLACEHOLDER SIMULATION` trials until live paired graph runs are wired).

<table>
  <tr>
    <td width="50%">
      <img src="docs/assets/aegis-harness.png" alt="Aegis Split-Pane Swarm Harness" width="100%" />
      <br />
      <p align="center"><em>Split-pane swarm launcher, budget controls, and live topology preview.</em></p>
    </td>
    <td width="50%">
      <img src="docs/assets/aegis-benchmarks.png" alt="Aegis Paired Single vs Multi-Agent Benchmarks" width="100%" />
      <br />
      <p align="center"><em>Paired benchmark dashboard (currently flagged PLACEHOLDER SIMULATION).</em></p>
    </td>
  </tr>
</table>

### 3. Deterministic Portfolio Risk & Rate/Spread Stress Engine (`/portfolio`)
Compute bond-level and book-level **DV01**, **Modified Duration**, **CS01**, and instantaneous **parallel rate and credit-spread shock P&L** in Python `Decimal` math across a clearly labelled 12-bond `[SYNTHETIC PORTFOLIO]` book, keeping USD and EUR totals separate.

![Aegis Deterministic Portfolio Risk and Rate/Spread Stress Engine](docs/assets/aegis-portfolio.png)
*Deterministic Python Decimal DV01, duration, and parallel rate/spread shock P&L across 12 synthetic positions.*

### 4. Custom Document RAG 3-Agent Studio (`/rag`)
Upload internal credit memos, indentures, or covenant summaries (pre-seeded with 3 `[SYNTHETIC SAMPLE]` notes in memory) and run a 3-agent **Retrieval -> Risk Extraction -> Citation-Grounded Synthesis** pipeline with positive-score chunk citations and honest fallback disclosures.

![Aegis Custom Document RAG 3-Agent Studio](docs/assets/aegis-rag.png)
*3-agent custom document RAG studio with chunk-level citation inspection.*

### 5. Live SEC EDGAR Issuer Discovery (`/issuers`)
Search live SEC EDGAR tickers and CIKs directly from the workbench, inspect US-GAAP and IFRS period coverage, and preview on-demand SEC submissions and companyfacts payloads.

![Aegis Live SEC EDGAR Issuer Discovery](docs/assets/aegis-discovery.png)
*Live SEC EDGAR ticker/CIK search and issuer coverage console.*

---

## Honest status: what works and what does not yet

Aegis v0.1.0 is engineered with explicit acceptance criteria and a strict policy of reporting what is verified right now alongside what is still incomplete.

**Current automated test suite:** **305 Python unit tests** + **59 PostgreSQL integration tests** (**364 total pytest cases**) + **10/10 Playwright E2E browser tests** passing.

### Working and verified in `v0.1.0`

| Area | Status & Evidence |
| --- | --- |
| **SEC / ESEF Credit Kernel** | `UPS`, `VOD`, and `CMCSA` have complete **8/8 period** point-in-time coverage in Python `Decimal` with content-addressed `calculation_id` and `evidence_id` drill-down. |
| **Durable LangGraph Runtime & SSE** | Checkpointed `PostgresSaver` 5-stage graph, leased worker with heartbeats/fencing, and resumable append-only SSE (`Last-Event-ID` + sequence deduplication). |
| **Gemini Harness & Circuit Breaker** | Per-model RPM pacing, opt-in disclosed `429`/`503` failover with 30-second cooldown (`AEGIS_MODEL_FAILOVER=off` by default), and canonical SHA-256 fixture replay. |
| **9-Check Deterministic Verifier + Repair** | Independently recomputes ratios at `as_of`, checks filing cutoffs, attribution, and comparability disclosures, and runs up to 2 bounded repair cycles on hard failures. |
| **Exact-Revision Approval Gate** | `POST /v1/runs/{id}/approvals` requires `Idempotency-Key` and exact `rev_<sha256>`; stale revisions fail closed with `409 Conflict`. |
| **Portfolio Stress Engine (`/portfolio`)** | Deterministic Python `Decimal` DV01, modified duration, and full-revaluation rate/spread shocks with USD and EUR totals kept separate. |
| **Custom Document RAG (`/rag`)** | 3-agent Retrieval -> Risk Extraction -> Grounded Synthesis workflow with positive-score chunk filtering and explicit `extractive_fallback` / live-prose verification labels. |
| **Global Developer Mode (`Cmd+Shift+D`)** | Toggles raw SSE frames, `calculation_id` / `revision_hash` metadata, and model failover telemetry across the workbench. |

### Known limitations and not yet built

| Area | Current Limitation |
| --- | --- |
| **Issuer XBRL Mapping Gaps** | `VZ` and `FDX` are ingested into the fact store but currently have **0/8 complete periods** due to unmapped XBRL concept variants. `ATT`, `DHL`, and `DTE` raw filings are not yet ingested. |
| **Placeholder Benchmarks (`/harness`)** | Paired Single-Agent vs. Multi-Agent benchmarks are currently backed by explicitly flagged **`PLACEHOLDER SIMULATION`** trials (`simulated=true`) until live paired graph runs are wired. |
| **Synthetic Portfolio & In-Memory RAG** | `/portfolio` uses a labelled 12-bond `[SYNTHETIC PORTFOLIO]` book (no live custodian/pricing feed). `/rag` uses an in-memory store with 3 `[SYNTHETIC SAMPLE]` notes; persistent `pgvector` indexing is planned. |
| **SEC Discovery Preview (`/issuers`)** | Live SEC EDGAR search and fetch currently return `status="previewed"` without persisting new issuers into PostgreSQL yet. |
| **Auth, Cost Accounting & Locks** | Single-reviewer local mode (`reviewer="owner"`, no RBAC/SSO). Model prices in `configs/models.yaml` are `null` (`cost unknown`) until verified against provider pricing. RPM pacing locks are process-local. |

---

## Run it locally

### Prerequisites
- **[uv](https://docs.astral.sh/uv/)** (provisions Python 3.12 automatically)
- **Node 22** (`.nvmrc`) + **Corepack / pnpm 11**
- **Docker** or **Colima** (`brew install colima docker docker-compose && colima start`) for PostgreSQL 18 + pgvector

### 1. Bootstrap environment and database

```bash
cp .env.example .env
docker compose up -d --wait db
uv sync --frozen
uv run alembic upgrade head
corepack pnpm install --frozen-lockfile
```

### 2. Offline fixture mode (zero API keys)

`AEGIS_MODE=fixture` is the default. It replays recorded deterministic runs from `data/model-fixtures/demo-flash-lite.json` (keyed by canonical request SHA-256) with zero external network calls:

```bash
# Terminal 1: FastAPI backend (http://127.0.0.1:8000)
uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000

# Terminal 2: Durable LangGraph worker
uv run aegis worker

# Terminal 3: Next.js 16 workbench (http://127.0.0.1:3000)
corepack pnpm --filter @aegis/web dev
```

### 3. Live Gemini mode (with opt-in disclosed failover)

Add `AEGIS_GEMINI_API_KEY` to `.env`, then launch with `AEGIS_MODE=live`. Failover is `off` by default; pass `AEGIS_MODEL_FAILOVER=disclosed` to opt into `429`/`503` fallback with the 30-second cooldown circuit breaker:

```bash
# Terminal 1: FastAPI backend (live mode)
AEGIS_MODE=live AEGIS_GEMINI_MODEL=gemini-3.5-flash-lite \
  AEGIS_MODEL_FAILOVER=disclosed \
  uv run uvicorn aegis.api.app:create_app --factory --host 127.0.0.1 --port 8000

# Terminal 2: Durable LangGraph worker (live mode + automatic fixture recording)
AEGIS_MODE=live AEGIS_GEMINI_MODEL=gemini-3.5-flash-lite \
  AEGIS_MODEL_FAILOVER=disclosed \
  uv run aegis worker

# Terminal 3: Next.js 16 workbench (http://127.0.0.1:3000)
corepack pnpm --filter @aegis/web dev
```

### 4. Verification suite

```bash
# Full static & unit gate: ruff lint/format, strict mypy, 305 unit tests, Next.js build
scripts/check.sh

# Full-stack Playwright E2E suite (10/10 browser tests against real API + worker)
scripts/check.sh --e2e

# Full pytest suite including 59 PostgreSQL integration tests (364 total cases)
AEGIS_TEST_DATABASE_URL="postgresql+psycopg://aegis:aegis@127.0.0.1:5432/aegis_test" \
  uv run pytest -q
```

---

## Documentation and repository map

- **Live Documentation Site:** [priyanshu-mishra.github.io/agentic-credit-platform](https://priyanshu-mishra.github.io/agentic-credit-platform/)
- **Architecture & Decisions:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [docs/adr/](docs/adr/)
- **Agent Harness & UI Blueprints:** [docs/HARNESS.md](docs/HARNESS.md) · [docs/UI.md](docs/UI.md)
- **Progress, Acceptance & Licensing:** [PROGRESS.md](PROGRESS.md) · [acceptance.json](acceptance.json) · [docs/LICENSES.md](docs/LICENSES.md) · [LICENSE](LICENSE)

```text
├── src/aegis/
│   ├── analytics/       # Deterministic credit metrics kernel (Decimal, credit-metrics/1) & portfolio math
│   ├── agents/          # Planner, parallel analyst, synthesis & repair prompts/schemas
│   ├── api/             # FastAPI app factory, REST routes, SSE event streaming, health/readiness
│   ├── contracts/       # Frozen Pydantic v2 API, report, portfolio, RAG & EventEnvelope models
│   ├── data/            # SEC EDGAR & ESEF adapters, XBRL normalizer, as-of period engine
│   ├── harness/         # GeminiProvider (RPM pacing + 429/503 circuit breaker), fixture recording
│   ├── orchestration/   # LangGraph 5-stage graph, policy-gated tools & 9-check verifier
│   ├── retrieval/       # Document chunker & 3-agent citation-grounded RAG workflow
│   ├── runs/            # Append-only run, event, revision, approval & publication repository
│   └── worker/          # Leased background worker with heartbeats & fencing epochs
├── apps/web/            # Next.js 16 + React 19 + Tailwind v4 + Three.js + ECharts workbench
├── configs/             # Issuer universe, US-GAAP/IFRS concept mappings, model pacing config
├── data/model-fixtures/ # Recorded canonical SHA-256 fixtures (demo-flash-lite.json)
├── migrations/          # Alembic PostgreSQL 18 migrations
└── tests/               # 305 unit tests, 59 Postgres integration tests & 10 Playwright E2E tests
```

---

<sub>Independent public-data portfolio project. Not affiliated with any employer. No investment advice. All synthetic or placeholder datasets (`[SYNTHETIC PORTFOLIO]`, `[SYNTHETIC SAMPLE]`, `PLACEHOLDER SIMULATION`, and `scripted` fixtures) are explicitly labelled in both the API and UI.</sub>
