# Voice to web integration (agree with Pand)

The voice server delivers data to the dashboard over HTTP. Pand builds these two routes in /web:

- `POST /api/calls`: body is a `CallRecord` (validate with `CallRecordSchema`). Store it, then run the rules.
- `POST /api/call-status`: body is a `CallStatusEvent`. Used for the escalation ladder.

Voice always also writes `/data/calls/<id>.json` as a backup. The dashboard can import from that folder if the API isn't ready.

Env: voice reads `WEB_BASE_URL` (e.g. http://localhost:3000).
