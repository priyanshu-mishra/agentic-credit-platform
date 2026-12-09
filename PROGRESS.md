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

## 2026-12-08: M1 financial kernel (complete: all M1 acceptance items verified)

### Changes (uncommitted)
- SEC source adapter (`data/sources/sec.py`), content-addressed raw store (`data/raw_store.py`) and `aegis ingest sec` (owner-run; needs `AEGIS_SEC_USER_AGENT` in `.env`).
- Migration `0002_financial_kernel`: issuer, source_artifact, filing, financial_fact, evidence, snapshot, calculation; immutability triggers. Repository and idempotent loader (`aegis load`).
- Normalizer (`data/normalize.py`), as-of selection, fiscal calendar, YTD/LTM derivation (`data/periods.py`), credit metrics `credit-metrics/1` (`analytics/credit.py`), pipeline (`analytics/pipeline.py`).
- API: `GET /v1/issuers`, `/v1/issuers/{id}/metrics?as_of=`, `/v1/calculations/{id}`, `/v1/evidence/{id}`. CLI: `aegis {ingest,load,metrics,explain}`.
- Configs: `configs/issuers.yaml` (UPS, VOD), concept mappings for us-gaap and ifrs-full.
- ADR-003 (Postgres before Parquet) and ADR-004 (multi-jurisdiction scope): **Proposed**, awaiting owner confirmation. CONTEXT/PRD/ROADMAP scope lines updated.
- acceptance.json: M1-01..M1-09 added, all false.

### Commands and results (actual)
- `uv run ruff check .`, `ruff format --check .`: clean. `uv run mypy src tests migrations` (strict): no issues, 66 files.
- `AEGIS_TEST_DATABASE_URL=...aegis_test uv run pytest -q`: **140 passed** (115 offline, 25 Postgres), including the synthetic end-to-end drilldown.
- Work split: Sonnet subagents wrote the SEC client/raw store/ingest (A), schema/repository/loader (B) and API routes (C); Opus wrote normalizer, periods, metrics, pipeline, CLI and the synthetic edge-case tests.

### Blockers / next
1. Owner: set `AEGIS_SEC_USER_AGENT="Name email@domain"` in `.env`, run `uv run aegis ingest sec --issuer UPS VOD`.
2. Then: known-answer fixtures from filing statements (M1-06), `aegis load`, real as-of checks (UPS Q3 2026 absent at 2026-10-01; VOD coverage gap after 2025-11-14), Vodafone concept and lease-basis verification.
3. Independent financial-correctness review, acceptance evidence, commit (with owner permission).

### Real data (owner ran ingest 2026-12-08)
- `aegis ingest sec --issuer UPS VOD`: 7 artifacts (UPS 3 submissions + companyfacts; VOD 2 + companyfacts), 420 KB gzipped. Manifest contains no User-Agent or personal data (checked).
- `aegis load`: UPS 107 filings, 26,739 facts, 0 rejected. VOD 1,092 filings, 7,449 facts, 601 rejected `acceptance_unknown`: all from one 2018 20-F (0001104659-18-039071) absent from SEC submissions history, so it is excluded (fail closed).
- As-of on real data: UPS at 2026-10-01 newest period is Q2 FY2026; Q3 FY2026 appears only after its 10-Q acceptance (2026-11-04T21:53:44Z).
- `aegis explain` on UPS Q3 FY2026 gross leverage (2.7404x) traces 7 facts to accessions, acceptance times, JSON pointers and the artifact sha256; LTM hand-check matches.
- VOD findings: FY2025 operating loss of EUR 411m (real, impairment-driven) gives negative interest coverage; `Borrowings` (EUR 53.1bn) is likely to include lease liabilities (EUR 10.8bn tagged separately); reported EBITDA = EBIT + D&A does not add back impairment, which is untagged since FY2023. Methodology decision pending with owner.

### Owner decision and known answers (2026-12-08)
- Owner chose **reported EBITDA** (EBIT + D&A as tagged, no impairment add-backs) for M1. Formula text says so, every metrics response carries a coverage note, and the formula text is now part of the calculation content ID. Adjusted EBITDA is a candidate for `credit-metrics/2`.
- Known-answer fixtures `tests/fixtures/known_answers/{UPS,VOD}.yaml`: inputs read from the EDGAR rendered statement pages (URLs and row labels recorded); expected ratios are hand-written numerator/denominator pairs. `tests/unit/test_known_answers.py` runs the committed raw artifacts through the full pipeline offline. UPS FY2025 and Q3 FY2026, VOD FY2025 and H1 FY2026: **all 24 metrics and 32 inputs match**. `reviewed_by: pending-owner`.
- **Bug found by the known answers and fixed:** for UPS, `DepreciationDepletionAndAmortization` holds a flat 2,300m that is not the cash-flow D&A line (2,930m / 2,774m, tagged `DepreciationAndAmortization`). Fixed with an issuer override in `configs/mappings/issuers/UPS.yaml`. UPS Q3 FY2026 gross leverage corrected from 2.74x to 2.50x. Synthetic tests could not have caught this.
- **Vodafone lease basis verified:** 20-F note 21 states lease liabilities are reported within borrowings (8,480m + 2,346m at 31 March 2025). Override sets `lease_basis: all_leases`. Caveat: Vodafone does not print D&A on the face of its cash flow statement, so its D&A inputs are XBRL tag values and are not independently cross-checked.
- Checks: ruff, format and strict mypy clean (67 files); `pytest -q` with the test DB: **144 passed**.

### Independent review and fixes (2026-12-08)
An independent Opus reviewer (no shared context) found no temporal leakage in metric values: 60 cutoffs on real UPS + VOD gave identical outputs with all facts vs pre-filtered facts. Confirmed findings, all fixed with regression tests in `tests/unit/test_review_regressions.py`:
1. Calculation id omitted warnings/lease basis/mapping: id now hashes the full record; snapshot id adds formula version, mapping hash and submissions artifacts.
2. Coverage counts leaked post-cutoff fact totals: now counts only facts available at the cutoff.
3. An ambiguous exact fact silently fell back to a nearby fact within the 7-day tolerance: now blocks the lookup (`ambiguous_fact`).
4. LTM could mix a recast prior-year comparative with an unrecast prior FY: derivations now fail closed (`inconsistent_basis`) unless all pieces were reported at or after the first observed recast. Real impact: VOD H1 FY2024 and H1 FY2023 LTM metrics are now null (prior-year comparatives re-presented in later 6-Ks); recent periods unaffected.
5. February fiscal year ends broke in alternate years: fixed for 28/29.
6. LTM additions ran at the caller's decimal precision: fixed at 34.
7. Fallback concepts switched definitions between periods silently: now warned (`mixed_concepts`); IFRS `ShorttermBorrowings` removed (understates current debt).
Also: capex sign convention enforced; duplicate facts chosen deterministically.

### Acceptance status
- True with evidence: **M1-01 through M1-09**. Owner reviewed the known-answer fixtures and confirmed ADR-003/004 on 2026-12-08 (VOD D&A caveat accepted).
- DATA-01..03 and FIN-01 stay false (need the five-plus issuer universe).

### Commands and results (final, actual)
- `uv run ruff check .`, `ruff format --check .`: clean. `uv run mypy src tests migrations` (strict): no issues, 68 files.
- `AEGIS_TEST_DATABASE_URL=...aegis_test uv run pytest -q`: **158 passed** (133 offline incl. known answers, 25 Postgres).
- Real data: `aegis load`, `aegis metrics --issuer UPS|VOD --as-of 2026-11-30T00:00:00Z --save`, `aegis explain <id>`, as-of check at 2026-10-01: all as recorded above.

### Repository and CI
- Commit `6c2fb7f` on branch `m1-financial-kernel`, PR https://github.com/priyanshu-mishra/agentic-credit-platform/pull/1 (Auto-fix on).
- CI run 48149145913: **success** (python: ruff, mypy, alembic on pgvector pg18, full pytest incl. Postgres and known-answer tests from committed raw data; web: lint, typecheck, build, Playwright).

### Known limitations / follow-ups
- VOD companyfacts stops at data filed 2025-11-14 (SEC source gap); coverage reports it.
- Reported EBITDA only; adjusted EBITDA (impairment add-backs) would be `credit-metrics/2`.
- Web UI for metrics not built (API only); OpenAPI-generated TS types per ADR-002 still to do.
- SEC rate limit and retries are tested with mocks only; the single real ingest succeeded without retries.
- Starlette TestClient deprecation warning (httpx2) still open.

### Next task
Owner merges PR #1. Then plan M2 in plan mode: DHL Group and Deutsche Telekom (source decision: ESEF annual vs manual known answers), more US issuers toward the five-plus universe, Parquet only if measured need (ADR-003).

## 2026-12-09: M2a issuer universe (in progress; code complete, owner data steps pending)

### Changes
- Universe in `configs/issuers.yaml`: UPS, VOD plus VZ, ATT (id `T` is too short for the id pattern), CMCSA, FDX (FYE 05-31) via SEC; DHL (Deutsche Post AG, LEI 529900HP2OVEEQFJ9602) and DTE (LEI 549300V9QSIG4WX4GJ96) via ESEF. LEIs checked against GLEIF on 2026-12-08.
- Contracts and migration `0003_multi_source`: CIK or LEI, `annual` frequency, `esef_package`/`esef_facts` artifacts, `esef:<LEI>:<FY>:<sha12>` accessions, evidence `filing_index_url` renamed `source_url`.
- SEC ingest checks the submissions entity name (incl. formerNames) before storing anything.
- ESEF: `aegis ingest esef` (Arelle 2.48.1, Apache-2.0, optional `esef` extra) → gitignored `data/raw-local`. Non-dimensional ifrs-full facts only. Owner-declared, timezone-aware publication time. LEI verified against every context. A second, different extraction of a stored package is refused.
- `periods.py`: annual frequency, with unknown frequencies failing closed. `normalize.parse_esef_facts`. Synthetic ESEF fixture in `tests/fixtures/esef/synthetic`.
- `aegis coverage` / `GET /v1/coverage`: per-issuer periods, nulls, warnings, gaps, comparability flags.
- Work split: Sonnet A (ESEF adapter), B (contracts/migration/loader/name check), C (coverage + US configs); lead (periods, ESEF parser, fixture, CLI, review fixes).

### Commands and results (actual)
- ruff, ruff format, mypy strict (79 files) clean. `pytest` with `aegis_test`: **257 passed**.
- Dev DB: migrated to 0003, reload of UPS/VOD inserts +0 rows, downgrade/upgrade round trip clean.
- `aegis coverage --as-of 2026-11-30T00:00:00Z`: UPS 8/8 complete periods, VOD 8 periods (6 complete). The 6 new issuers show "no periods available" until their data is ingested.
- Lead review fixed 3 findings with tests: ESEF re-extraction with another publication time could leak data early; annual issuers were always flagged stale (now 400 days for annual); coverage labelled ESEF issuers with no data as `sec`.

### Acceptance status
M2A-01, M2A-03, M2A-06 true with evidence. M2A-02, 04, 05, 07, 08 false (owner ingests, known answers, timings, independent review). P0 items unchanged.

- Owner SEC ingest (2026-12-08 21:28 CET) stored VZ, CMCSA, FDX; name check passed for all three. ATT has no artifacts (not ingested, or refused by the name check; to be confirmed).
- `aegis load --issuer VZ CMCSA FDX`: 74,532 facts in 8.6 s wall (rejected only form_not_allowed). Coverage at 2026-11-30: CMCSA 8/8 complete periods, **VZ 0/8 and FDX 0/8** (mapping gaps, to be found in the known-answer pass).

### Blockers / owner steps
1. `uv run aegis ingest sec --issuer ATT` (report the output if the name check refuses it)
2. Download DHL and DTE ESEF packages (FY2024, FY2025), then `uv sync --extra esef` and `uv run aegis ingest esef --issuer DHL --file <zip> --published-at <ISO tz> --source-url <https url>`.

### Next task
Owner priority change 2026-12-09: working demo first. Visual workbench, multi-agent peer credit comparison (Gemini `gemini-4-hydrogen` live mode, fixture replay offline), harness (budgets, verification, approval, trace). M2a known answers and timings resume after the owner's data steps.

## 2026-12-09: Demo slice, multi-agent peer credit comparison (working offline; live recording pending)

### Changes
- **Contracts:** `contracts/runs.py` (run lifecycle, budget, approvals, `EventEnvelope`) and `contracts/report.py` (claims, verification, immutable report revisions).
- **Harness:**
  - `GeminiProvider` (google-genai 3.8.0): function calling, JSON-schema output, thought signatures round-tripped, 3 retries on 429/5xx/timeouts, `ProviderError` without credentials, calls paced to `requests_per_minute` from `configs/models.yaml` (free tier: 5).
  - `RecordingProvider` and `FixtureModelProvider`, keyed by sha256 of the whole request.
  - `BudgetLedger`: 24 calls, 150k tokens, 300 s by default.
  - Live mode only with `AEGIS_GEMINI_API_KEY`.
- **Tools:** typed registry with a policy gate: role allowlist, `extra="forbid"`, `as_of` injected, issuer scope, deadline, at most 4 calls per turn. `get_credit_metrics` persists calculations so evidence drilldown works.
- **Graph** (LangGraph 1.3.0 + PostgresSaver): plan → analysts per issuer in parallel (`Send`) → synthesis → deterministic verifier → repair (≤ 2 cycles) → approval `interrupt()` → publish or reject.
  - The verifier checks:
    - calculation exists and matches issuer, metric, period and run scope;
    - recompute at `as_of` reproduces the id;
    - evidence available at `as_of`;
    - every figure is attributed to the issuer named before it and matches that issuer's calculation, with currency and precision checked;
    - no figures in summary or assumptions;
    - no percentages, number words, or years/dates after `as_of`;
    - comparison period basis;
    - material warnings and comparability notes.
- **Runtime:**
  - Migration `0004_runs`: append-only `run_event`, `report_revision`, `approval`, `publication`.
  - Leased worker (`aegis worker`) with heartbeat and fencing epoch.
  - SSE events with `Last-Event-ID`.
  - Idempotent create and approve; the publication gate runs in one transaction.
  - The published state is derived from the publication table.
- **Web:** workbench baseline (Sonnet): research composer, live run view (plan, parallel analyst lanes, report, evidence drawer, verification, approval, trace), issuer pages with ECharts. The owner then moved UI ownership to Gemini (`docs/handoff/GEMINI_UI.md`, worktree `../Aegis-ui`, branch `ui-workbench`). Claude no longer edits `apps/web`.
- **Fixtures:** `data/model-fixtures/scripted-demo.json` is a deterministic **scripted stand-in (provider `scripted`, not an LLM)** for the offline demo.

### Commands and results (actual, 2026-12-09)
- `uv run ruff check . && ruff format --check . && mypy src tests migrations`: clean (102 source files).
- `AEGIS_TEST_DATABASE_URL=…aegis_test uv run pytest -q`: **327 passed**.
- `E2E_FULL_STACK=1 pnpm exec playwright test` (real API and worker, fixture mode, scripted model): **13 passed**, including `demo.spec.ts`: composer, waiting approval, evidence drawer, approve, PUBLISHED.
- Model id verified with `models.get`: `models/gemini-4-hydrogen` (1,048,576 input / 65,536 output tokens).
- Live run (UPS, VOD, CMCSA, as_of 2026-11-30): verification passed on the first cycle with 48 claims; **8 model calls, 43,156 tokens, ~145 s** with pacing. Not kept as a fixture: later runs hit the free-tier quota of **20 requests/model/day**.
- Record/replay proof: 7 live calls recorded, then replayed offline call for call.
- Independent Opus review: the must-fix and should-fix items are fixed with tests, except the open items under DEMO-06.

### Blockers and next task
- **DEMO-05:** record a full live run after the quota resets, or after billing is enabled. Run `AEGIS_MODE=live` with the API and worker, start a run in the UI, and approve it. The recording goes to `data/model-fixtures/demo.json`; then replay in fixture mode.
- **DEMO-03:** kill -9 a worker mid-run and verify the resume from the PostgresSaver checkpoint.
- `/healthz` `synthetic_data` is hard-coded `true`; report it per loaded issuer.
- Open review items:
  - comparison direction is not verified;
  - the budget deadline and failed calls are not restart-safe;
  - lease-basis disclosure per claim;
  - recording and pacing locks are per process only.
- Integration: once the owner merges `ui-workbench`, rerun the full-stack Playwright demo.
- M2a remainder: VZ and FDX mappings (0/8), known answers for the new issuers, ADR-003 timings, PR #2.

## 2026-12-09: Phase 0 Integrity Remediation & Overview Stage Overhaul (complete)

### Changes
- **Failover & Fixtures:** Added `AEGIS_MODEL_FAILOVER=off|disclosed` (default `off`) in `config.py`/`factory.py`/`gemini.py`; renamed flash-lite recording `data/model-fixtures/demo.json` → `demo-flash-lite.json`.
- **Benchmarks Honesty:** Seeded benchmarks now use `mode="fixture"`, `simulated=True`, and `PLACEHOLDER SIMULATION` disclaimers; unknown tickers return HTTP `422` instead of hash-derived metrics; real non-simulated trials supersede placeholders.
- **Missing ≠ Zero & Currency Split:** Removed `?? 0` / default-0 coercions in portfolio and benchmark UI; added `by_currency` (USD & EUR separately) + `currency_note` on `/v1/portfolio` and `/portfolio`.
- **RAG & Discovery Honesty:** Dropped `score <= 0` chunks from RAG citations, surfaced `extractive_fallback` and `verification_note`, and changed non-persisted SEC fetches to `status="previewed"` / `"Preview SEC data"`.
- **Overview & Docs:** Rebuilt `/` as a single-viewport frosted-ink interactive product stage synced to the 3D nebula, labelled all static blueprint figures `ILLUSTRATIVE EXAMPLE`, cleaned copy in `README.md` and `docs/site/`, updated `.gitignore` and `docs/LICENSES.md` (OFL-1.1 fonts).

### Commands and results (actual)
- `uv run ruff check . && uv run ruff format --check . && uv run mypy src tests migrations && uv run pytest -q -m "not db"`: clean, **301 passed** (59 db tests deselected).
- `corepack pnpm --filter @aegis/web lint && typecheck && build`: exit 0.
- Playwright `workbench.spec.ts`: **10 passed** (7.8s); desktop (`1440×900`) and mobile (`390×844`) screenshots visually inspected (0 mobile horizontal overflow).
