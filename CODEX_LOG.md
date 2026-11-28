# Codex build log

## Phase 0 — scaffold

- Created a FastAPI health endpoint and smoke test.
- Created a Vite, React, TypeScript, and Tailwind app shell.
- Added local development, seed, and test Make targets.
- Used project-local Python 3.11 and ffmpeg because they were unavailable on the machine PATH.
- Verified `make test` (11 engine tests and 2 backend tests) and a production frontend build.
- Verified `make dev` serves the API at port 8000 and the frontend at port 5173.

## Pand slice — rules, dashboards, consent, seed

- Added `backend/signals.py` as the sole source of fixed priority, reasons for care-team and family views, and configurable red-flag phrase matching. The Thai phrase file remains empty pending owner-reviewed wording.
- Added SQLite records for the care circle, family contacts, per-sibling section permissions, medications, call summaries, mood points, dose events, and alerts.
- Added server-side consent filtering on family dashboard responses; missing, opted-out, or revoked access fails closed. The no-login contact selector is demo-only.
- Seeded eight synthetic elders with fourteen days of call/mood history, adherence events, three family-remote elders, and the fall, missed-call, refill, and decline stories.
- Added idempotent **Simulate next day**, care-team and family dashboard views, a mobile-friendly responsive layout, Thai-first family summary, and consent controls.
- Kept Pand and Palm work in separate feature modules and documented the integration boundary in `OWNERS.md`.
- Visual direction uses an original dark dashboard with high-contrast metric cards and Doo's own accent color; WHOOP's at-a-glance hierarchy informed the layout.
- Added `README.md` and `DEMO.md` as the run guide and quick walkthrough.
- Checks: `make test` passes (11 engine tests and 9 backend tests); frontend production build passes; `make simulate-next-day` is idempotent on repeated runs; `make seed` restores the initial story.

## Care dashboard action plan and triage tiers — 2026-11-28

- Replaced the caretaker's metric-first view with a Today’s plan section that builds up to three next steps from the shared signal reason codes. The suggested call topics travel with the browser-call URL; family messages and volunteer visit requests are clearly mocked.
- Kept action and explanation copy deterministic by default, with optional wording-only OpenAI polish guarded so it cannot change facts.
- Grouped the caretaker queue into Contact today, Keep an eye on, and Doing fine using shared score thresholds. The queue hides numeric scores, collapses the Doing fine list, and suppresses short no-contact reasons when another reason is present.
- Added test coverage for the action-plan rules, configured tiers, and no-contact reason behavior.
- Checks: `make test` passes (11 engine tests and 18 backend tests); `npm --prefix frontend run build` passes; `git diff --check` passes.
