# Prompt 8: call director (rebound, guarded hang-up, short replies) (Codex)

```
The browser check-in call is fragile. In live tests: (1) the AI ended the call right after the elder said "สะดวกค่ะ" (it is convenient to talk); (2) any background noise cuts the AI off and it then goes silent for good; (3) replies are too long. Add a deterministic call director so the conversation always gets back on task. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact event names, function-call output format, per-response instructions and session fields. Do not guess.

1. Pure, unit-tested module voice/src/call/director.ts:
   - State: the list of topics still to cover: "feeling", one "medication:<name>" per elder.expectedMedications, "problems", "appointments". Plus counters for rebounds.
   - nextTopic(state) returns the next uncovered topic, with a short Thai hint for the caller (for example "ถามว่าทานยา Amlodipine แล้วหรือยัง").
   - canEnd(state, reason, lastElderText) allows ending only if: reason is "emergency"; or reason is "completed" and no topics remain; or reason is "declined" and the last elder turn contains a clear refusal from an exported list (ไม่สะดวก, ไม่ว่าง, ไว้ทีหลัง, ไม่คุย, not now, no, later). Affirmations such as สะดวก, ได้, ค่ะ never count as a refusal.
   - Decide rebounds: given timestamps of speech stopped, response started and AI interrupted, return whether to send a rebound and which instruction. Cap rebounds at 3 in a row; reset when a normal response happens.

2. Session (voice/src/call/session.ts):
   - Replace the end_check_in tool with end_check_in({ reason: "completed" | "declined" | "emergency" }).
   - Add a tool topic_done({ topic: string }) that the caller calls right after the elder confirms a topic. Describe the valid topic ids in the tool description.
   - Limit each response's output length using the session's max output tokens field (about 150 tokens).
   - Turn on input noise reduction if the API supports it (for example near-field). Keep semantic VAD with low eagerness.

3. Browser wiring (voice/src/call/browser.ts):
   - On topic_done: mark it covered and return a function call output naming the next topic.
   - On end_check_in: if canEnd is false, do not hang up. Return a function call output like "Not finished. Next: <topic>. Ask one short question about it." and trigger a new response.
   - Rebound A (interrupted): if the AI's audio was cleared or its response cancelled, and no new response starts within 2.5 seconds after the elder's speech stops, send response.create with instructions: "You were cut off, maybe by background noise. If she said something, reply to it in one short sentence. Otherwise continue. Then ask one short question about <next topic>."
   - Rebound B (stalled): if the elder finished speaking and no response starts within 3 seconds, send the same kind of nudge.
   - Rebound C (elder silent): if the AI asked a question and the elder is silent for 10 seconds, nudge: "Ask the last question again in fewer, simpler words."
   - In debug mode (?debug=1), log every director decision to the console.

4. Instructions (voice/src/call/instructions.ts): keep the greeting, ค่ะ/คะ rule, confirmation rule, no-advice and emergency rules. Add:
   - Every turn is at most one short sentence plus one short question. About 15 Thai words. No lists, no explanations.
   - "สะดวกค่ะ" or "ได้ค่ะ" after the greeting means yes, start the check-in.
   - Call topic_done after each confirmed topic. Only call end_check_in when the director allows it, with the right reason.

5. Extraction:
   - In the evidence guard: if mood evidence is not valid, set mood.score to null too.
   - In the extraction instructions: score mood only from what she says about how she feels. Willingness to talk ("สะดวก", "ได้") is not mood.

6. Tests for director.ts (topics, canEnd including "สะดวกค่ะ" not being a refusal, rebound decisions and the cap) and the mood guard. Run typecheck and tests, then commit with a clear message.
```
