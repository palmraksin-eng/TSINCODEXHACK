# Codex build log

## Phase 0 — scaffold

- Created a FastAPI health endpoint and smoke test.
- Created a Vite, React, TypeScript, and Tailwind app shell.
- Added local development, seed, and test Make targets.
- Used project-local Python 3.11 and ffmpeg because they were unavailable on the machine PATH.
- Verified `make test` (11 engine tests and 2 backend tests) and a production frontend build.
- Verified `make dev` serves the API at port 8000 and the frontend at port 5173.
