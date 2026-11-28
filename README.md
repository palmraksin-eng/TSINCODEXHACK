# Elderly Care Copilot

Elderly Care Copilot is a hackathon project for daily AI phone check-ins with a Thai elder who lives alone. The elder chooses what siblings can see on a shared dashboard, where siblings can review summaries and coordinate follow-up when issues are flagged and escalated.

## Folder layout

- `shared/` holds the shared contract, owned by Palm.
- `rules/` will hold deterministic rules and their Vitest tests, owned by Pand.
- `voice/` holds the Express and WebSocket server, owned by Palm.
- `web/` holds the Next.js App Router dashboard, owned by Pand.
- `work/` holds the team brief.

## Run locally

Use Node.js 22.12 or newer with npm. Run these commands from the repository root.

```sh
npm install
npm run typecheck
npm test
```

Run each development server in its own terminal.

```sh
npm run dev:web
npm run dev:voice
```

The dashboard opens at `http://localhost:3000`. The voice health check is at `http://localhost:8081/health` by default. Set `VOICE_PORT` in a local root `.env` file to change the voice port. The placeholders run without credentials.
