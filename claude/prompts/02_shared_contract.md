# Prompt 2: shared contract (Codex)

```
Write the shared contract in /shared/src using zod. Export every schema and its inferred TypeScript type from /shared/src/index.ts. This is the single source of truth for /voice, /web and /rules.

Enums:
- Speaker: "ai" | "elder"
- MedStatus: "taken" | "not_taken" | "unclear"
- CallStatus: "answered" | "no_answer" | "failed"
- Role: "elder" | "sibling" | "helper"
- ConsentCategory: "summary" | "mood" | "medication" | "issues" | "appointments" | "transcript"
- FlagSeverity: "info" | "warn" | "urgent"
- EscalationStep: "retry" | "helper" | "siblings" | "emergency"
- ClaimKind: "call" | "visit" | "appointment"

Extraction (what the LLM produces from a transcript). This must work with OpenAI structured outputs in strict mode: every field is required, use .nullable() instead of .optional(), and use no unions other than nullable.
- MedicationEntry: name, status (MedStatus), evidence (string or null: the exact quoted line from the transcript; null only when status is "unclear")
- Mood: score (integer 1 to 5, or null if unclear), reason (string), evidence (string or null)
- Issue: description, evidence (string)
- Appointment: what, whenText (as the elder said it), dateIso (string or null), evidence (string)
- CallExtraction: summary (plain language, 2 to 3 sentences), medication (MedicationEntry[]), mood (Mood), issues (Issue[]), appointments (Appointment[])

Records:
- TranscriptTurn: itemId, speaker, text, at (ISO string)
- CallRecord: id, elderId, startedAt, endedAt (or null), status (CallStatus), transcript (TranscriptTurn[]), extraction (CallExtraction or null; null when the call was not answered)
- CallStatusEvent: callId, elderId, status, at
- Person: id, name, role, phone (string or null)
- Elder: extends Person with role "elder", plus expectedMedications (string[]) and language (string)
- ConsentSettings: elderId, plus one boolean per ConsentCategory. transcript defaults to false.
- Flag: id, elderId, callId (or null), rule (string id), severity, message, createdAt
- EscalationEvent: id, elderId, flagId (or null), step, at, note
- Claim: id, elderId, personId, kind, refId (or null), createdAt
- CareNote: id, elderId, authorId, text, createdAt

Fixtures in /shared/src/fixtures.ts, all synthetic:
- Elder "Yai Boonmee", 74, lives alone. Expected medications: an amlodipine blood pressure pill and metformin.
- Siblings: Nok (eldest, Bangkok), Pong (Bangkok), Mint (abroad). Helper: Pa Lek, a neighbour.
- Consent: summary, mood, medication, issues and appointments are true. Transcript is false.
- Six CallRecords over six consecutive days with short, realistic transcripts (English with occasional Thai words):
  - days 1 to 2: fine
  - day 3: a mention of a sore knee
  - days 4 to 6: mood 2 with flat reasons
  - day 5: amlodipine not taken
  - day 6: one appointment mentioned ("hospital next Tuesday")
- One extra CallRecord with status "no_answer" and extraction null.

Tests (Vitest) in /shared:
- every fixture parses against its schema
- the CallExtraction schema rejects an object that is missing a field

Do not touch /voice, /web or /rules except to import types where an import is needed to compile. Done when npm run typecheck and npm test pass.
```
