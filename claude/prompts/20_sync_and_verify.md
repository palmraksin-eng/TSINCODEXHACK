# Prompt 20: sync Pand's finished dashboard and verify the whole demo (Codex)

```
Pand has pushed his finished dashboard. Sync it with main and verify the whole demo works end to end. Read AGENTS.md and OWNERS.md first.

Rules:
- Do not change the voice call logic in /voice/src/call/ or /voice/src/extract.ts. It is locked at the best-tested version. If something in /voice breaks after the merge, report it and fix only what the merge broke.
- Do not delete or weaken any test to make it pass.

1. Prepare:
   - git status. If there are uncommitted changes in /voice, stop and report them.
   - Commit any untracked files in claude/ with the message "Add planning notes and Codex prompts". Do not commit work/.

2. Sync:
   - git pull --no-rebase origin main.
   - Resolve conflicts: keep both sides' lines in .env.example and .gitignore; for package-lock.json and frontend/package-lock.json take origin's version and regenerate with npm install and npm --prefix frontend install; in root package.json keep all of Pand's scripts and fields, and keep "workspaces" plus the "dev:voice" and "test:voice" scripts.
   - Check that backend/calls/ingest.py is still mounted in backend/app.py.

3. Install and run every check, and record the result of each:
   - npm install, npm --prefix frontend install
   - make test (backend and engine tests)
   - npm run test:voice
   - npm run typecheck --workspace @care/voice
   - npm --prefix frontend run build

4. End-to-end check of the call ingest (use a temporary database: set DOO_DB_PATH to a temp file so the real demo data is untouched):
   - Seed the temp database.
   - Start the backend with uvicorn on a free port, or use FastAPI's TestClient.
   - POST a CallRecord to /api/calls built from the shared fixtures: an answered call with Amlodipine not taken, Metformin taken, mood 2, back pain, and an appointment next Tuesday. Then POST an unanswered call (status no_answer).
   - Verify through the API, not the database: the triage endpoint shows the elder with a reason that reflects the missed dose and low mood; the elder detail shows the new call, the dose events and the mood point; the family endpoint for a contact returns only consented sections (turn medication access off for one contact with the consent endpoint and check it disappears); the unanswered call is recorded.
   - POST the same answered CallRecord again and check it is not duplicated.
   - Put this check in a script, scripts/check_demo.py (or a pytest test in backend/tests/test_demo_e2e.py), so it can be rerun.

5. Fix only real breakage found in steps 2 to 4, with the smallest change, in the file that owns it (see OWNERS.md). If a fix belongs in Pand's backend or frontend logic and is not just a merge or wiring problem, describe it in the report instead of rewriting his code.

6. Write claude/sync_report.md with: what was merged, each check and whether it passed, what the end-to-end check verified, anything fixed, and anything left for Pand or Palm. Commit with a clear message and push.
```
