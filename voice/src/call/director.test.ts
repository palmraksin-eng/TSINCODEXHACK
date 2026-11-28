import { expect, test } from "vitest";
import { buildClosingSentence, confirmedDetail, topicExchange, canEnd, coverTopic, createDirectorState, hasSpeechWords, nextTopic, recordUnclearAnswer, REFUSALS } from "./director.js";
import { spokenMedicationName } from "./instructions.js";

const initial = createDirectorState(["Amlodipine", "Metformin"]);

test("tracks each topic independently and gives a Thai hint for the next one", () => {
  expect(initial.remaining.map(({ id }) => id)).toEqual([
    "feeling", "medication:Amlodipine", "medication:Metformin", "problems", "appointments",
  ]);
  const started = coverTopic(initial, "feeling");
  expect(nextTopic(started)).toEqual({
    id: "medication:Amlodipine",
    hint: "ทานยาความดันแล้วหรือยังคะ",
    transition: "Move naturally to her ยาความดัน. Ask if she has taken it yet.",
  });
  expect(coverTopic(started, "invented")).toBe(started);
  expect(coverTopic(started, "feeling")).toBe(started);
  expect(nextTopic(coverTopic(started, "appointments"))).toEqual(nextTopic(started));
});

test("only completion of all topics or an emergency can end without a refusal", () => {
  expect(canEnd(initial, "completed", "")).toBe(false);
  expect(canEnd(initial, "emergency", "")).toBe(true);
  expect(canEnd(initial, undefined, "ไม่สะดวก")).toBe(false);
  const finished = initial.remaining.reduce((state, { id }) => coverTopic(state, id), initial);
  expect(nextTopic(finished)).toBeUndefined();
  expect(canEnd(finished, "completed", "")).toBe(true);
});

test.each(REFUSALS)("recognizes the clear refusal %s", (text) => {
  expect(canEnd(initial, "declined", text)).toBe(true);
});

test.each(["สะดวกค่ะ", "ได้ค่ะ", "ค่ะ", "No pain today", "I have an appointment later"])(
  "does not treat %s as declining the call",
  (text) => expect(canEnd(initial, "declined", text)).toBe(false),
);

test("counts Thai or Latin letters without counting numbers, marks or punctuation", () => {
  for (const text of ["อืม", " A!é ", "yes"]) expect(hasSpeechWords(text)).toBe(true);
  for (const text of ["", "…", "๙8", "ก่", "A!7", "東京"]) expect(hasSpeechWords(text)).toBe(false);
});

test("uses everyday Thai medicine names with a fallback for other medicines", () => {
  expect(spokenMedicationName("Amlodipine")).toBe("ยาความดัน");
  expect(spokenMedicationName("Metformin")).toMatch(/^ยา(?:โรค)?เบาหวาน$/u);
  expect(spokenMedicationName("Vitamin D")).toBe("Vitamin D");
});

test("counts distinct unclear answers and covers the topic after the second", () => {
  const topic = "medication:Metformin";
  expect(recordUnclearAnswer(initial, topic).result).toBe("unchanged");
  const first = recordUnclearAnswer(initial, topic, "first-answer");
  expect(first.result).toBe("retry");
  expect(recordUnclearAnswer(first.state, topic, "first-answer").result).toBe("unchanged");
  const closed = recordUnclearAnswer(first.state, topic, "second-answer");
  expect(closed.result).toBe("covered-unclear");
  expect(closed.state.remaining.map(({ id }) => id)).not.toContain(topic);
  expect(closed.state.attempts.get(topic)).toMatchObject({ unclear: 2 });
});

test("a follow-up on volunteered back pain covers problems only after an elder answer in this call", () => {
  const at = "2026-11-28T09:00:00+07:00";
  const turns = [
    { itemId: "q1", speaker: "ai", text: "วันนี้รู้สึกอย่างไรบ้างคะ", at },
    { itemId: "a1", speaker: "elder", text: "ปวดหลังด้านล่างค่ะ", at },
    { itemId: "q2", speaker: "ai", text: "ปวดหลังด้านล่างใช่ไหมคะ", at },
    { itemId: "a2", speaker: "elder", text: "ใช่ค่ะ", at },
  ] as const;
  expect(topicExchange("problems", turns.slice(0, 3))).toBeUndefined();
  const exchange = topicExchange("problems", turns)!;
  const fact = confirmedDetail("problems", exchange, "ปวดหลังด้านล่าง");
  expect(fact).toBe("ปวดหลังด้านล่าง");
  expect(confirmedDetail("problems", exchange, "ปวดหัว")).toBeUndefined();
  expect(coverTopic(initial, "problems", fact).remaining.map(({ id }) => id)).not.toContain("problems");
});

test("builds the exact recap from recorded facts and leaves unclear or unasked medicines out", () => {
  const medicine = coverTopic(initial, "medication:Amlodipine", "not_taken");
  const problem = coverTopic(medicine, "problems", "ปวดหลังด้านล่าง");
  const state = coverTopic(problem, "appointments", "มีนัดหมอวันจันทร์หน้า");
  expect(buildClosingSentence(state)).toBe(
    "ดิฉันจะบอกลูกๆ ว่า ยังไม่ได้ทานยาความดัน และ ปวดหลังด้านล่าง และ มีนัดหมอวันจันทร์หน้านะคะ ขอบคุณค่ะ สวัสดีค่ะ",
  );
  expect(buildClosingSentence(initial)).toBe("ขอบคุณที่คุยกันนะคะ สวัสดีค่ะ");
});
