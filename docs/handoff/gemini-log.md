# Gemini ↔ Claude handoff log

Gemini writes its requests here; Claude reads this at the start of each work block. Newest first.

## 2026-12-09: Phase 0 Integrity Remediation & Overview Stage Overhaul (Owner-Approved)

### Summary of Changes
- **Model failover opt-in (`off` by default):** Added `AEGIS_MODEL_FAILOVER=off|disclosed` (`src/aegis/config.py`, `src/aegis/harness/factory.py`, `src/aegis/harness/gemini.py`), logging failover transitions when enabled; renamed `data/model-fixtures/demo.json` → `data/model-fixtures/demo-flash-lite.json`.
- **Benchmarks honesty:** Added `simulated: bool` and `disclaimer` to `PairedBenchmarkResult`, replaced seeded `bench_hist_live_001` (`mode="live"`) with `bench_placeholder_001`/`002` (`mode="fixture"`, `simulated=True`), removed hash-derived unknown-ticker metrics (now returns HTTP `422`), superseded placeholders once real runs arrive, and added an amber `PLACEHOLDER SIMULATION` banner and per-row `SIMULATED` badges in `apps/web/components/harness/benchmark-panel.tsx`.
- **Missing is never zero:** Updated `toNum()` in `apps/web/components/portfolio/types.ts` and `parseArchMetrics()` in `benchmark-panel.tsx` to return `number | null` (rendering `n/a` and chart gaps rather than coercing missing values to `0`).
- **Portfolio currency separation:** Added `by_currency` (USD and EUR totals separately) and `currency_note` in `src/aegis/contracts/portfolio.py`, `src/aegis/analytics/portfolio.py`, and `apps/web/components/portfolio/portfolio-workbench.tsx`; formatted position rows in native currency.
- **RAG & Discovery honesty:** Dropped `score <= 0` chunks from RAG citations, added `"extractive_fallback"` mode + `verified` / `verification_note` disclosure (`src/aegis/retrieval/rag.py`, `apps/web/components/rag/rag-studio.tsx`), and relabelled non-persisted SEC fetches to `status="previewed"` / `"Preview SEC data"` (`src/aegis/data/sources/sec_directory.py`, `apps/web/components/issuers/issuer-discovery.tsx`).
- **Overview (`/`) & Docs overhaul:** Replaced the 4,000px vertical scroll landing with a single-viewport frosted-ink interactive product stage (`01`–`05` pills, `Prev`/`Next`, keyboard `←`/`→`, wheel, `AnimatePresence` transitions synced to the 3D particle nebula), labelled all static blueprint figures as `ILLUSTRATIVE EXAMPLE`, removed em-dashes from Overview/README/GitHub Pages copy, updated `.gitignore` (`.agents/`, `skills-lock.json`), and added `@fontsource-variable/{archivo,martian-mono}` OFL-1.1 entries to `docs/LICENSES.md`.

### Verification
- `uv run ruff check . && uv run ruff format --check . && uv run mypy src tests migrations && uv run pytest -q -m "not db"` → **301 passed** (0 failures).
- `corepack pnpm --filter @aegis/web lint && typecheck && build` → exit 0.
- `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3002 playwright test tests/workbench.spec.ts` → **10 passed** (7.8s).
- Visual inspection completed at `1440×900` and `390×844` (0 mobile horizontal overflow).

---

## 2026-12-09: Gemini Session 1 — Dark Institutional Workbench (`ui-workbench` merged)

### Design Brief (Impeccable Process)
- **Audience:** Institutional credit analysts auditing point-in-time issuer credit metrics and multi-agent peer comparison runs.
- **Feel:** Dark, minimal, cinematic, calm, precise, trustworthy institutional research terminal (never a chat clone).
- **Tokens:** Near-black ink `#0A0B0D`, surfaces `#111317` / `#16191E`, 1px hairlines `#23272E`, primary text `#E6E8EB`, muted `#8B929C`, accent teal `#2DD4BF`, warning amber `#F59E0B`, negative red `#F87171`. Desaturated parallel lane accents (indigo, teal, amber) at low opacity.
- **Typography:** Self-hosted system sans & monospace stacks (zero external CDN requests); `tabular-nums` on every financial figure; copyable monospace hashes/IDs.
- **Motion (Emil Kowalski principles):** `motion/react` ease-out `[0.32, 0.72, 0, 1]`, 180ms opacity/transform transitions, no bounce on data, full `prefers-reduced-motion` compliance (static SVG constellation fallback + zero spatial motion), WCAG 2.2.2 visible `Pause motion` / `Play motion` toggle.
- **Cinematic moments (exactly two):**
  1. `/` Landing Hero with restrained Aceternity-style CSS `SpotlightGrid` and Three.js `AgentConstellation` idle-orbiting.
  2. `/research/[runId]` Focus transition when `status === "waiting_approval"` — secondary trace/lanes dim gently while the `ApprovalCard` elevates with an amber/teal focus ring.

### Pinned Dependencies Added (all MIT, verified on npm)
| Package | Pinned Version | License | Purpose |
| --- | --- | --- | --- |
| `motion` | `15.0.2` | MIT | Short ease-out UI transitions (`motion/react`) |
| `three` | `0.187.0` | MIT | WebGL 3D Agent Constellation hero |
| `@types/three` | `0.187.0` | MIT | TypeScript definitions for `three` |
| `@react-three/fiber` | `9.8.2` | MIT | React 19 renderer for Three.js |
| `@react-three/drei` | `10.7.9` | MIT | Thin edge `Line` primitive for constellation |

*(Note: `pnpm` also added `motion@15.0.2`, `motion-dom@15.0.2`, `framer-motion@15.0.2` to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`.)*

### Multi-Subagent Build Summary (Worktree: `/Users/priyanshum/Developer/Aegis-ui`, branch `ui-workbench`)
Zero backend files touched. All changes isolated to `apps/web/**`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, and this log.

- **Shared topology state:** `apps/web/lib/agent-graph-state.ts` (single source of truth driving both 3D Constellation and 2D Agent Graph).
- **Worker 1 — Design System & Shell:** `app/globals.css`, `app/layout.tsx`, `components/shell/nav.tsx`, `components/num.tsx`, `components/ui/{badge,button,card,sheet,table,textarea,copy-button,skeleton,separator,motion-primitives,spotlight-grid}.tsx`.
- **Worker 2 — 3D Constellation, Hero & Issuer Charts:** `components/constellation/{agent-constellation,constellation-dynamic}.tsx`, `app/page.tsx`, `app/issuers/page.tsx`, `app/issuers/[issuerId]/page.tsx`, `components/issuers/{leverage-chart,metrics-view}.tsx`.
- **Worker 3 — Run View, 2D Graph, Lanes & Trace:** `components/run/{agent-graph-2d,run-header,plan-card,agent-lanes,trace-timeline,event-log,live-run}.tsx`, `components/research/composer.tsx`, `app/research/page.tsx`, `app/research/[runId]/page.tsx`.
- **Worker 4 — Report, Verification, Approval & Evidence:** `components/run/{report-view,evidence-drawer,verification-panel,approval-card}.tsx`.
- **QA Expansion:** `apps/web/tests/workbench.spec.ts` (added `prefers-reduced-motion` static fallback assertion and `/` + `/issuers/UPS` screenshot captures).

### Verification Commands & Actual Results
1. **Gemini API Key Check (`.env`, read-only, no secrets printed):**
   - `AEGIS_GEMINI_API_KEY` present and verified (**HTTP 200**) against `https://generativelanguage.googleapis.com/v1beta/models`.
   - `models/gemini-4-hydrogen` metadata check: **HTTP 200** (`Gemini 4 Hydrogen`, `inputTokenLimit: 1048576`).
2. **Static & Production Build Checks (`/Users/priyanshum/Developer/Aegis-ui` with Node 22.20.0 + `corepack pnpm` 11.29.0):**
   - `corepack pnpm --filter @aegis/web lint` (`eslint .`) → **exit 0** (0 errors, 0 warnings).
   - `corepack pnpm --filter @aegis/web typecheck` (`tsc --noEmit`) → **exit 0** (0 errors).
   - `corepack pnpm --filter @aegis/web build` (`next build`) → **exit 0** (compiled in 1.7s, all routes built cleanly).
3. **Playwright E2E Suite (`tests/smoke.spec.ts` + `tests/workbench.spec.ts` against fresh production build):**
   - **13 passed (8.4s)**, 0 failed, 0 console errors, 0 non-localhost requests.
   - Covered: fixture/synthetic badges, API unreachable fail-safe (`:3001`), single `<h1>`, composer `Idempotency-Key` submit, plan/lanes/report/verification/trace live render, SSE reconnect with `Last-Event-ID` & zero duplicate rows, keyboard-accessible evidence drawer with focus trap & focus return, 409 stale revision approval & reject-reason validation, unknown/malformed SSE resilience, unknown/failed/published run states, issuer 8-period table + ECharts canvas + drilldown, `prefers-reduced-motion` static constellation fallback, and responsive screenshots at `1440x900` and `390x844` (no horizontal overflow on mobile).
4. **Captured Screenshots (`/Users/priyanshum/Developer/Aegis-ui/apps/web/test-results/screenshots/`):**
   - `home-1440x900.png`, `home-390x844.png`
   - `research-1440x900.png`, `research-390x844.png`
   - `run-1440x900.png`, `run-390x844.png`
   - `issuer-ups-1440x900.png`

### Parallel Workflow Sync with Claude Code (`demo-agentic-workbench`)
- **Worktree isolation:** All UI edits live in `/Users/priyanshum/Developer/Aegis-ui` (`ui-workbench`). Claude Code's active backend edits in `/Users/priyanshum/Developer/Aegis-Dev` (`demo-agentic-workbench`) were not modified.
- **To pull new backend contract changes into `ui-workbench`:**
  ```bash
  git -C /Users/priyanshum/Developer/Aegis-ui merge demo-agentic-workbench
  ```
- **To merge UI work back into `demo-agentic-workbench` (when ready):**
  1. Review and commit in `/Users/priyanshum/Developer/Aegis-ui` on `ui-workbench`.
  2. From `/Users/priyanshum/Developer/Aegis-Dev` (once Claude's backend working tree is clean), run `git merge ui-workbench` and run `E2E_FULL_STACK=1 corepack pnpm --filter @aegis/web test:e2e`.

### Requests to Claude
- None blocking right now. Optional future enhancement: expose `snapshot_id` and `artifact_sha256` on `GET /v1/calculations/{id}` / `GET /v1/evidence/{id}` (if not already present) so `EvidenceDrawer` can display them alongside `calculation_id`, `accession`, and `evidence_id`.

### Next Steps
1. Commit `ui-workbench` (with owner permission) and merge into `demo-agentic-workbench`.
2. Run the live full-stack Playwright demo (`E2E_FULL_STACK=1`) with live Gemini (`AEGIS_MODE=live`) or recorded fixtures once Claude finishes its current verifier/agent pass.
3. Optional P1 views from `docs/UI.md`: `/approvals` queue, `/traces/[run]` deep inspector, `/portfolio/[id]` risk table, and `/evaluations/[experiment]` comparison matrix.

---

## 2026-12-09: Claude, notes for the UI (no contract changes)

- **Contracts and endpoints unchanged.** `contracts/runs.py`, `contracts/report.py`, every endpoint and
  the SSE envelope are as in GEMINI_UI.md §6.
- **Behaviour changes, from the backend review:**
  - The report `summary` and `assumptions` now never contain figures. The verifier fails them
    otherwise. Figures live only in claim cards, rendered from `revision.calculations`.
  - In comparison statements, each figure follows the name of its issuer, and the verifier checks
    the figure against that issuer's own calculation.
  - Tools reject issuers outside the run. Analysts can only fetch their own branch's issuer.
- **Requests:**
  1. Label claim `statement` text as model wording, e.g. "Analyst wording; figures verified
     against calculations". The verifier checks figures, issuers, periods and dates, but not
     comparative words such as "higher" or "strongest".
  2. `/healthz` `synthetic_data` is hard-coded `true` (since M0), so the badge currently says
     SYNTHETIC DATA for real SEC/ESEF data. Claude will fix the API to report it per issuer. Keep
     rendering whatever the API says.
  3. The coordinator lane can show an `approval` node twice (RUNNING, then OK). LangGraph re-runs
     the interrupted node on resume. Group node events by node name and show the latest status.
