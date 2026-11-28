# Prompt 17: simplify after prompt 16, fix the question loop and voice quality (Codex)

```
The last change made the browser check-in worse: the caller repeats the same question after a clear answer, and voice quality dropped. Do not revert any commits. Instead, simplify what is there. Read AGENTS.md first. Only touch /voice.

1. Commit the pending change in voice/src/call/instructions.ts (Thai name ยาโรคเบาหวาน) with message "Use ยาโรคเบาหวาน so the voice pronounces it correctly".

2. Fix the question loop (director.ts and browser-director.ts):
   - The current topic_done gate requires a later elder turn in the transcript, but the elder's transcription often arrives after the tool call, so the gate rejects valid answers and the caller re-asks the same question.
   - Simplify the gate: accept topic_done if an AI turn in this call has asked about that topic. Do not require the elder's transcript to have arrived. Keep the rule that memory (last-call) facts never cover today's topics.
   - If topic_done is rejected, the function output must say which topic to ask about. Never send the same rejection twice for the same topic in a row: accept the second attempt.
   - Add a test reproducing the race: topic_done arrives before the elder's transcription, and it is accepted.

3. Voice quality (voice/src/call/session.ts): remove the output speed setting (speed: 1.05) so the voice uses its default.

4. Keep, but check they still work: the code-built closing recap from confirmed facts, the Metformin Thai name variants in extract.ts, and ?fresh=1 with "Memory: on/off" in the diagnostics panel.

5. Simplify instructions.ts: remove duplicate, overlapping or contradicting rules. Keep: the fixed greeting, ค่ะ/คะ and no ผม, neutral first questions, confirm only medicines, symptoms and appointments, one question per turn (a confirmation counts as the question), follow up on volunteered problems and do not ask them again, no filler announcements, the acknowledgement rule (after pain, a problem or a missed medicine use เข้าใจค่ะ or โอ๊ย เป็นห่วงเลยค่ะ, never ดีจังค่ะ), the memory follow-up, no medical advice, and the emergency rule. Aim for under 30 short lines.

6. Simplify the director the same way: remove any rule or timer that duplicates another, and list in the commit message what was removed.

7. Run typecheck and tests, then commit with a clear message.
```
