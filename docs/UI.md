# Analyst workbench and agentic UI blueprint
Design goal: dense, restrained institutional research terminal, not a chat clone. Desktop-first responsive, neutral slate/ink surfaces, teal accent, amber warning, red negative P&L; semantic labels accompany colors. Use Next.js App Router, TypeScript, shadcn components, assistant-ui chat primitives, ECharts, TanStack Table (candidate), CSS grid/resizable panels. Do not use both CopilotKit and assistant-ui in P0. Spike custom runtime over FastAPI SSE; if integration is brittle, use plain React chat and retain protocol. AG-UI adapter P1; CopilotKit alternative only via ADR. No arbitrary generated HTML/JS.

## Layout
```
+ navigation + issuer/as-of/portfolio context + run status +
| Research | conversation / plan / report | evidence drawer |
| Issuers  | structured tool cards        | source excerpt  |
| Portfolio| charts and tables           | calculation tree|
| Approvals| assumption editor           | verification    |
| Traces   | timeline                    | span details    |
| Evals    | comparison matrix           | case inspector  |
```
Routes /research/[run], /issuers/[id], /portfolio/[id], /approvals, /traces/[run], /evaluations/[experiment]. Global context shows data cutoff, snapshot, synthetic badge, model mode. Keyboard accessible sidebar, collapsible evidence pane, mobile stacked panels. No decorative market ticker or invented live prices.

## Components and states
ResearchComposer: workflow selector, issuer search, as-of, portfolio, question, run/cancel. PlanCard: steps, dependencies, scope, status. ToolCard: typed args, result summary, elapsed time, warnings, evidence links. CreditMetricTable: eight quarters, units, formula version, missing cells. EvidenceDrawer: source title, accession, section, excerpt, availability, original link, calculation inputs. ReportViewer: structured claims, citation chips, draft/verified/approved state, export only published. ScenarioEditor: numeric bps inputs, explicit assumptions, immediate deterministic recalculation via API. PortfolioRiskTable: position, face, price, MV, duration, DV01, stressed P&L, totals; sort/filter and CSV. ApprovalCard: exact revision, changed assumptions, warnings, approve/reject/revise with reason. TraceTimeline: span waterfall, cache, retries, cost and latency; no hidden reasoning. EvalMatrix: variant/category filters, sample count, CI, cost/success, drilldown to failures. Empty/loading/error/partial/cancelled/stale states designed for every view.

## Event and component protocol
SSE envelope {schema_version,run_id,seq,type,ts,payload}. Types run.started, plan.created, node.started, node.completed, tool.started, tool.completed, artifact.created, verification.completed, approval.required, run.terminal. Payloads validated against discriminated union; artifact cards reference IDs and fetch canonical data. Client dedupes seq, reconnects with Last-Event-ID, refreshes state on gap. Unknown event renders generic status, never executes code. Server owns approval and run state; optimistic UI only for local controls. Allowlisted card kinds metric_table, evidence, scenario, portfolio_risk, approval, report, trace; each schema validated and mapped to static React component. No model-selected URLs without allowlist, sanitize markdown and links. Streaming text is draft until verified; material values rendered from typed artifacts.

## Browser acceptance
Playwright fixture tests: start research, inspect claim evidence, modify scenario, pause and reload, approve exact revision, reject stale revision, reconnect SSE, cancel run, navigate via keyboard, inspect eval failure. Verify empty and error states, chart table alternatives, no secrets in browser bundle, no console errors. Screenshot review at 1440x900 and narrow viewport; visual regression after design stabilizes.
