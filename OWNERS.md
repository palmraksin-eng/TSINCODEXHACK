# File ownership and integration

Keep each contribution in the smallest matching module so work can be added to GitHub independently.

| Area | Owner | Main files |
|---|---|---|
| Fixed rules, triage reasons | Pand | `backend/signals.py`, `backend/red_flag_terms.json` |
| Shared records, demo data | Pand | `backend/db.py`, `scripts/seed.py` |
| Dashboard and family privacy | Pand | `backend/api.py`, `frontend/src/` |
| Call agent, transcript, extraction | Palm | `backend/calls/`, `frontend/src/calls/` (integration slots) |
| App assembly | Shared seam | `backend/app.py`, `frontend/src/main.tsx` |

The call integration reads/writes the shared SQLite records through `backend.db`, and calls the single rules module `backend.signals`. Do not duplicate priority or red-flag rules in the call pipeline. Keep Palm's call code in `backend/calls/` and `frontend/src/calls/`; connect it by a small router/component import from the shared entry points.

Family routes return only consented sections. Any new family endpoint must apply the same contact-to-elder access check in `backend/api.py` (or a shared dependency extracted from it), never rely on a hidden frontend card.

The local `backend/doo.db`, `.env`, Python environment, and npm cache are generated or private files and are excluded from Git.

Voice records map the caller's `elderId` to the first seeded dashboard elder (`somsri` by default). To use a different seeded elder, start the API with `DEMO_ELDER_ID=<seeded-id> make dev`. The ingest route is a server-to-server boundary. The family routes apply contact consent when serving the stored data.

The adapter stores the call timestamp with self-reported doses and maps a reported mood score to `(5 - score) / 4` for the trend chart. Scores 1–2 are stored as `watch`, scores 3–5 as `stable`, and a null score produces no point. The shared signals module determines dashboard flags from the stored inputs.
