# Prompt 9: live diagnostics on the demo check-in page (Codex)

```
The AI on the browser check-in sometimes stops mid-sentence. Add live diagnostics to the demo check-in page so we can see why, and fix the output cap. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact event names and the fields on response.done. Do not guess.

1. Fix the cap (voice/src/call/session.ts): max_output_tokens: 150 counts audio tokens and cuts replies off after a few seconds. Change it to 1500. Brevity is handled by the instructions.

2. Diagnostics panel in voice/public/call.html and voice/src/call/browser.ts, shown under the call buttons:
   - Microphone level meter: a horizontal bar driven by a Web Audio AnalyserNode on the microphone stream (RMS level, updated with requestAnimationFrame). Mark a faint line where speech usually starts.
   - AI output level meter: the same, on the remote audio stream from the peer connection.
   - Three status lights, each with a label and the time it last changed:
     - "You are speaking (server heard you)": on between input_audio_buffer.speech_started and input_audio_buffer.speech_stopped.
     - "AI is speaking": on between output_audio_buffer.started and output_audio_buffer.stopped or cleared.
     - "AI was cut off": flashes when output audio is cleared or a response ends cancelled or incomplete.
   - "Last response ended": show the response.done status and its reason (for example completed, cancelled because a turn was detected, or incomplete because of the output token limit). This is the key clue.
   - "Director": show the current next topic, the topics covered, and the last director decision (rebound sent, end refused, and so on).
   - Event log: the last 30 Realtime event types with a timestamp, newest first, in a small scrollable box. Show it always, not only in debug mode.
   - Last error: the latest Realtime error message.

3. Keep it plain HTML and CSS, readable on a laptop, and make sure the meters stop when the call ends. Run typecheck and tests, then commit with a clear message.
```
