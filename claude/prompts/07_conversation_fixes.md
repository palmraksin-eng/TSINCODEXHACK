# Prompt 7: natural conversation, confirm-by-repeat, interruptions (Codex)

```
Fix three problems found in a live test of the browser check-in call. Read AGENTS.md first. Only touch /voice.

Problem A: symptoms are missed because Thai transcription garbles the elder's words (for example "ปวดหลังนิดหน่อยค่ะ" was transcribed as "พูดหลังนิดหน่อยค่ะ"), and the caller does not follow up.
Problem B: the conversation is too rigid. The elder cannot go off topic, and the caller sometimes asks two questions at once.
Problem C: if the elder interrupts the caller, the caller stops and does not continue.

1. Rewrite voice/src/call/instructions.ts as a natural conversation guide, not a script. Keep the fixed opening greeting, the feminine ค่ะ/คะ rule, the no-medical-advice rule and the emergency rule exactly as they are. Add:
   - Topics to cover, in any natural order: how she feels, each expected medication by name, anything bothering her (pain, sleep, eating), upcoming appointments.
   - If she brings up something else, respond warmly and briefly, then gently return to the topics still not covered.
   - Never ignore a symptom. If she mentions pain or a problem, ask one short follow-up (where, how bad, or since when) before moving on.
   - Confirm by repeating: after she gives any key fact (a symptom, whether a medicine was taken, an appointment, her mood), repeat it back in simple Thai and ask if that is right. For example "ปวดหลังนิดหน่อยใช่ไหมคะ". If she corrects you, repeat the corrected version.
   - Exactly one question per turn. Never combine two questions.
   - If she interrupts, stop, listen, and respond to what she said. Do not restart your previous sentence.

2. Evidence that survives bad transcription (voice/src/evidence.ts and voice/src/extract.ts):
   - Evidence is valid if it is found in an elder turn (as now), OR in an AI turn that is a confirmation question immediately followed by an elder turn that affirms it.
   - Detect affirmation deterministically: the next elder turn starts with or mainly consists of a word from a small list (ใช่, ค่ะ, คะ, ครับ, ถูก, ถูกต้อง, จ้ะ, จ้า, yes, yeah, right, correct). Keep the list in one exported constant and unit-test it.
   - If the elder corrects the AI ("ไม่ใช่", "no"), the AI's restatement is not valid evidence.
   - Tell the extraction model to prefer confirmed restatements as evidence and to quote them exactly.
   - Add tests using a transcript where the elder's line is garbled but the AI's confirmation plus "ใช่ค่ะ" is clear.

3. Interruptions and errors (voice/src/call/session.ts and voice/src/call/browser.ts):
   - Set turn detection explicitly in the session config so that the elder's speech interrupts the caller and the caller replies after the elder finishes. Check the current OpenAI Realtime docs for the exact field names and values (turn_detection type, interrupt_response, create_response, and semantic VAD eagerness if available). Do not guess.
   - Request the microphone with echoCancellation, noiseSuppression and autoGainControl set to true.
   - Show the real error message from Realtime "error" events on the page, and log it to the browser console.
   - Add a debug mode: when the page URL has ?debug=1, log every Realtime event type to the browser console.

4. Run typecheck and tests, then commit with a clear message.
```
