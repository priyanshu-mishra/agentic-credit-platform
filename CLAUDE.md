# Aegis engineering instructions
Read README.md, docs/CONTEXT.md and docs/PRD.md first. Consult the relevant blueprint and research register before implementation. This is an independent public-data portfolio project, not Schroders software.
- Build one acceptance-tested vertical slice at a time; start with M0 then M1 in docs/ROADMAP.md. Do not attempt the entire product in one session.
- Python owns financial calculations, authorization, evidence, execution and persistence. TypeScript owns presentation. Never let a model invent numbers, execute arbitrary code, or publish directly.
- No secrets, real client holdings, trade execution, unlicensed datasets or unrestricted network tools. Synthetic data must be labelled in UI and exports.
- Use typed contracts, immutable snapshots, explicit as-of timestamps, bounded retries, and fail closed for publication. Missing values are not zero.
- Verify upstream APIs and licenses at pinned versions before installing; use uv and pnpm lockfiles. Do not add competing frameworks without an ADR.
- Run relevant unit, integration and browser tests; never mark acceptance criteria passed without recorded evidence. Keep tests independent of live LLMs by default.
- At session end update PROGRESS.md with changes, commands/results, blockers and next task. Do not claim performance without measured experiments. Do not commit or push without user permission.
