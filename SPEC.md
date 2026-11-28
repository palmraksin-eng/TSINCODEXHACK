# Build: Doo (ดู) — AI check-in calls + caregiver copilot for Thai elders

You are building a hackathon prototype in about 5 hours, together with me and my team. Read `AGENTS.md` and `engine/README.md` first. The `engine/` folder (Python package `ser_engine`) already exists and is tested. **Reuse it, don't rewrite it.**

## 0. How we work together

Keep this loop simple and predictable. We're short on time and reading on laptops in a busy room.

### Start with a preflight check (before writing any code)

1. Check the machine: Python 3.11+, Node 18+, `ffmpeg`, `make`, `git`. Run the engine tests (`cd engine && python -m pytest -q`).
2. Check `.env` for `OPENAI_API_KEY`. If it's missing, say so and plan to build in mock mode until I give you one.
3. Read sections 1–8 below and list **anything you need from me** to finish the whole build: keys, decisions, Thai wording, assets, anything unclear or contradictory in this spec.
4. Send me that list as numbered questions, then **wait for my answers**.

### Ask me whenever you need something

**Stop and ask** when:

- You need a credential, account or API key.
- A choice changes what the user sees or what happens in the demo.
- You need Thai wording (persona, screening questions, red-flag phrases, UI text).
- You're about to delete, overwrite or restructure something you didn't create in this session.
- The spec seems wrong, or two parts of it conflict.
- You've been stuck on the same problem for about 10 minutes.

**Don't ask** about small technical choices (library versions, file names, component structure). Pick the simplest option, note it in `CODEX_LOG.md`, and keep going.

**How to ask:** numbered questions, each with your recommended answer, so I can reply in a few words:

```
1. Chart library: Recharts or plain SVG? Recommend Recharts (faster).
2. No OPENAI_API_KEY yet. Build Phase 3 in mock mode first? Recommend yes.
```

If I reply **"defaults"**, go with all your recommendations.

### Short replies I'll use

| I say | You do |
|---|---|
| `next` | Start the next phase |
| `defaults` | Accept all your recommended answers and continue |
| `1 yes, 2 b` | Use those answers to your numbered questions |
| `fix: <problem>` | Fix that, re-run tests, report back, then wait |
| `skip <thing>` | Drop it, note it in the log, carry on |
| `status` | Print what's done, what's next, and anything blocking |
| `pause` | Stop after the current step and summarise |

### At the start of each phase

Tell me in 3 lines what you're about to build, and ask for anything that phase needs that you don't have yet.

### At the end of each phase

Run the tests, commit with a clear message, append an entry to `CODEX_LOG.md`, then reply in exactly this shape and **wait for me**:

```
Phase N done: <one line>
Run it:  <the exact commands>
Check:   <what to click or look at to confirm it works>
Decided: <choices you made on your own, one line each>
Need from you: <numbered questions with recommended answers, or "nothing">
Next:    Phase N+1, <one line>. Reply "next" to start.
```

### When two of us work in parallel

If I say a phase runs in parallel (Phase 2 and Phase 3 can), keep each on its own git branch, avoid editing the other branch's files, and tell me exactly what to merge and in what order.

---

## 1. The product in one paragraph

Thailand has about 14 million people aged 60+, more and more of them living alone, and nowhere near enough care managers. **Doo (ดู)** has two parts that share one database:

- **Outbound call agent.** A warm Thai voice assistant phones elders every day. It chats with them as a companion against loneliness, checks they took their medicine, runs short screening questions, and records the elder's voice so `ser_engine` can track changes in mood over time.
- **Caregiver copilot.** A web dashboard where one caregiver or care manager supervises many elders. Its core is a **triage queue** that says who needs a human first today, and why.

The call agent produces the data, and the copilot acts on it. When someone needs more help than the system can give, the copilot drafts a **referral to the local council / care manager** for a human to approve.

## 2. Stack (keep it boring and fast)

- **Backend:** Python 3.11+, FastAPI, SQLite via SQLModel (or SQLAlchemy). Imports `ser_engine` directly.
- **Frontend:** Vite + React + TypeScript + Tailwind. Recharts for charts.
- **Voice:** the OpenAI Realtime API, speech-to-speech, in the browser over WebRTC. **Check the current OpenAI docs** for the model name and connection flow. The backend mints an ephemeral client key; never send `OPENAI_API_KEY` to the browser.
- **Post-call extraction:** an OpenAI text model with **Structured Outputs** (strict JSON schema).
- **Audio conversion:** `ffmpeg` to turn browser recordings into 16 kHz mono WAV for `ser_engine`.
- One command to run everything: `make dev`. Also include `make seed` and `make test`, plus a `.env.example`.

```
/engine        existing ser_engine package (do not modify scoring without running its tests)
/backend       FastAPI app: models, API, call pipeline, triage, digest, referral
/frontend      React dashboard + in-browser "call" page
/scripts       seed data, demo helpers
CODEX_LOG.md   running log of what you built each phase
```

### Mock mode is mandatory

If `OPENAI_API_KEY` is missing, or `MOCK_MODE=1`, everything must still work end to end. The call page plays a **scripted Thai conversation** using the WAV clips in `engine/samples/` plus a canned transcript. The rest of the pipeline (extraction stub, `ser_engine`, triage update) runs for real. The live demo must never depend on the venue wifi.

## 3. Data model

```
Elder         id, name_th, nickname_th, age, sex, province, district, subdistrict,
              phone, lives_alone (bool), language_notes, interests[] (e.g. "grandchildren",
              "temple", "Thai dramas"), consent_recorded_at, opted_out (bool), created_at
Caregiver     id, name, role (family | volunteer | care_manager), phone, area
Assignment    caregiver_id, elder_id
FamilyContact id, elder_id, name, relation, channel (line | email | sms), handle,
              digest_consent (bool)
Medication    id, elder_id, name, dose_text (exactly as prescribed, free text), times[] (HH:MM),
              with_food (bool), pill_description_th (colour/shape, for confirmation),
              pills_remaining, prescribed_by, active
DoseEvent     id, medication_id, scheduled_at, status (taken | missed | unknown),
              source (call_self_report | call_confirmed | caregiver_witnessed), call_id?
Call          id, elder_id, started_at, ended_at, answered (bool), mode (live | mock),
              transcript_th, summary_th, summary_en, extraction_json, ser_verdict_json,
              red_flags[], duration_s
MoodPoint     id, elder_id, call_id, ts, concern_score, status, top_emotion,
              flags_json   (copied from the ser_engine verdict)
Screening     id, elder_id, call_id, kind (falls | cognition), answers_json, result
              (clear | follow_up), notes
Note          id, elder_id, author_id, text, created_at, source (typed | dictated | ai_handover)
Alert         id, elder_id, kind, severity (info | watch | urgent), reason, created_at,
              resolved_at?, resolved_by?
Referral      id, elder_id, created_at, reason, needs[], urgency, draft_th, draft_en,
              status (draft | approved | sent_mock | declined), approved_by?, approved_at?
Digest        id, elder_id, week_start, body_th, body_en, status (draft | sent_mock)
```

## 4. Copilot features

### 4.1 Triage queue (home page, the most important screen)

A ranked list of elders: "who needs a human first today". Each row shows the elder's name, a **priority score**, and **2–3 plain-language reasons**, for example "Sadness trend up 3 calls in a row", "Missed evening Amlodipine twice", "Fall reported Tuesday".

Rank with an explainable weighted sum (keep the weights in one config file):

| Signal | Weight |
|---|---|
| Open urgent alert or red flag | +100 |
| `ser_engine` status `alert` / `watch` | +40 / +15 |
| Missed-call streak (3 or more) | +30 |
| Missed doses, last 3 days | +8 each, capped at 32 |
| Screening result `follow_up` (last 14 days) | +20 |
| Pending referral draft | +15 |
| Days since a human contact | +2 per day, capped at 20 |

Clicking a row opens the elder page. Buttons: "Mark contacted", "Resolve alert", and "Call now" (which opens the call page for that elder).

### 4.2 Medication tracker (elder page)

- The schedule is entered by the caregiver. **The app never suggests, calculates or changes doses**; it only tracks adherence against `dose_text` as prescribed.
- A 7-day grid of dose events with source icons (self-reported vs confirmed vs witnessed).
- Adherence % over 7 and 30 days, a **refill countdown** (`pills_remaining` / doses per day), and an alert when it's 5 days or fewer.

### 4.3 Happiness tracker (elder page)

- A line chart of `concern_score` per call, with a shaded band for that elder's normal range, and points coloured by status.
- Clicking a point shows that call's summary, the top flags in plain language, and the transcript.
- A fixed caption: "Trend, not diagnosis. Changes compared with this person's own usual calls."
- Show "Building baseline (n/3)" until 3 calls exist.

### 4.4 Falls and dementia screening (elder page + call agent)

Short **screening prompts, not diagnosis**. Results are `clear` or `follow_up`, and `follow_up` creates a `watch` alert recommending a clinician visit.

- **Falls**, weekly: three key questions (in the past year have you fallen? do you feel unsteady when standing or walking? do you worry about falling?), plus "any falls since we last spoke?". Any "yes" means `follow_up`; a fall since last call means `urgent`.
- **Cognition**, monthly: orientation (day of week, month), 3-word delayed recall (say 3 words early in the call, ask for them near the end), and one short story-recall question. Track the score as a trend; a drop of 2 or more against that elder's previous result means `follow_up`.
- Don't use copyrighted instruments (e.g. MMSE). Keep the question text in a config file so our Thai teammate can edit the wording.

### 4.5 Family digest

- Weekly, per elder, Thai first with English below: calls answered, mood trend in one sentence, medication adherence, anything that needs attention, and one warm human detail from the calls (e.g. "She talked about her granddaughter's graduation").
- Only for family contacts with `digest_consent = true`, and only if the elder consented to sharing.
- Preview in the UI with Edit and "Send" buttons. Send is **mocked** (logged, status `sent_mock`).

### 4.6 Notes (elder page)

Free-text notes per elder, plus an **AI handover brief** button: "what changed since the last human contact", in 5 bullets, generated from records.

## 5. Outbound call agent

### 5.1 Conversation (Realtime API system prompt)

Write the agent's instructions in a separate file `backend/agent/persona_th.md` so we can tune them without touching code. Requirements:

- **Warm, unhurried, polite Thai.** Correct kinship terms from the elder's record (ยาย / ตา / ป้า / ลุง / คุณ + nickname) and polite particles. Short sentences, a slow pace, patience with repetition and hearing difficulty. Our Thai teammate will refine the wording.
- **Honest about being an AI.** Natural and human-sounding, but it introduces itself as an AI assistant from the care service on the first call, and confirms it whenever asked. It never claims to be a person.
- **Companion first, checklist second.** Open with something personal from `interests` or the last call summary. Let the elder talk; at least half the call is their time. Gently encourage real-world connection where natural (calling family, temple events, the local elderly club). Never discourage the elder from talking to people, and never suggest the AI can replace them.
- **Weave the checks in conversationally, in this order:** how they're feeling → medication → (if due) screening → anything they need → a warm goodbye with a mention of the next call.
- **Medication check closes the loop.** Don't just ask "did you take it?" Ask which one, or what it looks like (use `pill_description_th`), or invite them to go and take it now. **No medical advice, no dose changes, no diagnosis.** If asked something medical, say a nurse or doctor will follow up, and log it.
- **Target length** 3–6 minutes; let it run longer if the elder is enjoying the conversation.

### 5.2 Red flags: deterministic, not model judgement

Watch the live transcript (Realtime input transcription events) for a configurable keyword list. **Our Thai teammate must review this list.** Starter list:

| Meaning | Thai |
|---|---|
| chest pain | เจ็บหน้าอก |
| can't breathe / difficulty breathing | หายใจไม่ออก, หายใจลำบาก |
| fell | หกล้ม, ล้ม |
| wants to die / doesn't want to live / suicide | อยากตาย, ไม่อยากอยู่แล้ว, ฆ่าตัวตาย |

On a match:

- **Medical red flags:** the agent calmly tells the elder help is being arranged and to call **1669** (emergency medical services) if it's severe. The backend creates an **urgent** alert immediately, before the call ends.
- **Self-harm language:** the agent responds with care, stays with them, and gives the **1323** mental health hotline. Create an **urgent** alert immediately for a human to call back.
- Everything is logged on the Call.

### 5.3 Post-call pipeline

1. Upload the elder-side audio (record the local mic track with `MediaRecorder` during the call). Convert it with ffmpeg to 16 kHz mono WAV, apply `ser_engine.audio.phone_sim` only if the audio is not already narrowband, then run `ser_engine.features.prosody` and `ser_engine.backends.SklearnBackend("engine/models/thaiser_phone.joblib")`.
2. Build the verdict with `ser_engine.baseline.flatten(...)` + `score(history, current, prior_statuses)`, loading that elder's history **from SQLite**. Exclude prior `alert` calls from history, as the engine does. Store a `MoodPoint`.
3. **Delete the raw audio file** once features are extracted. Keep features, transcript and verdict only.
4. Run structured extraction on the transcript (strict JSON schema): `meds[] {medication_id, status, evidence_quote}`, `self_reported_mood`, `loneliness_signals[]`, `screening_answers {...}`, `needs[]` (e.g. "help with shopping", "no one to take me to hospital"), `medical_questions[]`, `summary_th`, `summary_en`, `warm_detail`.
5. Write DoseEvents, Screening, Alerts, and recompute the triage queue. The dashboard updates **live** (polling every 3 s is fine).
6. **Missed calls:** `answered=false` is logged; 3 in a row creates a `watch` alert for the family contact or volunteer to check in person.

### 5.4 Referral to the local council / care manager (human approval required)

When extraction or alerts show the elder needs more care than the service gives (e.g. `needs[]` includes daily help, repeated falls, an urgent alert, or 3+ missed calls with no family reachable), create a **Referral draft**:

- Addressed to the local administrative organisation (อบต. / เทศบาล) and the area's care manager, using the elder's subdistrict.
- Contains **only the minimum necessary data**: name, location, the specific need, urgency, and the caregiver to contact. No transcripts, no emotion scores.
- Thai draft plus English translation, shown in the copilot with Approve / Edit / Decline.
- **Nothing is sent without a human clicking Approve.** Sending is mocked (`sent_mock`, logged). This is deliberate: the emotion model has a known false-alert rate, so a person always decides before anyone outside the care team is contacted.

## 6. Seed data (`make seed`)

8 elders across Khon Kaen, Chiang Mai, Songkhla and Nakhon Ratchasima, with Thai names and nicknames (e.g. ยายสมศรี, ตาบุญมี, ป้าลำดวน, ลุงสมชาย), 1–3 medications each, 2–3 weeks of call history, 2 caregivers, and family contacts.

Generate **realistic** mood histories by running `ser_engine` on clips from `engine/samples/` (or `python -m ser_engine demo` output in `engine/results/demo_timeline.json`). Spread the cast so the queue tells a story:

- 1 elder in a clear decline: sadness trend up, missed doses → top of the queue.
- 1 with a fall reported this week.
- 1 with 3 missed calls.
- 1 with a refill due.
- The rest stable.

## 7. Phases (stop after each)

**Phase 0 (target 30 min): scaffold.** Monorepo layout, Makefile, `.env.example`, FastAPI `/health`, Vite app shell, `engine/` importable from the backend, `make test` runs the engine tests plus a backend smoke test. *Done when:* `make dev` serves both apps and `make test` is green.

**Phase 1 (45 min): data + API.** Models, migrations-on-start, CRUD and read endpoints the UI needs, triage scoring in `backend/triage.py` with unit tests, and the seed script. *Done when:* `GET /api/triage` returns the seeded elders in the story order above, each with reasons.

**Phase 2 (75 min): copilot UI.** Triage queue, elder page (medication tracker, happiness chart, screening, notes + AI handover brief), family digest preview, referral approval panel. Clean, calm, readable design. English UI with Thai content and names; Thai transcripts shown with the English summary alongside. *Done when:* every feature in section 4 is clickable against the seed data.

**Phase 3 (75 min, can run in parallel): call agent.** `/call/:elderId` page with a big call button, live captions, and an end-call button; persona file; red-flag watcher; MediaRecorder upload; the full post-call pipeline; **mock mode**. *Done when:* a mock call for the declining elder pushes her further up the queue with new reasons, with no API key set.

**Phase 4 (45 min): integration and escalation.** Live dashboard refresh, referral drafts generated from real call outcomes, missed-call ladder, family digest generated from real data. *Done when:* one live call → transcript → verdict → triage change → referral draft → approve, all on screen.

**Phase 5 (30 min): demo hardening.** A `DEMO.md` click-by-click script for the 3-minute pitch, a reset-demo command that restores seed state, README with architecture diagram (Mermaid), and a finished `CODEX_LOG.md`. Fix only demo-breaking bugs.

## 8. Ground rules

- Follow section 0: ask when you're blocked or a choice is mine to make; otherwise pick the simplest option that keeps the demo path working, log it, and carry on.
- Don't add heavy dependencies without saying why in the log.
- Never commit secrets. Keys only in `.env`.
- Keep the engine's tests green; if you change `ser_engine`, re-run `python -m pytest -q` in `engine/`.
- Privacy defaults throughout: consent captured on first call, per-elder opt-out respected everywhere, no raw audio retained, minimum data in referrals.

**Start with the preflight check in section 0 now. Don't write code until I've answered your questions.**
