# Prompt 19: don't lose answers after a cough (Codex)

```
In a live test, a cough plus the elder's answer were detected as one speech item. Its transcript came back empty, so the noise filter deleted the item (and her answer), and the caller stayed silent until the 12-second silence guard. The saved transcript also lost the greeting after the delete. Fix this with the smallest change. Read AGENTS.md first. Only touch /voice. Keep interrupt_response false and create_response false.

1. browser-director.ts, resolveTurn: when an elder item's transcript is empty or has no speech words, do NOT delete it. Request a reply with per-response instructions: "Listen to her latest audio. If she said words, reply to them briefly and continue the check-in. If it was only a cough or background noise, gently repeat your last question in a few words." Log "noise or unclear audio, asked to recover".
   Only delete an item if it is shorter than 300 ms of audio (check whether the speech events give start and end times) and its transcript is empty.

2. Faster recovery: after any unclear or noise item, if nothing has started playing within 5 seconds, send the recovery line (ขอโทษค่ะ ขอถามใหม่นะคะ plus the current question). Keep the 12-second silence guard for complete silence.

3. transcript.ts: make sure deleting or ignoring an item never drops other turns. If an item's previous_item_id points to a deleted item, link it to that item's predecessor. Add a test: greeting, deleted noise item, elder answer, AI reply gives all three remaining turns in order.

4. Add a test for resolveTurn: an empty transcript requests a recovery reply and does not delete.

5. Run typecheck and tests, then commit with a clear message.
```
