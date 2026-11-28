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

## Merge of pand/family-dashboard-thai

Committed the Fast reply changes as `20be056` and verified the voice working tree was clean before merging. The fetch could not resolve `github.com`. The cached branch contained one commit beyond main, `e807c3b` (Localize and improve family care dashboard), which merged as `ce70cb1`. A fresh fetch is still needed to verify whether the branch has any newer commits.

Pand's commit updates the demo and spec, the family API and database, and the frontend dashboard, language selector, styles, chart, and Vite proxy. The merge had no conflicts. The root scripts and lockfiles needed no resolution. The merge leaves `voice/`, `shared/` and `backend/calls/` identical to their versions at `20be056`.

The database change adds `daily_digest_consent` to `family_contacts`. The tables and helper the ingest adapter uses match its existing queries, and `backend/app.py` still mounts the call router under `/api`. Ingest code needed no changes. Vite still binds to `127.0.0.1:3000`; its `/api` proxy defaults to `http://127.0.0.1:8000` and can be overridden with `DOO_API_TARGET`.

| Check | Result |
| --- | --- |
| `git fetch origin` | Blocked by GitHub DNS. Used the cached branch for the merge. |
| `make test` | Blocked during engine test collection by missing `librosa`. |
| Backend tests run separately | Passed, 13 tests. |
| `npm run test:voice` | Passed, 88 tests. |
| `npm run typecheck --workspace @care/voice` | Passed. |
| `npm --prefix frontend run build` | Passed. |
| `.venv/bin/python scripts/check_demo.py` | Passed. Verified ingest, triage, elder detail, family consent, unanswered calls and duplicate handling in a temporary database. |
| GitHub push preflight | Blocked by GitHub DNS. |

For a fresh demo database, run `make seed`. Run `make dev` to start the dashboard at `http://127.0.0.1:3000` and the API at `http://127.0.0.1:8000`. In a second terminal, run `npm run dev:voice` and open `http://127.0.0.1:8081/call` or `http://127.0.0.1:8081/call?pace=fast`. Set `WEB_BASE_URL=http://127.0.0.1:8000` in the voice server's root `.env` for dashboard ingest. The API test uses synthetic input and does not exercise live microphone audio.

### Updated branch after the Mac fetch

The Mac fetch moved Pand's branch from `e807c3b` to `1e1d70d` after a force update. The incoming commits were `b78c387`, `7dac886`, `d32efa3`, `7dd88db`, and `1e1d70d`. The merge paused on six conflicts. Resolved `backend/api.py` and the five conflicting files in `frontend/src/` using Pand's versions, then completed merge `994c481`.

The merged frontend and API match Pand's branch. The voice, shared contracts and ingest adapter match the Fast reply commit `20be056`. The ingest router remains under `/api`, Pand's schema still matches the ingest queries, and the ports and run commands above still apply. No ingest changes were needed.

- Passed all 88 voice tests, the voice typecheck, all 18 backend tests, and the frontend build.
- Passed the ingest check against a temporary database.
- `make test` stopped during engine collection because `librosa` is missing.
