# Prompt 11: app-controlled ending with a spoken recap (Codex)

```
Fix the end of the browser check-in and three small issues from the latest live test. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact event and field names.

1. App-controlled ending (director.ts and browser.ts):
   - In the test the caller said "เดี๋ยวขอปิดท้ายด้วยการสรุปนะคะ" (I'll close with a summary) and the call hung up straight away, because the model called end_check_in in the same response.
   - When the director decides the check-in is complete (all topics covered, or the model calls end_check_in with reason "completed" and canEnd is true), the app itself sends one final response.create with per-response instructions: "Give the closing now: one short sentence in simple Thai recapping what you will tell her children (each medicine taken or not, any problem, any appointment), then say goodbye warmly. Do not ask any more questions." Build the recap hint from the topics the director recorded.
   - Hang up only after that closing response's audio has finished playing (output audio stopped for that response), with a 15-second safety timeout.
   - Ignore any further end_check_in calls once closing has started. For "declined" and "emergency", keep the current behaviour but still wait for the spoken line to finish.
   - Show "Closing" as the director state in the diagnostics panel.

2. Pronoun (instructions.ts): never use ผม. Use ดิฉัน or leave the pronoun out.

3. Evidence (evidence.ts): evidence that is only an affirmation word or phrase (ใช่, ใช่ค่ะ, ค่ะ, yes and similar, from the existing affirmation list) is not valid on its own. In that case use the AI confirmation question that it answered as the evidence, if the confirmation rule allows it. Add a test with the appointment example: AI "มีนัดหมอวันอังคารใช่ไหมคะ", elder "ใช่ค่ะ".

4. Dates (extract.ts): pass the call date and its weekday into the extraction instructions, and tell the model to resolve relative days such as "วันอังคารหน้า" or "next Tuesday" into dateIso. Add a test with a mocked model that checks the prompt includes the weekday.

5. Run typecheck and tests, then commit with a clear message.
```
