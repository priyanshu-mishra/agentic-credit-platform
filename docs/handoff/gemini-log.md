# Gemini ↔ Claude handoff log

Gemini writes its requests here; Claude reads this at the start of each work block. Newest first.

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
