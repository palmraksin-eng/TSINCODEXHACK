# Prompt 5: phone call via Twilio (Codex) — needs an upgraded Twilio account

```
Add the real phone call path to /voice, reusing /voice/src/call/instructions.ts, transcript.ts and finish.ts. Read AGENTS.md first. Do not change /shared, /web or /rules.

Check the current Twilio Media Streams docs and the OpenAI Realtime docs for exact message formats and event names. Do not guess them.

1. POST /calls/start: uses the Twilio REST API (official "twilio" package) to place an outbound call
   - from TWILIO_PHONE_NUMBER to DEMO_ELDER_PHONE
   - with Url `${PUBLIC_BASE_URL}/twilio/voice?callId=<id>`
   - and a status callback to `${PUBLIC_BASE_URL}/twilio/status` for initiated, ringing, answered and completed.
   Returns { callId }.

2. POST /twilio/voice returns TwiML with <Connect><Stream url="wss://<PUBLIC_BASE_URL host>/media-stream"> and passes callId and elderId as stream custom parameters. Validate the Twilio request signature using TWILIO_AUTH_TOKEN.

3. /media-stream: bridge Twilio and the OpenAI Realtime API over a server-side WebSocket.
   - Configure the realtime session with buildInstructions, input audio transcription on, and G.711 mu-law audio in and out, so no resampling is needed.
   - Forward Twilio media payloads into the realtime input audio buffer, and forward realtime audio output back to Twilio as media messages on the same streamSid.
   - Barge-in: when the realtime API reports the caller started speaking, send Twilio a "clear" message and truncate the AI's current reply at the point played.
   - Feed every realtime event into the transcript collector.
   - On Twilio "stop" or socket close, call finishCall.

4. POST /twilio/status: map Twilio call statuses to CallStatusEvent from @care/shared. For no-answer, busy or failed, deliver a CallRecord with status "no_answer" or "failed", an empty transcript and extraction null, using the same delivery as finishCall. Also POST the CallStatusEvent to `${WEB_BASE_URL}/api/call-status` when WEB_BASE_URL is set.

5. Add a "call:demo" script that calls POST /calls/start on the local server.

Tests: the Twilio status mapping, and the bridge's audio forwarding with fake sockets. Done when npm run typecheck and npm test pass. Commit with a clear message.
```
