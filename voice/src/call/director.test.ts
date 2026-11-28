import { expect, test } from "vitest";
import { canEnd, coverTopic, createDirectorState, MAX_REBOUNDS, nextRebound, nextTopic, REFUSALS } from "./director.js";

const initial = createDirectorState(["Amlodipine", "Metformin"]);

test("tracks each topic independently and gives a Thai hint for the next one", () => {
  expect(initial.remaining.map(({ id }) => id)).toEqual([
    "feeling", "medication:Amlodipine", "medication:Metformin", "problems", "appointments",
  ]);
  const started = coverTopic(initial, "feeling");
  expect(nextTopic(started)).toEqual({
    id: "medication:Amlodipine",
    hint: "ถามว่าทานยา Amlodipine แล้วหรือยัง",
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
  expect(nextRebound(initial, { interruptedAt: 200, speechStoppedAt: 400 })).toMatchObject({
    kind: "interrupted", at: 2900, instruction: expect.stringContaining("feeling"),
  });
  expect(nextRebound(initial, { interruptedAt: 400 })).toMatchObject({ kind: "interrupted", at: 2900 });
  expect(nextRebound(initial, { speechStoppedAt: 400 })).toMatchObject({ kind: "stalled", at: 3400 });
  expect(nextRebound(initial, { responseStartedAt: 500, questionFinishedAt: 1000 })).toMatchObject({
    kind: "silent", at: 11000, instruction: "Ask the last question again in fewer, simpler words.",
  });
  expect(nextRebound(initial, { interruptedAt: 200, speechStoppedAt: 400, responseStartedAt: 500 })).toBeUndefined();
  expect(nextRebound({ ...initial, rebounds: MAX_REBOUNDS }, { speechStoppedAt: 400 })).toBeUndefined();
});
