# Prompt 3: extraction (Codex) — do first, needs no Twilio

```
Build the call extraction module in /voice. It turns a call transcript into a CallExtraction from @care/shared. Read AGENTS.md first. Do not change /shared, /web or /rules.

1. Add the official "openai" npm package to /voice. Read OPENAI_API_KEY and OPENAI_EXTRACT_MODEL from env (no hardcoded model name). Add OPENAI_EXTRACT_MODEL to the root .env.example.

2. /voice/src/extract.ts exports:
   async function extractCall(input: { transcript: TranscriptTurn[]; elder: Elder; callDate: string }): Promise<CallExtraction>
   - Call the OpenAI API with structured outputs in strict mode, built from CallExtractionSchema. Check the installed openai SDK for its zod helper and whether it supports zod v4. If it doesn't, convert with z.toJSONSchema and pass the JSON schema directly.
   - After the reply, always validate with CallExtractionSchema.parse. On failure, retry once, then throw.
   - Instructions to the model:
     - Be conservative. If something is not clearly said, use "unclear" or leave it out.
     - Report each medication in elder.expectedMedications. Include others only if the elder names them.
     - Evidence must be an exact quote of the elder's words.
     - Mood is a 1 to 5 score of how the elder sounds in their words, with a short reason. It is not a diagnosis.
     - Resolve appointment dates relative to callDate when possible, otherwise dateIso is null.
     - The summary is 2 to 3 plain sentences written for the family.
     - The transcript may mix Thai and English. Write the summary and reasons in English.

3. /voice/src/evidence.ts: a deterministic guard applied after extraction.
   - An evidence quote counts only if it appears (case-insensitive, whitespace-normalised) in the text of an elder turn.
   - Medication with bad evidence becomes status "unclear" with evidence null.
   - Issues and appointments with bad evidence are dropped.
   - Mood evidence that fails becomes null.
   - Export a pure function so it is easy to test.

4. Tests with Vitest in /voice (add vitest and a test script):
   - the evidence guard, using fixture transcripts from @care/shared/fixtures
   - extractCall with a mocked OpenAI client (inject the client as a parameter or module seam), including the retry on an invalid reply

5. A script "extract:fixture" in /voice/package.json that runs extractCall for real on the day-5 fixture transcript and prints the JSON, so we can check it by eye.

Done when npm run typecheck and npm test pass at the root. Commit with a clear message.
```
