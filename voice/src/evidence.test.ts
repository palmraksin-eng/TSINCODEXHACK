import { callRecords } from "@care/shared/fixtures";
import { expect, test } from "vitest";
import { guardEvidence } from "./evidence.js";

test("accepts quotes from an elder turn after normalizing whitespace and case", () => {
  const { extraction, transcript } = callRecords[4];
  const original = extraction!;
  const [amlodipine, metformin] = original.medication;
  const supported = {
    ...original,
    medication: [{ ...amlodipine, evidence: " FORGOT   the blood pressure\npill. " }, metformin],
  };

  expect(guardEvidence(supported, transcript)).toEqual(supported);
});

test("rejects empty, invented and assistant-only quotes", () => {
  const { extraction, transcript } = callRecords[5];
  const assistant = transcript.find(({ speaker }) => speaker === "ai")!.text;
  const original = extraction!;
  const [appointment] = original.appointments;
  const checked = guardEvidence({
    ...original,
    medication: [{ ...original.medication[0], evidence: assistant }],
    mood: { ...original.mood, evidence: "I feel cheerful." },
    issues: [{ description: "Sore knee", evidence: " " }],
    appointments: [appointment, { ...appointment, evidence: "dentist tomorrow" }],
  }, transcript);

  expect(checked.medication[0]).toMatchObject({ status: "unclear", evidence: null });
  expect(checked.mood).toEqual({ ...original.mood, evidence: null });
  expect(checked.issues).toEqual([]);
  expect(checked.appointments).toEqual([appointment]);
});
