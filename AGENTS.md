# Project instructions

This is a family coordination system for daily AI check-ins with a Thai elder living alone. The elder chooses what siblings can see. The product supports coordination and human follow-up; it is not a medical diagnostic system.

## Layout and ownership

- `backend/`: API, consent enforcement, deterministic rules, dashboard data, seed data. Pand owns these features.
- `frontend/`: dashboard and family UI. Pand owns this feature.
- `engine/`: Thai speech emotion analysis engine and its documentation; retain its separate `engine/AGENTS.md` instructions.
- Palm owns the phone agent, call flow, and shared call data contract when those components are added.

## Safety and privacy

- Enforce elder consent on the server; hiding a UI section is not sufficient.
- Use synthetic demo data only. Never commit secrets or real elder records.
- Keep flags and escalation deterministic. An LLM may help with conversation or extraction but must not decide safety flags.
- Red-flag phrases trigger human follow-up. The voice agent gives no medical advice and never changes medication doses.
- Present mood as a trend, never as a diagnosis.
- Do not retain raw call audio. Clearly disclose AI participation and recording before a real call.

## Working conventions

- Keep features simple and clearly separated by folder ownership.
- Add tests for deterministic rules and server-side consent changes.
- Root commands: `make dev`, `make seed`, and `make test`. Frontend production build: `npm --prefix frontend run build`.
- Root and engine have distinct responsibilities; consult `engine/AGENTS.md` before changing speech-analysis code.

## Voice server

Palm owns `/voice` and the `/shared` call contract. The TypeScript voice server runs the Realtime browser check-in, call director, and structured extraction, and writes validated CallRecords. Mention changes to the shared contract in the commit message.
