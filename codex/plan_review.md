# Plan review findings (28 Nov)

## Scope
- Build for real: call (phone or browser), transcript, extraction, rules and flags, dashboard, consent toggles, seed data.
- Simulate: escalation ladder via a "simulate no answer" button.
- Only if time, in order: appointments, care notes, weekly digest, cost split, LINE (one-way push first).

## Technical points
- Twilio free trial strips `<Stream>` (replaced by a spoken "not available on trial" message), so the AI voice bridge needs an upgraded account. Trial calls only to verified numbers in your own country. Test with a TwiML bin containing `<Connect><Stream url="wss://example.com"/></Connect>`.
- Build the browser call button as an equal path to the phone call.
- Realtime input transcription only captures the elder. AI lines come from the model's output transcript. Order turns by item ID, not arrival.
- Extraction: strict schema, default "unclear", quoted evidence for each medication and issue.
- One zod contract in /shared for both the model's structured output and dashboard types. Separate call status events.
- Enforce consent on the server.
- Seed several days of history and add "simulate next day".
- One server, one ngrok tunnel. Bring a phone hotspot.

## Judging
- Codex use is the weakest criterion as planned. Show one prompt, diff and passing tests on a slide.
- Pitch as a sibling coordination layer, not an AI calling bot. Stay in Health and Wellness; the cost split is too thin for Financial Inclusion.
- One three-minute story, then one "also built" slide.
- Expect: "will she answer a robot daily?" and "what if it misses an emergency?". Answer: a recorded greeting from a child, consent shown first, not an emergency service, red-flag words prompt 1669 and alert every sibling.
- Quick interviews with Bangkok adult children would give real quotes for impact.
