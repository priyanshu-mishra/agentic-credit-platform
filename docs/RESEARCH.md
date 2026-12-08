# Open-source landscape and adoption register
Research date: 8 December 2026. Primary repository/readme or documentation surfaced in web research is marked R; L = promising lead from prior design/general knowledge, not independently verified in this pass. R is not a code audit, install test or license clearance. Pin versions and inspect LICENSE, transitive dependencies, maintenance, security and hosted-service boundaries before adoption. Do not copy entire projects or assume public data is redistributable.

| Status | Source | Decision and implementation use |
|---|---|---|
| R | [assistant-ui](https://github.com/assistant-ui/assistant-ui) | Adopt chat primitives; MIT stated; custom runtime spike, tool cards and inline approval UX. Avoid managed cloud dependency. |
| R | [CopilotKit](https://github.com/CopilotKit/CopilotKit) | Alternative full agent UI stack, shared state and approvals; MIT stated for repo; distinguish hosted features. Do not combine with assistant-ui initially. |
| R | [AG-UI](https://github.com/ag-ui-protocol/ag-ui) | P1 interoperability adapter; event protocol, not execution engine or state database. |
| R | [A2UI](https://github.com/google/A2UI) | Study declarative component catalogs; preview status in surfaced readme, defer adoption. |
| R | [LangGraph Agent Chat UI](https://github.com/langchain-ai/agent-chat-ui) | Reference for streaming chat and LangGraph integration; requires compatible server contract, not assumed for FastAPI. |
| R | [shadcn/ui](https://github.com/shadcn-ui/ui) | Adopt accessible component source, MIT stated. |
| R | [ECharts](https://github.com/apache/echarts) | Adopt financial charts, Apache-2.0 stated. |
| L | [TanStack Table](https://github.com/TanStack/table) | Headless dense financial tables, sorting/filtering; verify virtualization needs. |
| L | [React Flow](https://github.com/xyflow/xyflow) | Optional execution graph visualization, not required for waterfall. |
| L | [Vercel AI SDK](https://github.com/vercel/ai) | Reference streaming and typed UI parts; avoid second orchestration runtime. |
| L | [Open WebUI](https://github.com/open-webui/open-webui) | UX reference only; inspect license/branding restrictions before reuse. |
| R | [LangGraph persistence docs](https://github.com/langchain-ai/docs/blob/main/src/oss/langgraph/persistence.mdx) | Adopt checkpointed graph; [runtime repository](https://github.com/langchain-ai/langgraph). |
| R | [Deep Agents](https://github.com/langchain-ai/deepagents) | Study planning, context management, subagents; MIT stated. Do not grant generic filesystem/shell capabilities to finance agents. |
| R | [Harness](https://github.com/lenileiro/harness) | Study durable sessions and behavioral A/B testing; niche candidate, no dependency until audited. |
| R | [harness-evals](https://github.com/harness/harness-evals) | Reference metric taxonomy; avoid duplicate evaluator stack. |
| L | [OpenAI Agents SDK](https://github.com/openai/openai-agents-python) | Alternative tool loop and tracing reference. |
| L | [Pydantic AI](https://github.com/pydantic/pydantic-ai) | Typed agent patterns; use Pydantic contracts without second agent framework. |
| L | [Temporal](https://github.com/temporalio/sdk-python) | Durable execution alternative if job queue/graph recovery proves insufficient. |
| L | [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) | P1 read-only adapter, validate transport/auth. |
| R | [Inspect AI](https://github.com/UKGovernmentBEIS/inspect_ai) | Adopt evaluation runner, custom solvers/scorers, MIT stated. [Docs](https://inspect.aisi.org.uk/) |
| R | [Phoenix](https://github.com/arize-ai/phoenix) | Adopt optional self-hosted trace viewer and OTel integration; inspect exact license and package boundaries. |
| R | [Promptfoo](https://github.com/promptfoo/promptfoo) | Optional red-team and regression runner; MIT stated. |
| L | [Langfuse](https://github.com/langfuse/langfuse) | Alternative observability, evaluate deployment complexity and license. |
| L | [Ragas](https://github.com/explodinggradients/ragas) | Retrieval/grounding metrics reference; judge calibration required. |
| L | [Hypothesis](https://github.com/HypothesisWorks/hypothesis) | Property tests for pricing and accounting invariants. |
| R | [EdgarTools](https://github.com/dgunning/edgartools) | Adopt SEC parsing adapter, MIT stated; own normalization and evidence layer. Local MCP optional. |
| R | [SEC API](https://www.sec.gov/search-filings/edgar-application-programming-interfaces) | Primary source for submissions and XBRL; no API key; verify fair access policy. |
| R | [QuantLib](https://github.com/lballabio/QuantLib) | Adopt Python bindings after compatibility test; modified BSD stated. |
| R | [MiniFinancialTerminal](https://github.com/michaelbeirnee/minifinancialterminal-public) | Study registry reused across UI/API/CLI; claims about data availability are not independently validated. |
| L | [OpenBB](https://github.com/OpenBB-finance/OpenBB) | Provider abstraction reference; avoid importing whole platform; inspect license and data entitlements. |
| L | [Arelle](https://github.com/Arelle/Arelle) | Advanced XBRL context validation when EdgarTools insufficient. |
| L | [fredapi](https://github.com/mortada/fredapi) | Macro/vintage adapter; [FRED API](https://fred.stlouisfed.org/docs/api/fred/) and [ALFRED](https://alfred.stlouisfed.org/) terms per series. |
| L | [FINRA TRACE](https://www.finra.org/filing-reporting/trace) | Investigate access and licensing; no dependency for synthetic portfolio. |
| L | [pgvector](https://github.com/pgvector/pgvector) | Dense search alongside PostgreSQL lexical retrieval. |
| L | [Docling](https://github.com/docling-project/docling) | PDF/table parser later; native SEC HTML first. |
| L | [Sentence Transformers](https://github.com/huggingface/sentence-transformers) | Embeddings and rerankers; check model-specific licenses. |
| L | [FinanceBench](https://github.com/patronus-ai/financebench) | Financial document QA; verify repository and dataset terms. |
| L | [FinQA](https://github.com/czyssrs/FinQA) | Numerical reasoning benchmark. |
| L | [TAT-QA](https://github.com/NExTplusplus/TAT-QA) | Table/text numerical QA. |
| L | [FinToolBench](https://github.com/Double-wk/FinToolBench) | Tool-use benchmark lead; verify dataset and availability. |
| L | [FinRobot](https://github.com/AI4Finance-Foundation/FinRobot) | Financial agent/report patterns, not a base fork. |
| L | [TradingAgents](https://github.com/TauricResearch/TradingAgents) | Specialist role design; no trading behavior adopted. |

## Engineering reading (R)
- [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents): session initialization, incremental progress, durable handoff.
- [Harness design for long-running application development](https://www.anthropic.com/research/harness-design-long-running-apps): separate generation and evaluation; useful for coding process.
- [Effective context engineering](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents): selective context and retrieval; use bounded evidence bundles.
- [Long-running agent examples](https://github.com/anthropics/cwc-long-running-agents): default-fail acceptance, fresh evaluator, progress handoff; example repo explicitly not maintained, reference only.

## Selection spikes (before locking)
UI: implement one streamed tool card, approval and reconnect using assistant-ui custom runtime vs plain React; choose lowest complexity that passes. CopilotKit only if shared state/AG-UI materially improves UX. Runtime: kill worker mid-run, resume with checkpoint and idempotent tool; test LangGraph version compatibility. Observability: emit one redacted OTel trace to Phoenix; compare Langfuse only if needed. Financial: parse same two filings via EdgarTools and raw SEC, reconcile facts; price a known bond independently and via QuantLib. Retrieval: lexical vs dense vs hybrid on 20 labelled questions, choose by recall/latency. Evaluation: Inspect AI run with fixture provider, custom numeric and citation scorer, JSON export. Record install commands, pinned SHA/version, license, results and ADR. No dependency is approved merely because listed here.
