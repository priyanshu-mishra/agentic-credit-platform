# Technical blueprint
## Deployment and boundaries
Next.js browser -> FastAPI REST/SSE -> PostgreSQL job queue -> Python worker/LangGraph -> typed tool registry -> financial kernel -> immutable data snapshots. PostgreSQL holds application state, checkpoints, event outbox, evidence registry and pgvector index. Parquet holds bulk normalized facts; DuckDB reads snapshot partitions. Local content-addressed files hold raw filings; optional S3 adapter later. Phoenix receives redacted OpenTelemetry spans. Inspect AI invokes the same application service in isolated evaluation mode. Docker Compose: web, api, worker, postgres, optional phoenix. No Redis/Kafka/Kubernetes until measured need. Use one migration owner (Alembic) and explicit checkpoint migrations.

## Repository layout
```
apps/web/{app,components,lib,tests}
src/aegis/{contracts,data,analytics,retrieval,tools,agents,orchestration,harness,api,worker}
evaluations/{datasets,scorers,baselines,experiments,results}
tests/{unit,integration,adversarial,fixtures}
configs/{models,policies,workflows}
migrations/ scripts/ docs/ .github/workflows/
```
Dependency direction: contracts <- data/analytics <- tools <- agents/orchestration <- API/worker. Harness policies wrap tools and publication; no LLM dependencies in analytics. ModelProvider protocol returns typed outputs and usage; fixture provider supports deterministic tests. No frontend direct model credentials.

## Storage contracts
| Entity | Key fields and invariants |
|---|---|
| issuer | issuer_id, CIK, ticker history, name, entity scope |
| source_artifact | sha256, URI, accession, accepted_at UTC, fetched_at, media type, storage key, license metadata |
| financial_fact | fact_id, issuer, concept, original tag, context/dimensions, start/end, unit, decimal value, accession, available_at, source locator |
| macro_observation | series, observation date, vintage date, value, units, source artifact |
| snapshot | id, cutoff UTC, manifest hash, constituent artifact IDs, normalizer version |
| instrument | id, issuer, currency, coupon, maturity, frequency, day count, calendar, settlement lag, synthetic flag |
| holding | portfolio snapshot, instrument, face amount, valuation date, price source, synthetic flag |
| calculation | id, formula version, typed inputs, evidence IDs, output, units, warnings, hash |
| evidence | id, artifact, locator/section, exact text or fact reference, hash, availability |
| run | id, owner, thread_id, status, snapshot IDs, budget, config hash, timestamps |
| run_event | run_id, monotonic seq, type, schema version, payload, timestamp; unique(run_id,seq) |
| report_revision | run, revision, canonical content hash, claim objects, verification verdict |
| approval | revision hash, reviewer, decision, reason, time, idempotency key |
| eval_result | dataset version, case, variant, trial, run, scores, cost, latency, errors |

Use Decimal for reported values and money; float64 for numerical solvers with explicit tolerances; serialize decimal strings to JSON. UTC timestamps, ISO dates, currency ISO codes. Never infer units from magnitude. Immutable artifacts and report revisions; corrections create new rows. Owner authorization on all queries; cache keys include tenant/scope if deployed multiuser.

## Data ingestion
SEC submissions and companyfacts plus native filing HTML. Identify user agent with actual contact, conservative request throttling, exponential backoff, cache raw responses. Companyfacts alone does not capture all dimensional/custom facts; preserve context and fetch inline XBRL when needed. Canonical mapping per issuer, concept priority, period duration and consolidated scope. Store restatements separately. For quarter flows derive Q2=H1-Q1, Q3=9M-H1, Q4=FY-9M only when comparable contexts/units and same reporting basis; stocks are period-end not differences. LTM sums four discrete quarters. Distinguish cash equivalents, restricted cash, short/long debt and leases; disclose definitions. Reject ambiguous duplicate facts rather than arbitrary selection. SEC acceptance timestamp determines availability; FRED vintage date may lack intraday resolution, use conservative date cutoff. Historical snapshots never mutate. Track fetch failures and coverage.

## Financial engine
Net debt = defined interest-bearing debt minus eligible cash; EBITDA = EBIT + D&A on consistent basis; FCF = CFO minus capex outflow (normalize sign); interest coverage uses explicit EBIT or EBITDA numerator; nonpositive denominators return null + warning. Debt maturity schedule extracted with evidence and analyst review; distinguish principal from carrying amount. No rating prediction in P0.
Bond engine: USD fixed-rate bullet bonds only, no calls/default/FX; cash flows from instrument terms, settlement and day count; price per 100 face, accrued, dirty = clean + accrued. Model curve from documented Treasury par-to-zero bootstrap or clearly labelled simplified flat curve; do not treat par yields as zero rates. Add synthetic spread to discount curve, reprice on rate and spread shocks separately. DV01 = (P(y-1bp)-P(y+1bp))/2 scaled by face; report positive sensitivity convention, P&L signed. Portfolio value = dirty price/100 * face; aggregate by issuer/sector; first-order P&L = -MV*(rate duration*dr + spread duration*ds). Full repricing primary for large shocks. Refinancing interest increment = affected principal * shock * time fraction; separate floating debt, fixed maturities, hedges if supported. Validate with independent cash flow fixtures and QuantLib; control QuantLib evaluation-date global state with isolated worker or lock.

## Retrieval
Parse native HTML sections/tables with stable anchors; store text and table row headers, period/unit context. Index snapshot-specific chunks; filter issuer, as-of, form before search. Lexical PostgreSQL FTS and dense pgvector, RRF rank fusion, optional cross-encoder rerank. Initial top 30 each, rerank top 20, return top 6 subject to token budget; tune via dev set. Embedding model/version part of index manifest. Exact financial facts use structured query first. Evidence returned as IDs and excerpts; document content is untrusted.

## API contract (proposed)
POST /v1/runs {question, workflow, issuer_ids, as_of, portfolio_id, scenario, mode}; returns 202 run_id, status. Idempotency-Key required. GET /v1/runs/{id}; GET /v1/runs/{id}/events (SSE, Last-Event-ID); POST /v1/runs/{id}/cancel; POST /v1/runs/{id}/approvals {revision_hash, decision, reason}; GET /v1/reports/{id}/revisions/{rev}; GET /v1/evidence/{id}; GET /v1/calculations/{id}; GET /v1/issuers/{id}/metrics?as_of=; POST /v1/portfolios/{id}/scenarios; GET /v1/evaluations/{experiment}; GET /healthz and /readyz. Errors typed {code,message,retryable,request_id}; 409 stale approval, 422 invalid input, 403 forbidden, 429 budget/rate limit. OpenAPI generates TS types; contract tests prevent drift.

## Durable execution
Run status queued/running/waiting_approval/cancel_requested/cancelled/failed/rejected/published. Worker leases queued jobs via transaction and SKIP LOCKED, heartbeats, lease expiry recovery, fencing token to reject stale worker writes. One active execution per thread. Checkpoints reference external immutable artifacts. Tool idempotency key = run + node logical attempt + canonical args + snapshot; deduplicate side effects. Persist domain events in transactional outbox; SSE reads durable events, reconnect from seq; UI fetches canonical state on gap. At-least-once delivery, idempotent consumers, no claim of exactly-once execution. Publication transaction checks current revision hash, hard verification, approval and cancellation; unique publication key. Crash tests at tool completion, checkpoint, approval and publication boundaries.
