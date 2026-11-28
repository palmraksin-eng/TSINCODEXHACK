# Build: Doo (ดู) — one app, two dashboards (caretaker + family), with a built-in Thai call agent for elders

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

## 1. The product

Thailand has about 14 million people aged 60+, more and more of them living alone, and nowhere near enough care managers. **Doo (ดู)** is **one web app with two dashboards**, sharing one database and one signals engine:

- **Caretaker dashboard (`/care`).** For a family caretaker, village health volunteer or care manager supervising many elders. Its core is a **triage queue** that says who needs a human first today, and why.
- **Family dashboard (`/family/:elderId`).** For an elder's adult children, often working in Bangkok or abroad while their parent lives alone in the provinces. It answers "how is Mum today, and do I need to call her?", and lets them ask Doo to call her now.

The **call agent is built into both dashboards**, not a separate app. Doo phones the elder on a daily schedule, and a caretaker or family member can start a check-in call from the dashboard at any time, then follow it live. **The elder never needs a screen or an app: Doo just calls their phone.** The agent is a warm Thai voice companion against loneliness that also checks medicines, runs short screening questions, and records the elder's voice so `ser_engine` can track mood over time.

Elders whose family monitors them remotely still appear in the caretaker queue for their area's volunteer or care manager, so nobody falls outside the safety net. When someone needs more help than the system can give, Doo drafts a **referral to the local council / care manager**, and a human approves it before anything is sent.

### One signals engine for everything

Everything that judges risk lives in **one module, `backend/signals.py`**. The caretaker queue, the family dashboard, the live call agent and the escalation logic all call it; **nothing else re-implements a signal.**

- `red_flags(text) -> [RedFlag]`: deterministic keyword matching (section 5.2).
- `elder_signals(elder_id) -> Signals`: every triage input for one elder (ser_engine verdict, missed doses, missed-call streak, screening results, open alerts, pending referral, days since human contact).
- `priority(signals) -> (score, reasons[])`: the weighted sum in section 4A.1, with plain-language reasons.
- `apply_call_turn(call_id, text)`: runs during a call on every transcript turn (red flags, live signal update).
- `apply_call_outcome(call_id, extraction, ser_verdict)`: runs after a call and writes DoseEvents, Screening, Alerts and Referral drafts.

Each reason has two wordings from the same signal: **caretaker wording** ("Sadness trend up 3 calls in a row") and **family wording**, plain and warm, about their parent ("Mum has sounded more tired than usual this week", "แม่ฟังดูเหนื่อยกว่าปกติในสัปดาห์นี้"). Unit tests must show one input producing the same signals and reasons for both views. The family dashboard shows **three plain states** instead of scores: "Doing well", "Worth a call today", "Needs attention now".

## 2. Stack (keep it boring and fast)

- **Backend:** Python 3.11+, FastAPI, SQLite (stdlib `sqlite3` for the prototype; add an ORM only if the data layer outgrows the small schema). Imports `ser_engine` directly.
- **Frontend:** Vite + React + TypeScript + Tailwind. Use a small native SVG chart for the demo trends; avoid adding a chart dependency until the UI needs more than a simple line and baseline band.
- **Visual direction:** dark, high-contrast, metric-led cards and clear trend navigation, inspired by the WHOOP app's at-a-glance dashboard structure. Use Doo's own care-circle language, colors, and interaction flow; do not reproduce another product's screens or branding.
- **Voice:** the OpenAI Realtime API, speech-to-speech, in the browser over WebRTC. **Check the current OpenAI docs** for the model name and connection flow. The backend mints an ephemeral client key; never send `OPENAI_API_KEY` to the browser.
- **Post-call extraction:** an OpenAI text model with **Structured Outputs** (strict JSON schema).
- **Audio conversion:** `ffmpeg` to turn browser recordings into 16 kHz mono WAV for `ser_engine`.
- One command to run everything: `make dev`. Also include `make seed` and `make test`, plus a `.env.example`.

```
/engine        existing ser_engine package (do not modify scoring without running its tests)
/backend       FastAPI app: models, API, call pipeline, triage, digest, referral
/frontend      React app: caretaker dashboard, family dashboard, shared <CallPanel>, demo phone page
/scripts       seed data, demo helpers
CODEX_LOG.md   running log of what you built each phase
```

### Mock mode is mandatory

If `OPENAI_API_KEY` is missing, or `MOCK_MODE=1`, everything must still work end to end. The call panel plays a **scripted Thai conversation** using the WAV clips in `engine/samples/` plus a canned transcript. The rest of the pipeline (extraction stub, `ser_engine`, triage update) runs for real. The live demo must never depend on the venue wifi.

## 3. Data model

```
Elder         id, kinship_th (ยาย | ตา | ป้า | ลุง), given_name_th, family_name_th, nickname_th,
              age, sex, province, district, subdistrict,
              phone, lives_alone (bool), mode (caretaker | family_remote), checkin_time (HH:MM),
              language_notes, interests[] (e.g. "grandchildren",
              "temple", "Thai dramas"), consent_recorded_at, opted_out (bool), created_at
Caregiver     id, name, role (family | volunteer | care_manager), phone, area
              (family_remote elders are also assigned to their area's volunteer or care manager)
Assignment    caregiver_id, elder_id
FamilyContact id, elder_id, name, relation, channel (line | email | sms), handle,
              digest_consent (bool; weekly), daily_digest_consent (bool), dashboard_access (bool),
              summary_access (bool), medication_access (bool), mood_access (bool),
              flags_access (bool), transcript_access (bool; only if the elder agreed),
              consent_updated_at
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

## 4A. Caretaker dashboard (`/care`)

### Names on the caretaker dashboard

Everywhere on the caretaker dashboard (queue rows, elder page header, alerts, referrals), show the elder as **kinship term + given name, then the full name in brackets**: `{kinship_th}{given_name_th} ({given_name_th} {family_name_th})`, for example **ยายสมศรี (สมศรี แดง)** or **ลุงสมชาย (สมชาย เขียว)**. Put this in one shared `displayNameCare(elder)` helper so it's consistent. The family dashboard keeps using the family's own word for the parent ("แม่", "Mum").

### 4A.1 Triage queue (home page, the most important screen)

A ranked list of elders: "who needs a human first today". Each row shows the elder's name, a **priority score**, and **2–3 plain-language reasons**, for example "Sadness trend up 3 calls in a row", "Missed evening Amlodipine twice", "Fall reported Tuesday".

Ranked by `signals.priority()` (section 1). Keep the weights in one config file:

| Signal | Weight |
|---|---|
| Open urgent alert or red flag | +100 |
| Open watch alert (for example, a reported fall or refill due) | +20 |
| `ser_engine` status `alert` / `watch` | +40 / +15 |
| Missed-call streak (3 or more) | +30 |
| Missed doses, last 3 days | +8 each, capped at 32 |
| Screening result `follow_up` (last 14 days) | +20 |
| Pending referral draft | +15 |
| Days since a human contact | +2 per day, capped at 20 |

Clicking a row opens the elder page. Buttons: "Mark contacted", "Resolve alert", and "Call now", which opens the **call panel inside the elder page** (section 5). While a call is live, that elder's row shows a "On a call" badge and its reasons update as signals change.

### 4A.2 Medication tracker (elder page)

- The schedule is entered by the caregiver. **The app never suggests, calculates or changes doses**; it only tracks adherence against `dose_text` as prescribed.
- A 7-day grid of dose events with source icons (self-reported vs confirmed vs witnessed).
- Adherence % over 7 and 30 days, a **refill countdown** (`pills_remaining` / doses per day), and an alert when it's 5 days or fewer.

### 4A.3 Happiness tracker (elder page)

- A line chart of `concern_score` per call, with a shaded band for that elder's normal range, and points coloured by status.
- Clicking a point shows that call's summary, the top flags in plain language, and the transcript.
- A fixed caption: "Trend, not diagnosis. Changes compared with this person's own usual calls."
- Show "Building baseline (n/3)" until 3 calls exist.

### 4A.4 Falls and dementia screening (elder page + call agent)

Short **screening prompts, not diagnosis**. Results are `clear` or `follow_up`, and `follow_up` creates a `watch` alert recommending a clinician visit.

- **Falls**, weekly: three key questions (in the past year have you fallen? do you feel unsteady when standing or walking? do you worry about falling?), plus "any falls since we last spoke?". Any "yes" means `follow_up`; a fall since last call means `urgent`.
- **Cognition**, monthly: orientation (day of week, month), 3-word delayed recall (say 3 words early in the call, ask for them near the end), and one short story-recall question. Track the score as a trend; a drop of 2 or more against that elder's previous result means `follow_up`.
- Don't use copyrighted instruments (e.g. MMSE). Keep the question text in a config file so our Thai teammate can edit the wording.

### 4A.5 Family digest

- Weekly, per elder, Thai first with English below: calls answered, mood trend in one sentence, medication adherence, anything that needs attention, and one warm human detail from the calls (e.g. "She talked about her granddaughter's graduation").
- Only for family contacts with `digest_consent = true`, and only if the elder consented to sharing.
- Preview in the UI with Edit and "Send" buttons. Send is **mocked** (logged, status `sent_mock`).

### 4A.6 Notes (elder page)

Free-text notes per elder, plus an **AI handover brief** button: "what changed since the last human contact", in 5 bullets, generated from records.

## 4B. Family dashboard (`/family/:elderId`)

For an elder's adult children, checking on a parent who lives alone, usually from their phone in a spare minute. **Thai first** with an English toggle for the judges. Mobile-friendly, calm, no jargon. If a family member has more than one parent on Doo, show a small switcher at the top.

- **Today, at a glance.** The parent's photo or initial, one of the three plain states from section 1 ("Doing well" / "Worth a call today" / "Needs attention now"), and up to 3 reasons in family wording. E.g. "Mum missed her evening blood-pressure pill twice this week."
- **Ask Doo to call Mum now.** Starts a check-in call to the parent (the call panel, section 5, in `family` mode). While it runs, show its status ("Calling…", "Talking", "Ended") and live reason updates. After the call, show the summary and the warm detail. **Family members do not see live captions or transcripts** unless `transcript_access` is true, meaning the parent agreed.
- **Medicines.** This week's adherence per medicine as simple ticks and crosses, plus a refill reminder ("Amlodipine runs out in 4 days") with a "I'll sort it" button that marks it handled.
- **How Mum has been.** A gentle 2-week mood line with a shaded "usual" band and the caption "Trend, not diagnosis". Green means more positive, orange means near the usual pattern, and red means less positive. Under it, conversation highlights: the warm details from recent calls ("She told Doo about the temple fair on Sunday").
- **Suggestions and insights.** Short, deterministic, non-diagnostic ideas based only on sections this sibling is allowed to see, such as offering a kind check-in or coordinating a refill.
- **Help Doo be a better companion.** Family can set the daily check-in time and add things their parent loves talking about ("loves luk thung music", "proud of her grandson's football"). These feed `Elder.interests` and the agent's brief.
- **Red-flag banner.** If a red flag fires (section 5.2), a red banner appears at the top: what happened in one line, "Call Mum now" (a normal phone call from the family member), call **1669**, and call the local health volunteer. Also send a mocked LINE notification.
- **Weekly digest.** The family digest (4A.5) appears here as a card, with past weeks below it.
- **Daily digest.** A dated day summary appears only when the elder has granted `daily_digest_consent`. Its call, medicine, mood, and flag details are each filtered by the matching section permission.
- **Ask for extra help.** A button to request a referral to the local council (5.4). Doo then asks the parent for consent on the next call; nothing is drafted without the parent's yes.

### Consent and server-side visibility

The elder chooses permissions separately for each family contact. The server applies those permissions on every family API response; hiding a card in React is not access control. A contact without `dashboard_access` cannot load the family dashboard. For an allowed contact, the server returns only the sections enabled by `summary_access`, `medication_access`, `mood_access`, and `flags_access`. Transcript and live-caption access additionally requires `transcript_access`. `digest_consent` and the elder's sharing consent are both required before a digest is returned or sent. Missing or revoked permissions fail closed (403) and take effect on the next request. Caretaker access is governed by caregiver assignments, not family permissions.

The local demo has no real login. Its demo contact selector supplies a family-contact identity to the API so the same server checks can be demonstrated; this is a demo identity, not production authentication. A deployed version must map the authenticated sibling to their `FamilyContact` record before applying these checks.

### Demo phone page (`/phone/:elderId`)

There is no real phone line in the prototype, so this page stands in for the parent's phone. It shows an incoming-call screen ("ดู โทรมาค่ะ", "Doo is calling") with Answer and Decline, then a simple in-call screen. **The mic and audio for the elder run here.** Whoever speaks into this window plays the elder. The dashboards only start and follow the call. In production, this page is replaced by a real phone call over telephony, and the dashboards don't change. Declining or not answering counts as a missed call, using the same missed-call signal as both dashboards.

## 5. Call agent (built into both dashboards)

Calls are started from either dashboard by **one React component, `<CallPanel elderId mode="caretaker|family">`**, embedded in the caretaker elder page and in the family dashboard. Starting a call rings the elder's demo phone page (4B). The scheduler also rings it daily at `checkin_time`. The conversation itself (Realtime API session, mic, MediaRecorder) runs on the phone page; the panel shows call status, an end-call button, and live signal updates. In caretaker mode it also shows live captions and the signals as chips. In family mode it shows captions only if `transcript_access` is true.

**The agent works from the same signals the caretaker sees.** At call start, the backend loads `signals.elder_signals(elder_id)` and gives the agent a short brief: open reasons in plain words (e.g. "missed evening Amlodipine twice", "falls screening due", "sounded tired last call"), plus the last call's warm detail. The agent uses it to choose what to gently ask about. It never reads the brief out or mentions scores.

During the call, **every transcript turn goes to `signals.apply_call_turn()`**, so red flags and the caretaker queue update live, mid-call.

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

The phrases below are examples for review only. They are not active until the project owner supplies the reviewed Thai wording and it is entered in `backend/red_flag_terms.json`; the checked-in default stays empty until then.

| Meaning | Thai |
|---|---|
| chest pain | เจ็บหน้าอก |
| can't breathe / difficulty breathing | หายใจไม่ออก, หายใจลำบาก |
| fell | หกล้ม, ล้ม |
| wants to die / doesn't want to live / suicide | อยากตาย, ไม่อยากอยู่แล้ว, ฆ่าตัวตาย |

On a match:

- **Medical red flags:** the agent calmly tells the elder help is being arranged and to call **1669** (emergency medical services) if it's severe. The backend creates an **urgent** alert immediately, before the call ends.
- **Self-harm language:** the agent responds with care, stays with them, and gives the **1323** mental health hotline. Create an **urgent** alert immediately for a human to call back.
- **In the caretaker dashboard,** the urgent alert pins that elder to the top of the queue with the red flag as its first reason.
- **In the family dashboard,** the red-flag banner appears immediately (section 4B), and a mocked LINE notification goes to every family contact with `dashboard_access`.
- **On the call itself,** the agent says the help line out loud (1669 or 1323) and stays with the elder, as above.
- Everything is logged on the Call. Red-flag matching lives only in `signals.red_flags()`.

### 5.3 Post-call pipeline

1. Upload the elder-side audio (record the local mic track with `MediaRecorder` during the call). Convert it with ffmpeg to 16 kHz mono WAV, apply `ser_engine.audio.phone_sim` only if the audio is not already narrowband, then run `ser_engine.features.prosody` and `ser_engine.backends.SklearnBackend("engine/models/thaiser_phone.joblib")`.
2. Build the verdict with `ser_engine.baseline.flatten(...)` + `score(history, current, prior_statuses)`, loading that elder's history **from SQLite**. Exclude prior `alert` calls from history, as the engine does. Store a `MoodPoint`.
3. **Delete the raw audio file** once features are extracted. Keep features, transcript and verdict only.
4. Run structured extraction on the transcript (strict JSON schema): `meds[] {medication_id, status, evidence_quote}`, `self_reported_mood`, `loneliness_signals[]`, `screening_answers {...}`, `needs[]` (e.g. "help with shopping", "no one to take me to hospital"), `medical_questions[]`, `summary_th`, `summary_en`, `warm_detail`.
5. Call `signals.apply_call_outcome(...)` to write DoseEvents, Screening, Alerts and any Referral draft, then recompute the triage queue. Both dashboards update **live** (polling every 3 s is fine).
6. **Missed calls:** `answered=false` is logged; 3 in a row creates a `watch` alert for the family contact or volunteer to check in person.

### 5.4 Referral to the local council / care manager (human approval required)

When extraction or alerts show the elder needs more care than the service gives (e.g. `needs[]` includes daily help, repeated falls, an urgent alert, or 3+ missed calls with no family reachable), create a **Referral draft**:

- Addressed to the local administrative organisation (อบต. / เทศบาล) and the area's care manager, using the elder's subdistrict.
- Contains **only the minimum necessary data**: name, location, the specific need, urgency, and the caregiver to contact. No transcripts, no emotion scores.
- Thai draft plus English translation.
- **Who approves:** the referral needs **the elder's own consent first**. Doo asks on the next call ("Would you like us to ask the local council to arrange extra help at home?"), or the caretaker asks in person and records it. Then the caretaker, or for a `family_remote` elder their area's volunteer or care manager, approves it in the caretaker dashboard (Approve / Edit / Decline). Family members can **request** a referral from the family dashboard, but can't approve one.
- **Nothing is sent without a human clicking Approve.** Sending is mocked (`sent_mock`, logged). This is deliberate: the emotion model has a known false-alert rate, so a person always decides before anyone outside the care team is contacted.

## 6. Seed data (`make seed`)

8 elders across Khon Kaen, Chiang Mai, Songkhla and Nakhon Ratchasima, with Thai names and nicknames, 1–3 medications each, 2–3 weeks of call history, 2 caregivers, and family contacts.

**Family names are Thai colour words,** which also keeps the demo records visibly synthetic. Use exactly these:

| Shown on caretaker dashboard | kinship_th | given_name_th | family_name_th |
|---|---|---|---|
| ยายสมศรี (สมศรี แดง) | ยาย | สมศรี | แดง (red) |
| ลุงสมชาย (สมชาย เขียว) | ลุง | สมชาย | เขียว (green) |
| ตาบุญมี (บุญมี ขาว) | ตา | บุญมี | ขาว (white) |
| ป้าลำดวน (ลำดวน เหลือง) | ป้า | ลำดวน | เหลือง (yellow) |
| ยายมาลี (มาลี ฟ้า) | ยาย | มาลี | ฟ้า (sky blue) |
| ตาประเสริฐ (ประเสริฐ ม่วง) | ตา | ประเสริฐ | ม่วง (purple) |
| ป้าบัวผัน (บัวผัน ชมพู) | ป้า | บัวผัน | ชมพู (pink) |
| ลุงทองดี (ทองดี ส้ม) | ลุง | ทองดี | ส้ม (orange) |

Generate **realistic** mood histories by running `ser_engine` on clips from `engine/samples/` (or `python -m ser_engine demo` output in `engine/results/demo_timeline.json`). Spread the cast so the queue tells a story:

- 1 elder in a clear decline: sadness trend up, missed doses → top of the queue. **Make her `family_remote`** (ยายสมศรี, lives alone in Khon Kaen, daughter in Bangkok with `dashboard_access`, assigned to the area volunteer), so the demo can show the same signals in both dashboards.
- 1 with a fall reported this week.
- 1 with 3 missed calls.
- 1 with a refill due.
- The rest stable. Make 3 of the 8 `family_remote` in total, each with at least one family contact who has `dashboard_access`.

`make seed` is repeatable and resets only the demo database. Include `make simulate-next-day` (or an equivalent dashboard action) to advance the seeded family by one day deterministically: create the next scheduled call outcome, dose events, mood point and resulting alerts using fixed rules, without contacting a phone service or an external model. Re-running the same simulation must not duplicate that day's records.

## Pand implementation scope

Pand owns these four deliverables; implement them against the existing shared backend and React app:

1. **Rules engine:** one `backend/signals.py` source for fixed priority weights, reason generation, low-mood/missed-dose rules, and deterministic red-flag matching. For the demo, three consecutive low-mood days together with a missed dose raises a watch flag; urgent red-flag matches create an urgent alert immediately. Keep reviewed Thai terms in editable configuration, never model judgement. The reviewed Thai phrase list is pending from the project owner; do not invent or silently activate replacement phrases.
2. **Dashboard:** caretaker triage and elder details, plus the family view, showing call summaries, medication adherence, mood trends, and flags. The care-team medication journal is date-selectable and lets the team correct a scheduled dose to taken, missed, or unlogged; edits are attributed to the care team and never alter the prescribed schedule. Both views consume the same signals and records; family-facing wording is produced from those signals and no score is shown there.
3. **Consent:** per-sibling section permissions are managed from the Family view, not the Care Team dashboard. The backend checks permissions on every family response, including summaries, medication, mood, flags, transcripts, and digests. Denied fields stay absent from API responses even when a UI could request them.
4. **Seed data:** the eight-elder story in section 6, with 2–3 weeks of history, per-contact permissions, and a repeatable simulate-next-day action. Keep demo records visibly synthetic.

These are the Pand-owned slice of the broader roadmap; call transport, the live voice agent, and production authentication remain outside this slice. The API/data contracts must allow those components to integrate without implementing risk rules or consent filtering a second time.

## 7. Phases (stop after each)

**Phase 0 (target 30 min): scaffold.** Monorepo layout, Makefile, `.env.example`, FastAPI `/health`, Vite app shell with a landing page at `/` offering three buttons ("I'm a caretaker" → `/care`, "I'm family" → `/family/<demo elder>`, and a small "Open Mum's phone (demo)" → `/phone/<demo elder>`; no login for the demo), `engine/` importable from the backend, `make test` runs the engine tests plus a backend smoke test. *Done when:* `make dev` serves both apps and `make test` is green.

**Phase 1 (45 min): data, API and the signals engine.** Models, migrations-on-start, the endpoints the UI needs, **`backend/signals.py` with unit tests** (red flags, priority and reasons, both wordings agree), and the seed script. *Done when:* `GET /api/triage` returns the seeded elders in the story order from section 6, each with reasons, and the signals tests pass.

**Phase 2 (60 min): caretaker dashboard.** Everything in section 4A, clickable against seed data. English UI with Thai content and names; Thai transcripts shown with the English summary alongside. Leave a slot on the elder page where the call panel will go. *Done when:* every feature in 4A works on seed data.

**Phase 3 (75 min, can run in parallel with Phase 2): calls.** The demo phone page, `<CallPanel>`, persona file, live transcript turns through `signals.apply_call_turn()`, MediaRecorder upload, the full post-call pipeline, **mock mode**. Embed the panel in the caretaker elder page. *Done when:* starting a mock call for ยายสมศรี from the caretaker dashboard rings her phone page, and answering it pushes her further up the queue with new reasons, mid-call and after, with no API key set.

**Phase 4 (45 min): family dashboard and escalation.** Everything in section 4B, with `<CallPanel mode="family">`, the red-flag banner, transcript privacy, interests and check-in time, and the referral request → elder consent → caretaker approval flow. *Done when:* her daughter taps "Ask Doo to call Mum now", the phone page rings, and after the call both dashboards update; a red-flag phrase spoken on the phone page shows the banner on the family dashboard and pins her to the top of the caretaker queue.

**Phase 5 (30 min): integration and demo hardening.** Live refresh across both views, the missed-call ladder, family digest from real data, a `DEMO.md` click-by-click script for the 3-minute pitch (three windows side by side: Mum's phone, her daughter's family dashboard, and the volunteer's caretaker queue), a reset-demo command, README with a Mermaid architecture diagram, and a finished `CODEX_LOG.md`. Fix only demo-breaking bugs.

## 8. Ground rules

- Follow section 0: ask when you're blocked or a choice is mine to make; otherwise pick the simplest option that keeps the demo path working, log it, and carry on.
- Don't add heavy dependencies without saying why in the log.
- Never commit secrets. Keys only in `.env`.
- Keep the engine's tests green; if you change `ser_engine`, re-run `python -m pytest -q` in `engine/`.
- Privacy defaults throughout: consent captured on first call, per-elder opt-out respected everywhere, no raw audio retained, minimum data in referrals.

**Start with the preflight check in section 0 now. Don't write code until I've answered your questions.**
