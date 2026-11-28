# Prompt 16: accuracy first (Codex)

```
Maximise the accuracy of the browser check-in. In the latest live test the caller never asked about the blood pressure pill, yet the spoken closing told the elder "ทานยาความดันแล้ว" (you took your blood pressure pill). Fix this and the related problems. Keep noise-proofing, memory and natural phrasing. Read AGENTS.md first. Only touch /voice.

1. A topic only counts if it was asked and answered in this call (director.ts, browser-director.ts):
   - Accept topic_done for a topic only if, in this call's transcript, an AI turn mentions that topic (medicine by its Thai or original name; problems; appointments; feeling) and a later elder turn answers it. Otherwise reject it with a function output telling the caller to ask about it now.
   - Facts from the memory line are last-call facts. They never cover a topic for today. The memory follow-up question counts for today only if she answers it in this call.
   - The closing cannot start while any expected medicine is uncovered, unless it was marked unclear after two tries.

2. The spoken recap is built by code, not by the model (director.ts):
   - Keep a list of confirmed facts for this call from topic_done details (each medicine: taken, not taken or unclear; problems; appointments).
   - Build the closing sentence deterministically in Thai from that list, for example "ดิฉันจะบอกลูกๆ ว่า ยังไม่ได้ทานยาเบาหวาน ปวดหลังด้านล่าง และมีนัดหมอวันจันทร์หน้านะคะ". Unclear items are left out or said as "ยังไม่แน่ใจเรื่อง...". Never include anything that is not in the list.
   - Send it as the closing response with instructions to say exactly that sentence, then a short goodbye. Unit-test the builder.

3. Volunteered information (instructions.ts):
   - If she answers a different topic early (for example says her back hurts when asked how she feels), follow up and confirm that topic right then, call topic_done for it, and never ask about it again later.
   - Never ask about a topic she has already answered in this call.

4. One question per turn, with the confirmation counting as that question (instructions.ts):
   - A turn may have a short acknowledgement plus exactly one question. A confirmation is a question. Wait for her answer before asking anything else.

5. Acknowledgements must match what she said (instructions.ts):
   - After a problem, pain, a missed medicine or anything sad: เข้าใจค่ะ, โอ๊ย เป็นห่วงเลยค่ะ. Never ดีจังค่ะ.
   - ดีจังค่ะ only after clearly good news.
   - Remove all filler announcements, including "เดี๋ยวขอความคืบหน้าก่อนนะคะ".

6. Extraction accuracy (extract.ts):
   - For appointments, whenText must be the timing phrase itself (from the elder's words or from a confirmed AI restatement), never a bare confirmation like "ตรงค่ะ".
   - Pain or symptoms mentioned in answer to the feeling question are issues, not mood. Mood stays unclear unless she describes her feelings.
   - Add the Thai name variants used in speech (ยาโรคเบาหวาน, ยารักษาเบาหวาน, ยาคุมน้ำตาล) to the Metformin mapping.

7. Fresh calls: if the call page URL has ?fresh=1, skip the memory line for that call. Show "Memory: on/off" in the diagnostics panel.

8. Tests: topic_done rejected for an unasked topic, memory facts not covering today, the recap builder, volunteered back pain covering problems, and appointment whenText. Run typecheck and tests, then commit with a clear message.
```
