# Doolae (ดูแล)

[![Demo checks](https://github.com/palmraksin-eng/TSINCODEXHACK/actions/workflows/checks.yml/badge.svg)](https://github.com/palmraksin-eng/TSINCODEXHACK/actions/workflows/checks.yml)

Doolae helps siblings and local caregivers coordinate care for a Thai elder who lives alone. A Thai-first AI check-in captures what the elder says about their day, medicines, symptoms, and appointments. The family dashboard shows updates the elder has consented to share, and the care team sees a prioritized follow-up queue.

## Try the demo

Use Node.js 22 LTS, Python 3.13, and Make. Run these commands from the repository root.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci
npm --prefix frontend ci
make seed
make dev
```

Open the [family dashboard](http://127.0.0.1:3000/family/somsri) or the [care team dashboard](http://127.0.0.1:3000/care). The seeded demo includes eight fictional elders and fourteen days of call history. It runs without an OpenAI key. The **Simulate next day** button adds one synthetic day. `make seed` resets the local database, including recorded demo calls.

### Optional live browser check-in

Copy `.env.example` to `.env` and set `OPENAI_API_KEY`. The example contains the model and voice settings used for the demo. With `make dev` running, start the voice server in a second terminal:

```bash
npm run dev:voice
```

Open the [browser check-in](http://localhost:8081/call) and play the elder using fictional details. When the call is saved, refresh the family dashboard to see the new summary, medicine calendar entries, and daily digest. If you run `make dev API_PORT=8002`, set `WEB_BASE_URL=http://127.0.0.1:8002` in `.env` before starting voice.

See [DEMO.md](DEMO.md) for the walkthrough.

## How it works

```mermaid
flowchart LR
  A[Thai browser check-in] --> B[Voice server validates structured extraction]
  B --> C[FastAPI and SQLite]
  C --> D[Care team queue and follow-ups]
  C --> E[Consent-filtered family dashboard]
```

- [frontend/](frontend/) contains the Thai and English React dashboards.
- [backend/](backend/) stores call records, enforces sharing choices, and applies deterministic triage rules.
- [voice/](voice/) manages the Realtime conversation, transcript, and extraction. [shared/](shared/) defines the TypeScript call contract.
- [engine/](engine/) contains the speech analysis prototype and the precomputed mood timeline used for seed data.

## How we used Codex

- The [extraction prompt](claude/prompts/03_extraction.md) produced a Zod-validated call extraction and a check that reported evidence appears in the transcript.
- The [browser-call prompt](claude/prompts/04_browser_call.md) built the WebRTC check-in, transcript collector, and delivery to the dashboard API.
- The [call director prompt](claude/prompts/08_call_director.md) guided topic tracking and controlled call endings. We refined the flow after Thai role-play calls.

[AGENTS.md](AGENTS.md) records the team’s instructions for consent, synthetic data, and deterministic rules.

## Checks

```bash
make test-dashboard
npm test --workspaces --if-present
npm run typecheck --workspaces --if-present
npm run build:web
.venv/bin/python scripts/check_demo.py
```

The integration check uses a temporary database and synthetic calls. The separate speech engine suite runs with `make test` after installing `engine/requirements.txt`.

The prototype uses a local contact selector for the family demo. Live browser calls send microphone audio to OpenAI and save a transcript locally. Caregiver messages and visit tasks are simulated, and the prototype does not place phone calls or send emergency alerts. Mood is shown as a trend for human follow-up.
