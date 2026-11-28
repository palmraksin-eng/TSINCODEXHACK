# Demo sync and verification

## Git and wiring

Committed the planning prompts in `9dd89fc`. The voice working tree was clean before the sync. The cached `origin/main` pointed to `5ef2c03`, which was already included in local `main`. GitHub DNS failed during the pull, so no new dashboard commit could be fetched, merged, or verified. The push preflight hit the same DNS failure.

Checked that `backend/app.py` mounts the call ingest router at `/api` and that the root npm scripts still include `dev:voice` and `test:voice`. No conflicts or lockfile edits were needed for the checkout that was available.

## Checks

| Check | Result |
| --- | --- |
| `git pull --no-rebase origin main` | Blocked. This workspace could not resolve `github.com`. |
| `npm install` | Blocked. This workspace could not resolve `registry.npmjs.org` to fetch `typedarray@0.0.6`. |
| `npm --prefix frontend install` | Passed with the available dependencies. |
| `make test` | Blocked during engine test collection by missing `librosa`. The requirements install could not find a local distribution. |
| Backend tests run separately | Passed, 13 tests. |
| `npm run test:voice` | Passed, 74 tests. |
| `npm run typecheck --workspace @care/voice` | Passed. |
| `npm --prefix frontend run build` | Passed. |
| `.venv/bin/python scripts/check_demo.py` | Passed against a freshly seeded temporary database. |
| `git push --dry-run origin main` | Blocked by the GitHub DNS error. |

## Ingest check

The script builds and validates synthetic TypeScript CallRecords using the shared fixtures, then posts them through FastAPI's TestClient. It checked:

- Triage shows missed-dose, low-mood and combined reasons.
- Elder detail shows one answered call, an Amlodipine miss, a taken Metformin dose and one mood point with concern score `0.75`. The call summary includes lower back pain and the next Tuesday appointment.
- Turning off a family contact's medication permission removes the medications section. Summary, mood and flags remain available under their own permissions. The transcript remains hidden.
- An unanswered call appears in elder detail with no transcript, dose events or mood point.
- Reposting the answered record does not duplicate its call, dose events or mood point.

The test leaves the demo database untouched. It does not open a microphone or contact OpenAI.

## Changes and handoff

Added the rerunnable ingest check and this report. No voice logic, dashboard logic or existing tests changed.

- Palm can pull and push from a terminal that can reach GitHub. Rerun the checks after pulling to verify Pand's latest dashboard, and install the engine requirements before rerunning `make test`.
- Pand can confirm whether medication consent should apply inside a separately permitted free-text summary. The current consent check covers the medications section. The shared summary may still mention a dose.
