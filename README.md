# Doo (ดู)

Doo is a demo coordination layer for siblings and local care teams supporting an older parent who lives alone. Daily call summaries, medicine tracking, mood trends, and flags appear in one shared care view, so one sibling does not have to carry every update alone.

## Run the demo

```bash
make seed
make dev
```

Open <http://127.0.0.1:3000>. The backend runs at <http://127.0.0.1:8000>. To add one deterministic day of activity, click **Simulate next day** or run:

```bash
make simulate-next-day
```

See [DEMO.md](DEMO.md) for a short walkthrough.

## What's here

- Care dashboard: shared triage queue, calls, mood trend, medication adherence, refill reminders, and open flags.
- Family dashboard: consent-filtered updates for each sibling, Thai-first call summaries, medication and mood views, flags, and a consent control panel.
- Rules: deterministic priority reasons and low-mood plus missed-dose follow-up in `backend/signals.py`.
- Demo records: eight synthetic elders, two caregivers, family contacts, and fourteen days of generated call history.
- Seed reset: `make seed` recreates the demo database. `make simulate-next-day` adds one idempotent day's records.

## Organization

See [OWNERS.md](OWNERS.md) for the small module map and Palm integration boundary. The main files are:

| File | Purpose |
|---|---|
| `backend/signals.py` | One implementation of priority, family/caretaker wording, and configured phrase matching |
| `backend/db.py` | SQLite schema and repeatable demo data |
| `backend/api.py` | Dashboard endpoints and server-side consent projection |
| `frontend/src/CareDashboard.tsx` | Care-team dashboard |
| `frontend/src/FamilyDashboard.tsx` | Family dashboard and consent controls |
| `scripts/seed.py` | Reset and seed command |

## Checks

```bash
make test
npm --prefix frontend run build
```

Family API access uses a demo contact selector because this prototype has no login. The backend still checks that contact's permissions on every family request. This demo identity mechanism must be replaced with authenticated identity before deployment. Only synthetic names and records are used.

The configurable red-flag phrase list is in `backend/red_flag_terms.json`. It is intentionally empty until the project owner supplies the Thai-reviewed terms. The matching function is ready and tested with an injected sample phrase.

## Visual direction

Doo uses an original dark, metric-led layout with high-contrast cards and a bright green accent. The hierarchy takes inspiration from WHOOP's at-a-glance metrics and trend views, while the information design and copy are specific to family care coordination.
