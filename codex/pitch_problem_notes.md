# Problem pitch notes

## Pitch line
Elderly care copilot. One sibling doesn't need to bear the responsibility of managing everything. Let AI do it for you.

## Stat lines to source (blank on purpose, do not invent)
- Invisible caregiving time: ...
- Caregivers who reduced work hours for care: ...
- Caregivers who stopped working entirely: ...
- Seniors who don't take their medication as prescribed: ...
- Hospital readmissions that are preventable: ...

Prefer Thai sources. Label non-Thai figures as such. Every number needs a source in the speaker notes.

## Thailand data from earlier research (re-check before use)
- 14.03M people aged 60+ (20.0%) in 2024.
- 12.9% of elders live alone (3.6% in 1994, 6.3% in 2002).
- ILO: up to 250,000 additional care workers needed by 2037.
- Internet use among 60+ rose from 18.2% (2017) to 69.3% (2024).
- Knodel: phone contact with children is common, so the gap is what calls don't reveal (a hypothesis to test).

## Pitch material from the build (technical story)
- **Built for how elders actually talk.** Elderly people cough, have the TV on, pause a lot and drift off topic. The call is designed for that:
  - The AI always finishes its sentence; background noise and coughs are detected and ignored instead of cutting it off.
  - If the line goes quiet, it recovers on its own ("ขอโทษค่ะ ขอถามใหม่นะคะ") and re-asks the question simply.
  - It answers off-topic chat warmly, then steers back to the check-in.
- **Confirm, don't trust speech recognition.** Thai speech recognition on elderly voices garbles words (in testing, ปวดหลัง "back pain" came out as พูดหลัง and "Sheikha"). So the AI repeats every key fact back ("ปวดหลังนิดหน่อยใช่ไหมคะ") and only records it once she says yes. The record cites her confirmed words as evidence.
- **Deterministic guardrails around the AI.** A call director (plain code, unit-tested) keeps a topic checklist, refuses to hang up early, limits retries to two per topic, and controls the closing recap. The AI handles language; the code decides what happens.
- **Honest extraction.** Anything unclear is recorded as "unclear", never guessed. Mood is only scored from what she says about her feelings.
- **Iterated with real test calls.** Each live test led to a fix (cut-off replies, double greeting, looping questions, early hang-up, noise). Good for the Codex slide: prompt → fix → retest.

## Why a phone call, not an app
- Elders don't have to learn anything: no app to install, no logging in, no typing, no small text, no reminders to fill in a tracker. They just answer the phone and talk.
- It works on any phone, including basic feature phones, and for people with poor eyesight, shaky hands or limited reading.
- Manual tracking apps rely on the elder (or a busy child) entering data every day, so they get abandoned. A daily call collects the same information through a normal conversation.
- Careful with the wording: internet use among Thais aged 60+ rose to 69.3% in 2024 (re-check source), so don't claim elders "can't use technology". The claim is that a conversation asks nothing of them, while an app asks them to do work.
