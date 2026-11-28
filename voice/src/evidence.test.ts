import type { TranscriptTurn } from "@care/shared";
import { callRecords } from "@care/shared/fixtures";
import { expect, test } from "vitest";
import { AFFIRMATIONS, guardEvidence, isAffirmation } from "./evidence.js";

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
  expect(checked.mood).toEqual({ ...original.mood, score: null, evidence: null });
  expect(checked.issues).toEqual([]);
  expect(checked.appointments).toEqual([appointment]);
});

test.each(AFFIRMATIONS)("accepts the affirmation %s", (word) => {
  expect(isAffirmation(word)).toBe(true);
});

test.each(["ใช่ค่ะ", "ถูกต้องค่ะ", " YES, exactly. "])("accepts natural affirmation %s", (reply) => {
  expect(isAffirmation(reply)).toBe(true);
});

test.each(["ไม่ใช่ค่ะ", "no", "ค่ะ ไม่ใช่", "ใช่ค่ะ แต่ปวดเข่า", "yes, but it's my knee", "rightly", "ถูกใจ", "ใช่ไหมคะ"])(
  "rejects corrections and lookalikes such as %s",
  (reply) => expect(isAffirmation(reply)).toBe(false),
);

const confirmation = "ปวดหลังนิดหน่อยใช่ไหมคะ";
const extraction = {
  ...callRecords[2].extraction!,
  issues: [{ description: "Mild back pain", evidence: confirmation }],
};

function turn(speaker: TranscriptTurn["speaker"], text: string): TranscriptTurn {
  return { itemId: text, speaker, text, at: "2026-11-25T09:00:00+07:00" };
}

const garbled = turn("elder", "พูดหลังนิดหน่อยค่ะ");
const restatement = turn("ai", confirmation);

test("keeps confirmed restatements when Thai transcription garbles the original symptom", () => {
  expect(guardEvidence(extraction, [garbled, restatement, turn("elder", "ใช่ค่ะ")]).issues)
    .toEqual(extraction.issues);
});

test("rejects corrected, non-adjacent, and non-confirmation statements from the AI", () => {
  const correction = turn("elder", "ไม่ใช่ค่ะ ปวดเข่า");
  const affirmation = turn("elder", "ใช่ค่ะ");
  const statement = turn("ai", "ปวดหลังนิดหน่อยค่ะ");
  expect(guardEvidence(extraction, [garbled, restatement, correction]).issues).toEqual([]);
  expect(guardEvidence(extraction, [garbled, restatement, statement, affirmation]).issues).toEqual([]);
  expect(guardEvidence({
    ...extraction,
    issues: [{ description: "Mild back pain", evidence: statement.text }],
  }, [garbled, statement, affirmation]).issues).toEqual([]);
});

test("replaces an appointment's bare affirmation with its confirmed question", () => {
  const question = "มีนัดหมอวันอังคารใช่ไหมคะ";
  const appointment = { what: "Doctor visit", whenText: "วันอังคาร", dateIso: null, evidence: "ใช่ค่ะ" };
  const extracted = { ...extraction, appointments: [appointment] };
  const yes = turn("elder", "ใช่ค่ะ");

  expect(guardEvidence(extracted, [turn("ai", question), yes]).appointments)
    .toEqual([{ ...appointment, evidence: question }]);
  expect(guardEvidence(extracted, [yes]).appointments).toEqual([]);
  expect(guardEvidence(extracted, [restatement, yes, turn("ai", question), yes]).appointments).toEqual([]);
});

test("a clipped filler cannot support a dose after a leading question", () => {
  const entry = { name: "Amlodipine", status: "taken" as const, evidence: "อค่ะ" };
  const turns = [turn("ai", "ทานยาความดันแล้วใช่ไหมคะ"), turn("elder", "อค่ะ")];
  expect(guardEvidence({ ...extraction, medication: [entry] }, turns).medication)
    .toEqual([{ ...entry, status: "unclear", evidence: null }]);
});

test("a short negative answer can use its affirmed medicine restatement", () => {
  const question = "ยังไม่ได้ทานยาเบาหวานใช่ไหมคะ";
  const entry = { name: "Metformin", status: "not_taken" as const, evidence: "ยังค่ะ" };
  const turns = [
    turn("ai", "ทานยาเบาหวานแล้วหรือยังคะ"),
    turn("elder", "ยังค่ะ"),
    turn("ai", question),
    turn("elder", "ใช่ค่ะ"),
  ];
  expect(guardEvidence({ ...extraction, medication: [entry] }, turns).medication)
    .toEqual([{ ...entry, evidence: question }]);
  expect(guardEvidence({ ...extraction, medication: [entry] }, turns.slice(0, 2)).medication[0].status)
    .toBe("unclear");
});

test("accepts a warmly phrased Thai confirmation without allowing a neutral first question", () => {
  const question = "ยังไม่ได้ทานยาความดันเหรอคะ";
  const entry = { name: "Amlodipine", status: "not_taken" as const, evidence: question };
  const original = { ...extraction, medication: [entry] };
  const yes = turn("elder", "ใช่ค่ะ");
  expect(guardEvidence(original, [turn("ai", question), yes]).medication).toEqual([entry]);
  const neutral = "ทานยาความดันแล้วหรือยังคะ";
  expect(guardEvidence({ ...original, medication: [{ ...entry, evidence: neutral }] }, [turn("ai", neutral), yes])
    .medication[0].status).toBe("unclear");
});
