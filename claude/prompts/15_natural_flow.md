# Prompt 15: make the call sound natural (Codex)

```
Make the browser check-in sound like a warm person, not a form. Keep all existing safety, noise-proofing, director and evidence behaviour. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact field names.

1. Instructions (voice/src/call/instructions.ts):
   - Never announce what you are about to do ("เดี๋ยวดิฉันจะถามเรื่องยาต่อนะคะ", "ขอคิดสักครู่", "เดี๋ยวขอฟังให้ชัด"). Just respond and ask.
   - Each turn is a brief natural acknowledgement plus at most one question, in one turn: for example "อ๋อ ดีจังค่ะ แล้วยาความดันทานแล้วหรือยังคะ". Remove the rule that gives acknowledgements and confirmations their own separate turns.
   - Vary acknowledgements: อ๋อ ค่ะ, ดีจังค่ะ, เข้าใจค่ะ, โอ๊ย เป็นห่วงเลยค่ะ (for problems). Do not repeat the same one twice in a row.
   - Confirm only facts the family acts on: each medicine, any symptom, any appointment. Do not confirm mood. Phrase confirmations warmly and briefly, for example "ยังไม่ได้ทานยาความดันเหรอคะ" or "ปวดหลังนิดหน่อยใช่ไหมคะ".
   - Calm, natural pace. Replace "speak slowly" with "speak calmly at a natural, gentle pace".
   - Call her คุณยาย. Use one small warm personal touch when it fits (her garden, her grandchildren), at most once per call.

2. Director hints (director.ts and browser-director.ts): rewrite per-response hints in natural language without topic ids, for example "Move naturally to her blood pressure pill (ยาความดัน). Ask if she has taken it yet." Keep the logic unchanged.

3. Responsiveness (browser-director.ts and session.ts):
   - Reduce the transcript wait fallback from 2 seconds to 1.2 seconds. Keep the noise filter.
   - If the Realtime API supports an output speech speed setting, set it to a natural rate (about 1.0 to 1.05). Do not slow it down.
   - The silence guard and the recovery line must not fire within 6 seconds of the greeting finishing.

4. Memory of the last call (new voice/src/call/memory.ts, used by session.ts):
   - Before creating the session, read the most recent answered CallRecord for this elder from data/calls/ (ignore unanswered ones and anything older than 7 days).
   - Build one short line for the instructions from its confirmed facts, for example: "Last call (yesterday): back pain since carrying a water bucket; forgot the blood pressure pill; doctor appointment Tuesday."
   - Instruct the caller to open, right after she agrees to talk, with one warm follow-up on the most important item from last time ("เมื่อวานคุณยายปวดหลัง วันนี้ดีขึ้นหรือยังคะ") before the usual topics. If there is no previous call, skip it.
   - Unit-test memory.ts with fixture CallRecords (most recent answered chosen, unanswered ignored, nothing older than 7 days).

5. Run typecheck and tests, then commit with a clear message.
```
