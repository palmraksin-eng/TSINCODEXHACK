import { expect, test } from "vitest";
import { advanceGreeting, canEnd, coverTopic, createDirectorState, MAX_REBOUNDS, nextRebound, nextTopic, recordTopicAttempt, REFUSALS } from "./director.js";
import { spokenMedicationName } from "./instructions.js";

const initial = createDirectorState(["Amlodipine", "Metformin"]);

test("tracks each topic independently and gives a Thai hint for the next one", () => {
  expect(initial.remaining.map(({ id }) => id)).toEqual([
    "feeling", "medication:Amlodipine", "medication:Metformin", "problems", "appointments",
  ]);
  const started = coverTopic(initial, "feeling");
  expect(nextTopic(started)).toEqual({
    id: "medication:Amlodipine",
    hint: "ถามว่าทานยาความดันแล้วหรือยัง",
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

test("schedules interrupted, stalled and silent rebounds from the right timestamps", () => {
  const started = advanceGreeting(initial, "start");
  const played = advanceGreeting(started, "played");
  const ready = advanceGreeting(played, "elder-replied");
  expect(nextRebound(started, { speechStoppedAt: 400 })).toBeUndefined();
  expect(nextRebound(played, { speechStoppedAt: 400 })).toBeUndefined();
  expect(nextRebound(ready, { interruptedAt: 200, speechStoppedAt: 400 })).toMatchObject({
    kind: "interrupted", at: 2900, instruction: expect.stringContaining("feeling"),
  });
  expect(nextRebound(ready, { interruptedAt: 400 })).toMatchObject({ kind: "interrupted", at: 2900 });
  expect(nextRebound(ready, { speechStoppedAt: 400 })).toMatchObject({ kind: "stalled", at: 3400 });
  expect(nextRebound(ready, { responseStartedAt: 500, questionFinishedAt: 1000 })).toMatchObject({
    kind: "silent", at: 11000, instruction: "Ask the last question again in fewer, simpler words.",
  });
  expect(nextRebound(ready, { interruptedAt: 200, speechStoppedAt: 400, responseStartedAt: 500 })).toBeUndefined();
  expect(nextRebound({ ...ready, rebounds: MAX_REBOUNDS }, { speechStoppedAt: 400 })).toBeUndefined();
});

test("uses everyday Thai medicine names with a fallback for other medicines", () => {
  expect(spokenMedicationName("Amlodipine")).toBe("ยาความดัน");
  expect(spokenMedicationName("Metformin")).toBe("ยาเบาหวาน");
  expect(spokenMedicationName("Vitamin D")).toBe("Vitamin D");
});

test("stops after two distinct unclear answers without approving a third question", () => {
  const topic = "medication:Metformin";
  const first = recordTopicAttempt(initial, topic, "ask", "opening-reply");
  expect(first.result).toBe("ask");
  expect(recordTopicAttempt(first.state, topic, "unclear", "opening-reply").result).toBe("unchanged");
  const unclear = recordTopicAttempt(first.state, topic, "unclear", "first-answer");
  expect(unclear.result).toBe("retry");
  const second = recordTopicAttempt(unclear.state, topic, "ask", "first-answer");
  expect(second.result).toBe("ask");
  expect(recordTopicAttempt(second.state, topic, "ask", "first-answer").result).toBe("limit");
  const closed = recordTopicAttempt(second.state, topic, "unclear", "second-answer");
  expect(closed.result).toBe("covered-unclear");
  expect(closed.state.remaining.map(({ id }) => id)).not.toContain(topic);
  expect(closed.state.attempts.get(topic)).toMatchObject({ asked: 2, unclear: 2 });
});
