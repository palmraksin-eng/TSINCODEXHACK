# Prompt 1: repo skeleton (Codex)

```
Set up the skeleton for a hackathon monorepo called "elderly-care-copilot". Do not build any features yet. Only the structure, tooling and placeholders.

Use npm workspaces with four packages: shared, rules, voice, web. TypeScript everywhere, strict mode, with a root tsconfig.base.json that each package extends.

1. /shared (package name "@care/shared"): depends on zod. src/index.ts exports nothing yet except a comment saying the contract goes here.
2. /rules (package name "@care/rules"): pure TypeScript, depends on @care/shared, uses Vitest. src/index.ts has a placeholder export. Add one trivial passing test.
3. /voice (package name "@care/voice"): a Node server run with tsx in dev. Use express and ws, and load env with dotenv. Add:
   - GET /health returning {ok:true}
   - POST /twilio/voice returning placeholder TwiML
   - a WebSocket path /media-stream that only logs incoming event types
   Do not add any OpenAI or Twilio logic yet. The port comes from env VOICE_PORT, defaulting to 8081.
4. /web (package name "@care/web"): Next.js App Router with TypeScript and Tailwind. It depends on @care/shared. One placeholder page that says "Dashboard coming soon". No database yet.

Root files:
- package.json with scripts: dev:web, dev:voice, test (runs all workspace tests), typecheck (tsc --noEmit for every package).
- .gitignore covering node_modules, .env, .next, dist, *.db, *.sqlite.
- .env.example with empty values for OPENAI_API_KEY, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, DEMO_ELDER_PHONE, PUBLIC_BASE_URL, VOICE_PORT.
- README.md with a one-paragraph project summary, the folder layout, and the run commands.
- AGENTS.md (described below).

AGENTS.md must contain:
- Project: an AI phones a Thai elder who lives alone each day. Siblings see a summary on a web dashboard, issues are flagged and escalated, and the elder controls what siblings see.
- Folder ownership: /voice and /shared are owned by Palm, /web and /rules by Pand. /shared is the contract and the single source of truth. Never change it without saying so in the commit message.
- Rules:
  - Flags, consent and escalation are deterministic code in /rules. The LLM only handles the conversation, extraction and summaries.
  - Consent is enforced on the server, never only in the UI.
  - Use synthetic data only.
  - Never commit secrets.
  - Mood is a trend, never a diagnosis.
- Commands for install, dev, test and typecheck.
- Conventions: small commits with clear messages, and tests for every rule in /rules.

Done when: npm install, npm run typecheck and npm test all pass, npm run dev:web serves the placeholder page, and npm run dev:voice answers GET /health.
```
