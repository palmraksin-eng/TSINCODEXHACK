# Prompt 14: neutral questions, real confirmations, reliable closing (Codex)

```
Fix three problems from the latest live test of the browser check-in. Read AGENTS.md first. Only touch /voice. Check the current OpenAI Realtime docs for exact event names.

Problem 1 (data quality, most important): the caller asked "ทานยาความดันแล้วใช่ไหมคะ" (you took your blood pressure pill, right?), a leading question. The elder's reply was transcribed as "อค่ะ", and extraction saved Amlodipine as taken with "อค่ะ" as evidence.
Problem 2: the caller no longer repeats key facts back for confirmation.
Problem 3: after the last topic was answered, no closing recap was spoken and the call hung up about 17 seconds later.

Fixes:
1. Neutral first questions, then confirm (instructions.ts and the director hints in director.ts):
   - The first question on each topic must be neutral and open, never leading. Medicines: "ทานยาความดันแล้วหรือยังคะ". Problems: "มีอะไรไม่สบายตัวไหมคะ". Appointments: "มีนัดหมอเร็วๆ นี้ไหมคะ". Feeling: "วันนี้รู้สึกอย่างไรบ้างคะ".
   - After her answer, always confirm by repeating it as a yes/no question ("ยังไม่ได้ทานยาเบาหวานใช่ไหมคะ"), and only call topic_done after she confirms. The "ใช่ไหมคะ" form is only for confirming, never for the first question.
   - If her answer is too short or unclear to repeat back, ask again once in simpler words (the two-try limit still applies).

2. Evidence quality (evidence.ts):
   - Evidence is not valid if, after removing Thai polite particles (ค่ะ, คะ, ครับ, นะ, จ้ะ, จ้า), whitespace and punctuation, it has fewer than 3 letters, or it is only an affirmation or a filler (อ, อืม, เอ่อ, อ้อ). Then apply the confirmation rule (an AI confirmation question followed by an affirmation) instead.
   - A medicine status taken or not_taken must be backed by valid evidence or a confirmed restatement. Otherwise it becomes unclear.
   - Add tests: "อค่ะ" after a leading question gives unclear; "ยังค่ะ" after "ทานยาเบาหวานแล้วหรือยังคะ" followed by the confirmation "ยังไม่ได้ทานยาเบาหวานใช่ไหมคะ" and "ใช่ค่ะ" gives not_taken.

3. Reliable closing (browser-director.ts):
   - When all topics are covered, request the closing recap once. If no audio for it starts within 4 seconds, request it once more with a simpler instruction ("Say goodbye in one short sentence, mentioning the key facts"). Only after that fails, hang up.
   - Ignore elder filler ("ฮิฮิ", "เอ่อ") during closing.
   - Hang up only after the recap's audio has finished, or after the retry fails.
   - Log an explicit end reason for every hang-up ("recap finished", "recap timeout", "declined", "emergency", "4-minute limit", "user hung up", "channel closed") in the diagnostics panel, the browser console, and the voice server console (send it with the /calls/:id/finish request and log it there; do not change the shared CallRecord contract).

4. Run typecheck and tests, then commit with a clear message.
```
