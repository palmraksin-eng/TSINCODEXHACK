# Prompt 12: noise-proof turn taking and guaranteed recovery (Codex)

```
In live tests, a cough or outside noise cuts the AI off mid-sentence, and after a few interruptions it goes silent for good. Cause: after the greeting, voice/src/call/browser-director.ts switches turn detection to interrupt_response: true and create_response: true, so any detected sound cancels the reply, and nextRebound stops after MAX_REBOUNDS. Make the call noise-proof. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact event names and for conversation.item.delete and per-response instructions. Do not guess.

1. The AI always finishes speaking:
   - Keep turn detection at interrupt_response: false and create_response: false for the whole call. Remove every session.update that turns either of them back on.
   - Never cancel or clear the AI's audio because of incoming sound.

2. The app decides when to reply (browser-director.ts):
   - When the elder's speech stops, wait for conversation.item.input_audio_transcription.completed for that item.
   - If the transcript has real words, request a reply. Real words means at least 2 Thai or Latin letters after removing punctuation and whitespace. Filler such as "อืม" still counts, so the caller can gently prompt her.
   - If the transcript is empty or has no letters, treat it as noise: delete that conversation item with conversation.item.delete, do not reply, and log "ignored noise".
   - If no transcript arrives within 2 seconds of speech stopping, reply anyway so real speech is never lost.
   - If the AI is still speaking when a reply is due, queue it and send it as soon as the AI's audio stops. Only one reply can be pending at a time.

3. Guaranteed recovery (director.ts and browser-director.ts):
   - Reset the rebound counter after every normal completed reply, not only in some cases.
   - Silence guard: if neither side has spoken for 12 seconds and the call is not closing, send a response with per-response instructions: "Say exactly 'ขอโทษค่ะ ขอถามใหม่นะคะ' and then ask the current topic's question again in very simple words."
   - The call must never stay silent for more than about 15 seconds while it is active.

4. Simplify: if the current topic_turn flow makes the model ask permission with a tool call before re-asking a question, remove that extra round trip. Count the two-try limit from topic_done calls and director state instead. Keep topic_done, the guarded end_check_in and the app-controlled closing recap.

5. Diagnostics panel: show "ignored noise", "reply queued", "reply sent" and "silence guard" decisions.

6. Tests: noise transcript is ignored and deleted; a real transcript triggers exactly one reply; a reply during AI speech is queued until audio stops; the transcript timeout fallback; the silence guard; and the rebound counter reset. Run typecheck and tests, then commit with a clear message.
```
