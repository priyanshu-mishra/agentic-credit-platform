# Delivery plan
Proposed 8-12 weeks / 150-300+ hours, subject to owner availability and data complexity. Each milestone is a reviewable vertical slice. No automatic external spend.

| Milestone | Work | Exit evidence |
|---|---|---|
| M0 foundation | uv/pnpm workspace, FastAPI health, Next.js shell, compose Postgres, migrations, fixture provider, CI, ADRs | clean setup, health and browser smoke tests, no keys needed |
| M1 financial kernel | one issuer, raw fixture, canonical facts, as-of, leverage/FCF, evidence IDs, CLI/API | independent known-answer tests and source drilldown |
| M2 data expansion | five-plus issuers incl. DHL Group and Deutsche Telekom (ADR-004), eight native periods, Parquet only if measured need (ADR-003), FRED vintage, synthetic instruments, QuantLib | reconciliation and scenario invariants, data coverage report |
| M3 retrieval + baseline | section parser, lexical/dense, typed tools, single agent, initial 50 cases | retrieval experiment, baseline results and source-backed draft |
| M4 durable runtime | LangGraph specialist graph, queue, checkpoint, event stream, budgets | parallel execution, restart/cancel/reconnect tests |
| M5 verification | structured claims, independent checks, repair, approval, immutable publish | injection/stale approval/unsupported claim tests |
| M6 product UI | issuer, portfolio, research, approval, trace, eval views | Playwright full demo, accessibility and screenshot review |
| M7 evaluation release | paired architecture trials, ablations, fault suite, documentation | measured report, limitations, reproducible demo and release review |
| M8 optional | MCP, AG-UI, filing diffs, additional issuers | adapter contracts, no regressions |

## First implementation ticket M0
Create pyproject with minimal FastAPI/Pydantic/pytest/ruff/mypy; web Next.js TS shell; docker compose Postgres with healthcheck; .env.example no secrets; fixture mode config; GET /healthz and /readyz; README setup commands; CI lint/type/test/build; one browser smoke test; ADR-001 modular monolith, ADR-002 frontend/runtime boundary. Verify actual commands and lock dependencies. Do not install all research candidates. Acceptance: fresh checkout boots, API returns health, UI shows fixture mode, tests pass, no network/model calls in tests. Owner reviews before M1.

## Session workflow
Read progress and git status; select one ticket; plan files/tests; implement smallest complete slice; run checks; record actual results; update acceptance only with evidence; leave clean handoff. Independent reviewer checks financial correctness, security and UX before milestone closure. Never fabricate a benchmark or mark unimplemented work done.
