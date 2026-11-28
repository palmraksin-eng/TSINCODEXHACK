# Doolae (ดูแล)

**Thai AI check-ins and elder-controlled updates that help families and local care teams share daily follow-up.**

<!-- Add the PNG before enabling this image:
![Doolae care team dashboard: Today’s plan and shared care queue](docs/screenshots/care-dashboard.png)
-->

**Demo video:** [Watch the demo](https://drive.google.com/file/d/1HEUk7ic5Jr-cKRFTeJlj_4NIVMjPDfAO/view?usp=drive_link)

[![Demo checks](https://github.com/palmraksin-eng/TSINCODEXHACK/actions/workflows/checks.yml/badge.svg)](https://github.com/palmraksin-eng/TSINCODEXHACK/actions/workflows/checks.yml)

Doolae helps siblings and local caregivers coordinate care for a Thai elder who lives alone. A Thai-first AI check-in captures what the elder says about their day, medicines, symptoms, and appointments. The family dashboard shows updates the elder has consented to share, and the care team sees a prioritized follow-up queue.

The planned service will place scheduled AI check-in calls directly to elders’ telephone numbers. Elders can answer on their usual phone without opening an app or a website. For the hackathon demo, a participant plays the elder in a browser-based call.

## Quick start

Use Node.js 22 LTS, Python 3.13, and Make. Run these commands from a fresh checkout.

```bash
python3 -m venv .venv
.venv/bin/pip install -r engine/requirements.txt fastapi uvicorn httpx
npm install
npm --prefix frontend ci
cp .env.example .env # add OPENAI_API_KEY for the live voice call
make seed
make dev
```

Open the care team dashboard at <http://127.0.0.1:3000/care> and the family view at <http://127.0.0.1:3000/family/somsri>. For the browser-based demo call, run `npm run dev:voice` in a second terminal, then open <http://localhost:8081/call>.

The seeded demo includes eight fictional elders and fourteen days of call history. It runs without an OpenAI key. The **Simulate next day** button adds one synthetic day. `make seed` resets the local database, including recorded demo calls.

When the live call is saved, refresh the family dashboard to see the new summary, medicine calendar entries, and daily digest. If you run `make dev API_PORT=8002`, set `WEB_BASE_URL=http://127.0.0.1:8002` in `.env` before starting voice.

See [DEMO.md](DEMO.md) for the walkthrough.

## How the demo works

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

- Codex implemented [structured extraction](voice/src/extract.ts) and a check that reported evidence appears in the transcript.
- Codex built the [WebRTC check-in](voice/src/call/browser.ts), transcript collector, and delivery to the dashboard API.
- The team used Codex to refine the [call director](voice/src/call/browser-director.ts) after Thai role-play calls, improving topic tracking and call endings.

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
