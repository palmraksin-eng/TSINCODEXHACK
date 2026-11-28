# Prompt 13: merge Pand's dashboard and connect the voice calls (Codex)

Run this only after prompt 12 is finished and committed (git status shows no modified files except untracked claude/ and work/).

```
Merge origin/main into main and connect the TypeScript voice server to Pand's Python dashboard. Read both AGENTS.md versions and OWNERS.md first.

Part 1: merge
1. Run git pull --no-rebase origin main.
2. Resolve conflicts:
   - .env.example and .gitignore: keep every line from both sides, no duplicates.
   - package-lock.json: take origin's version, then run npm install at the end to regenerate it.
   - AGENTS.md: keep Pand's version and add a short "Voice server" section describing /voice (TypeScript, Realtime browser call, director, extraction, writes CallRecords).
3. Root package.json: Pand's version replaced ours and dropped the workspaces. Keep all of Pand's fields and scripts, and add back "workspaces": ["shared", "rules", "voice", "web"] plus the scripts "dev:voice": "npm run dev --workspace @care/voice" and "test:voice": "npm test --workspace @care/voice". Do not remove Pand's scripts.
4. Run npm install, then npm run test:voice and npm run typecheck --workspace @care/voice. Fix only merge-related breakage.

Part 2: ingest endpoint in Pand's backend (Palm's slot, per OWNERS.md: backend/calls/)
1. Add backend/calls/__init__.py and backend/calls/ingest.py with a FastAPI router mounted in backend/app.py under the same "/api" prefix the other routes use. Check backend/api.py for the prefix.
2. POST /api/calls accepts our CallRecord JSON exactly as /voice writes it (see shared/src/index.ts). Validate it with a Pydantic model that mirrors CallRecord and CallExtraction.
3. Map it into Pand's tables using backend.db helpers. Read backend/db.py first and reuse its functions where possible:
   - Elder: map CallRecord.elderId to a seeded elder. Use env DEMO_ELDER_ID if set, otherwise the first seeded elder. Document this in OWNERS.md.
   - calls: one row. transcript_th joins the turns as "AI: ..." and "ผู้สูงอายุ: ..." lines. summary_en is extraction.summary. summary_th can repeat it for now. answered follows status. mode "voice". extraction_json stores the full extraction.
   - dose_events: for each medication entry, match the elder's medications by name (case-insensitive, also try the Thai names ยาความดัน for amlodipine and ยาเบาหวาน for metformin). Status taken / missed / unclear, source "call", call_id set. Skip medicines with no match and log them.
   - mood_points: if mood.score is not null, store it with a documented mapping to concern_score (for example (5 - score) / 4), status from the score, top_emotion "self-reported". If it is null, store no point.
   - Red flags: run backend.signals.red_flags over the elder's turns and store the result in red_flags_json, then let the existing signals module produce alerts the same way the simulate-next-day path does. Do not duplicate any rule logic.
   - Unanswered calls (status no_answer or failed): store the call with answered 0 and nothing else.
   - Make it idempotent on CallRecord.id.
4. Add pytest tests in backend/tests/test_call_ingest.py with one answered fixture (missed blood pressure pill, back pain, mood 2) and one no_answer call. Check that the call, dose events, mood point and any alert appear, and that the family endpoint still only returns consented sections.
5. Add POST /api/call-status that accepts a CallStatusEvent and, for no_answer, stores an unanswered call the same way.

Part 3: wire the voice server
1. In .env.example, set WEB_BASE_URL=http://127.0.0.1:8000 with a comment that it is the Python API, not the frontend.
2. Confirm voice/src/call/finish.ts posts to `${WEB_BASE_URL}/api/calls`. Fix the path if needed.
3. Add a short "Run everything" section to README.md: make seed, make dev (frontend on 3000, API on 8000), npm run dev:voice (calls on 8081), then open http://localhost:8081/call and http://127.0.0.1:3000.

Run make test and the voice tests. Commit the merge and the integration as separate commits with clear messages, then push.
```
