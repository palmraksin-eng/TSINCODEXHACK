# Prompt 4: browser call (Codex) — demo path, needs no Twilio

```
Add a browser-based AI check-in call to /voice, so the demo works without a phone line. Read AGENTS.md first. Do not change /shared, /web or /rules. Reuse /voice/src/extract.ts and /voice/src/evidence.ts.

Use the OpenAI Realtime API over WebRTC from the browser, with a short-lived client secret minted by the voice server. Check the current OpenAI Realtime docs and the installed SDK for the exact endpoint, session fields and event names. Do not guess them. Read the realtime model and voice from env OPENAI_REALTIME_MODEL and OPENAI_REALTIME_VOICE, and add both to .env.example.

Shared pieces, in /voice/src/call/ (the phone path will reuse them later):
1. instructions.ts: buildInstructions(elder, siblings) returns the system prompt for the caller:
   - Open by saying, warmly and briefly, that it is an AI assistant calling on behalf of her family and that the call is recorded so the family can see a summary. Ask if now is a good time.
   - Speak polite, simple Thai by default, and switch to English if the person replies in English. Short sentences, slow pace, one question at a time.
   - Check in on: how she is feeling today, each medication in elder.expectedMedications by name, anything bothering her (pain, sleep, eating), and any upcoming appointments.
   - Keep the call under about 4 minutes and end kindly.
   - Never give medical advice or change medication.
   - If she mentions a fall, chest pain, trouble breathing, or a similar emergency: tell her to call 1669 now and that her family will be alerted, then end the check-in.
2. transcript.ts: a collector that turns Realtime events into TranscriptTurn[] (from @care/shared).
   - Elder turns come from the input audio transcription events. AI turns come from the output audio transcript events.
   - Order turns by conversation item order (item ids and their previous_item_id), not by event arrival time.
   - Keep it pure and unit-test it with a recorded sequence of events.
3. finish.ts: finishCall({ callId, elderId, startedAt, transcript }) builds a CallRecord with status "answered", runs extractCall then the evidence guard, validates with CallRecordSchema, and delivers it (see Delivery).

Server routes in /voice/src/index.ts:
- POST /browser/session returns a client secret for a realtime session configured with buildInstructions and input audio transcription switched on.
- POST /calls/:id/finish accepts { elderId, startedAt, transcript } and calls finishCall.
- Serve a static page at GET /call from /voice/public/call.html.

The page /voice/public/call.html (plain HTML and a small script, no framework):
- A big "Start check-in call" button and a "Hang up" button.
- Uses the client secret to open the WebRTC connection, plays the AI's audio, and sends the microphone.
- Shows a live transcript with AI and elder turns labelled.
- On hang up, posts the collected transcript to /calls/:id/finish and shows the returned summary, medication, mood, issues and appointments.

Delivery (agree the endpoint with Pand):
- POST the CallRecord as JSON to `${WEB_BASE_URL}/api/calls` when WEB_BASE_URL is set.
- Always also write it to /data/calls/<id>.json at the repo root (add /data to .gitignore), so nothing is lost if the dashboard is down.
- Add WEB_BASE_URL to .env.example.

Tests: transcript ordering and finishCall with extraction mocked. Done when npm run typecheck and npm test pass and a call from /call produces a CallRecord file. Commit with a clear message.
```
