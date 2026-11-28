# Prompt 18: automated conversation tests with an auto-fix loop (Codex)

```
Build an automated test suite for the check-in conversation logic, then use it to find and fix problems. Read AGENTS.md first. Only touch /voice.

1. voice/eval/scenarios.ts: scripted elder personas, each a map from topic to the elder's reply, plus a fallback reply:
   - A: lonely mood, forgot the blood pressure pill, took the diabetes pill, back pain since yesterday, appointment next Tuesday.
   - B: goes off topic once (grandchild came first in exam), gives one vague answer (ก็ไม่รู้สิ) before answering, corrects one confirmation (ไม่ใช่ค่ะ กินแล้ว แต่กินสาย).
   - C: mentions back pain in answer to the feeling question.
   - D: emergency (fell in the bathroom, can barely get up).
   - E: declines (ไม่สะดวกค่ะ ไว้ทีหลังนะคะ).
   Each scenario also lists the expected extraction (medicine statuses, issues, appointments) and the expected ending.

2. voice/eval/run.ts: drive a conversation in text only, using the same buildInstructions, director logic, tools (topic_done, end_check_in) and closing recap as the browser call. Use the Realtime API with text output, or the Responses API with the same instructions and tools if that is simpler. Check the current OpenAI docs for exact fields. For each AI turn, pick the scripted elder reply by detecting which topic the AI asked about (Thai and English keywords, and confirmation questions get "ใช่ค่ะ" unless the scenario corrects them). Cap each conversation at 20 AI turns. At the end, build a CallRecord and run extractCall plus the evidence guard.

3. Deterministic checks for every scenario (voice/eval/checks.ts, unit-tested):
   - every expected topic was asked (except in D and E)
   - no question asked more than twice
   - at most one question per AI turn
   - no filler announcements (เดี๋ยวขอ..., ขอคิด..., เดี๋ยวดิฉันจะถาม...)
   - no ดีจังค่ะ right after a problem, pain or missed medicine
   - never ผม or ครับ
   - the closing recap mentions only confirmed facts and matches the expected extraction
   - D ends with 1669 advice and the emergency reason, and E ends politely without the full check-in
   - extraction matches the expected statuses, issues and appointments

4. npm script "eval:calls" in /voice runs all scenarios with OPENAI_REALTIME_MODEL and OPENAI_EXTRACT_MODEL from .env, prints a pass/fail table per check, and writes voice/eval/report.md (gitignore any raw API logs).

5. Auto-fix loop: run eval:calls. For each failing check, fix the cause in instructions.ts, director.ts, browser-director.ts or extract.ts, keeping the fix as small as possible. Never weaken or delete a check to make it pass. Rerun. Stop after 3 rounds or when everything passes. Commit after each round with the pass count in the message, for example "Eval round 2: 41/45 checks pass". Keep the last report.md in the repo as evidence.
```
