# Product requirements | Aegis v1
Status: proposed for owner review. Audience: analyst, portfolio manager, AI engineer, reviewer. Product owner approves scope and gates.

## Problem and value
Manual reconciliation of filings, macro data and holdings is slow and difficult to reproduce. Generic AI responses can contain unsupported figures or stale evidence. Aegis turns a research question into a typed, inspectable workflow, producing a draft memo with explicit evidence and deterministic risk analytics. It also exposes a benchmark lab so engineering choices can be assessed rather than asserted.

## Personas and jobs
Analyst: investigate deterioration, reconcile reported and standardized metrics, compare peers, cite filings. PM: understand exposures and scenario P&L without trusting model arithmetic. Reviewer: inspect assumptions, reject or approve a specific revision. Engineer: replay failures, compare models and architectures, diagnose cost and latency. Demo roles may be seeded locally; public deployment requires authentication.

## Scope and priorities
P0 = required flagship release; P1 = expansion after P0; P2 = optional. M0/M1 are deliberately narrower than P0. No trading, real client data, live executable generated UI, unrestricted browsing or investment recommendations. No claim of production readiness or regulatory compliance.

| ID | Priority | Requirement | Acceptance evidence |
|---|---|---|---|
| DATA-01 | P0 | Ingest SEC filings and XBRL for five issuers | Immutable raw artifacts, accession IDs, source hashes; retry does not duplicate |
| DATA-02 | P0 | Normalize eight periods (native frequency, ADR-004) of financial facts | Audited fixtures reconcile annual/YTD values and missing data |
| DATA-03 | P0 | Historical as-of queries | Future filing and revised macro vintage excluded in tests |
| DATA-04 | P0 | Macro rates, curve and spreads | Units, dates, vintage and missing values retained |
| DATA-05 | P0 | Synthetic portfolio and instrument master | 20 bonds, explicit synthetic flags, consistent valuation date |
| DATA-06 | P1 | Incremental filing changes | New accession triggers diff, no silent overwrite |
| FIN-01 | P0 | Leverage, coverage, FCF and liquidity | Known-answer fixtures and invalid denominator handling |
| FIN-02 | P0 | Bond price, accrued interest, duration, DV01 | Independent cash-flow reference and QuantLib cross-check |
| FIN-03 | P0 | Portfolio exposure and rate/spread scenarios | Position P&L sums to portfolio; zero shock gives zero P&L |
| FIN-04 | P0 | Issuer refinancing and EBITDA stress | Assumptions versioned; only affected debt reprices |
| RAG-01 | P0 | Section-aware filing search | Evidence passages with accession and stable anchors |
| RAG-02 | P0 | Hybrid retrieval and reranking experiment | Held-out Recall@K and latency compared with lexical/dense |
| RUN-01 | P0 | Single-agent typed tool baseline | Same data/tools as multi-agent variant |
| RUN-02 | P0 | Stateful specialist workflow | Parallel research, join, bounded repair, terminal states |
| RUN-03 | P0 | Durable execution and cancellation | Restart test, no duplicate publication, cancellation visible |
| RUN-04 | P0 | Typed research output | Claim IDs, evidence IDs, assumptions, warnings, coverage |
| SAFE-01 | P0 | Verification and publication gate | Unsupported material claim blocks publication |
| SAFE-02 | P0 | Authenticated approval of exact report revision | Changed report invalidates approval; duplicate request safe |
| SAFE-03 | P0 | Tool policy and isolation | Injection, cross-user access and invalid arguments denied |
| UI-01 | P0 | Research workspace with streamed progress | Browser test disconnect/reconnect, no duplicate events |
| UI-02 | P0 | Issuer and portfolio workspaces | Charts/tables backed by same calculation IDs as report |
| UI-03 | P0 | Evidence and approval panels | Click claim to inspect original evidence and assumptions |
| UI-04 | P0 | Trace and evaluation workspaces | Actual run spans and scored cases, not mock metrics |
| EVAL-01 | P0 | Versioned evaluation corpus | 50+ cases, independent expected results, frozen split |
| EVAL-02 | P0 | Compare architectures and retrieval | Paired tasks, repeat trials, uncertainty and cost |
| EVAL-03 | P0 | Regression and fault injection | CI fixtures, policy tests, opt-in live evaluations |
| API-01 | P1 | MCP read-only financial tools | Schema compatibility and permission tests |
| UI-05 | P1 | AG-UI adapter | Contract and reconnection tests, no second state authority |
| OPS-01 | P0 | Reproducible deployment | Clean checkout, lockfiles, migrations, fixture demo |
| OPS-02 | P0 | Public documentation | Demo, methodology, limitations, attribution, measured results |

## Flagship workflows
1. Issuer assessment: user selects issuer/as-of, asks for eight-quarter deterioration; plan resolves scope; facts and filing evidence fetched; metrics calculated; qualitative risk synthesized; verifier checks claims; reviewer approves; immutable memo exported. Missing debt schedule yields explicit gap, not invented maturities.
2. Peer comparison: two or more issuers; normalize currency, period, metric definition and entity scope; show comparable rows and non-comparable flags; narrative cites both sources. Never rank on incomparable metrics.
3. Portfolio scenario: choose snapshot, parallel Treasury and spread shocks; calculate position-level full repricing and first-order comparison; aggregate P&L and contribution; user can adjust scenario without LLM. No automatic mapping from qualitative issuer risk to spread shocks without explicit assumptions.
4. Filing change: compare two accessions; detect changed metrics and passages; separate restatements from new-period changes. P1 if extraction complexity delays P0.
5. Ad hoc query: route simple fact to deterministic tool; qualitative question to retrieval; complex question to graph; unsupported question returns abstention and missing evidence.

## Output contract
Report revision contains question, scope, as-of, data snapshot IDs, methodology, claims, calculation references, assumptions, warnings, coverage, verification verdict and approval status. Each claim classified fact/calculation/inference/scenario. Draft may be displayed with prominent status; only approved immutable revision can be exported as published. Human approval cannot override failed hard numerical or temporal checks. Reviewer can approve documented assumptions, not fabricate evidence.

## Nonfunctional targets (proposed, not measured)
Offline demo startup under 5 min after dependencies installed; cached deterministic query p95 <1 s; initial streamed event p95 <2 s; complex run p95 <90 s excluding human wait; default run cap 30 tools, 12 model calls, 2 repair cycles, 120 s active execution, configurable $0.50 estimated model spend. Measure on documented hardware/provider; caps may require tuning. Zero hard policy violations in release suite, 100% deterministic golden tests, >=95% numerical accuracy and >=90% claim grounding on held-out tasks as aspirational targets, not guarantees. Accessibility WCAG-oriented keyboard navigation, visible focus, chart table alternatives, no color-only status. Data and trace retention configurable; default local demo 30 days for redacted traces, preserve published manifests until explicit deletion.

## Release gate
All P0 acceptance tests pass or owner explicitly defers with ADR; no unresolved critical security issues; benchmark report includes failures and denominators; clean fixture-mode setup; demo clearly labels synthetic data. Review dependencies and data redistribution terms. Public release excludes credentials, private job materials and proprietary holdings.
