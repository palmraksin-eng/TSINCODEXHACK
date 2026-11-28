# Prompt 6: call quality fixes after the first live test (Codex)

```
Improve the browser check-in call after the first live test. Read AGENTS.md first. Only touch /voice.

1. Thai transcription (voice/src/call/session.ts):
   - Read the input transcription model from env OPENAI_TRANSCRIBE_MODEL (default "gpt-live-transcribe") and the language from OPENAI_TRANSCRIBE_LANGUAGE (default "th"). Pass the language to the transcription config.
   - If the transcription config supports a prompt or hint, pass a short one: "Thai conversation with an elderly woman about her health, medicines (amlodipine, metformin), mood and hospital appointments. May include some English."
   - Check the current OpenAI Realtime docs for the exact field names. Add both env vars to .env.example.

2. Caller persona (voice/src/call/instructions.ts):
   - The caller speaks as a woman and always uses the polite endings ค่ะ / คะ. Never use ครับ, and never mix endings.
   - Open with exactly this short greeting, then wait: "สวัสดีค่ะ คุณยาย ดิฉันเป็นผู้ช่วย AI ที่โทรมาแทนลูกๆ ของคุณยายนะคะ บทสนทนานี้จะถูกบันทึกเป็นข้อความให้ครอบครัวดูค่ะ ตอนนี้สะดวกคุยไหมคะ"
   - If an answer is unclear, ask again once in simpler words before moving on.
   - Replace "Explain that this demo cannot send an alert." with "Tell her that her family will be alerted right away."

3. Extraction summary (voice/src/extract.ts instructions):
   - The summary reports only what was actually said. No guessing what short or unclear answers mean.
   - If answers were unclear or a topic was not covered, say so plainly, for example "Medication was not discussed."

4. Update or add tests where behaviour changed. Run typecheck and tests, then commit with a clear message.
```
