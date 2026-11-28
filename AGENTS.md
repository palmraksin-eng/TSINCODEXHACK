# AGENTS.md

## Project

An AI phones a Thai elder who lives alone each day. Siblings see a summary on a web dashboard. Issues are flagged and escalated, and the elder controls what siblings see.

## Folder ownership

- Palm owns `/voice` and `/shared`.
- Pand owns `/web` and `/rules`.
- `/shared` holds the contract and is the single source of truth. Explicitly mention any change to it in the commit message.

## Rules

- Flags, consent and escalation are deterministic code in `/rules`. The LLM only handles conversation, extraction and summaries.
- Enforce consent on the server. UI controls alone are insufficient.
- Use synthetic data only.
- Never commit secrets.
- Treat mood as a trend. Never use it as a diagnosis.

## Commands

- Install dependencies with `npm install`.
- Start the dashboard with `npm run dev:web`.
- Start the voice server with `npm run dev:voice`.
- Run workspace tests with `npm test`.
- Typecheck every workspace with `npm run typecheck`.

## Conventions

- Make small commits with clear messages.
- Add tests for every rule in `/rules`.
