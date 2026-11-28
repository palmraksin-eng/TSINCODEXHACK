import { expect, test } from "vitest";
import { z } from "zod";
import { callRecords, consentSettings, elder, helper, siblings } from "./fixtures";
import {
  AppointmentSchema,
  CallExtractionSchema,
  CallRecordSchema,
  ConsentSettingsSchema,
  ElderSchema,
  IssueSchema,
  MedicationEntrySchema,
  MoodSchema,
  PersonSchema,
} from "./index";

test("every synthetic fixture parses against its schema", () => {
  expect(ElderSchema.parse(elder)).toEqual(elder);
  for (const person of [...siblings, helper]) {
    expect(PersonSchema.parse(person)).toEqual(person);
  }
  expect(ConsentSettingsSchema.parse(consentSettings)).toEqual(consentSettings);
  for (const call of callRecords) {
    expect(CallRecordSchema.parse(call)).toEqual(call);
  }
});

test("fixture evidence quotes the elder verbatim", () => {
  for (const { extraction, transcript } of callRecords) {
    if (!extraction) continue;

    const elderLines = transcript.filter(({ speaker }) => speaker === "elder").map(({ text }) => text);
    const entries = [...extraction.medication, extraction.mood, ...extraction.issues, ...extraction.appointments];
    for (const { evidence } of entries) {
      expect(elderLines).toContain(evidence);
    }
  }
});

test("CallExtraction requires every field, including nullable fields", () => {
  const extraction = callRecords[0].extraction!;
  const { summary: _summary, ...withoutSummary } = extraction;
  expect(CallExtractionSchema.safeParse(withoutSummary).success).toBe(false);
  const { evidence: _evidence, ...moodWithoutEvidence } = extraction.mood;
  expect(CallExtractionSchema.safeParse({ ...extraction, mood: moodWithoutEvidence }).success).toBe(false);
});

test("the extraction exports required fields and closed objects for strict structured outputs", () => {
  for (const schema of [CallExtractionSchema, MedicationEntrySchema, MoodSchema, IssueSchema, AppointmentSchema]) {
    const json = z.toJSONSchema(schema, { target: "draft-7" });
    expect(json.type).toBe("object");
    expect(json.additionalProperties).toBe(false);
    expect(json.required).toEqual(Object.keys(json.properties ?? {}));
  }
  expect(z.toJSONSchema(MoodSchema, { target: "draft-7" }).properties?.score).toMatchObject({
    anyOf: [
      { type: "integer", minimum: 1, maximum: 5 },
      { type: "null" },
    ],
  });
});

test("medication evidence can be null only when status is unclear", () => {
  const entry = { name: "Amlodipine", evidence: null };
  expect(MedicationEntrySchema.safeParse({ ...entry, status: "taken" }).success).toBe(false);
  expect(MedicationEntrySchema.safeParse({ ...entry, status: "not_taken" }).success).toBe(false);
  expect(MedicationEntrySchema.safeParse({ ...entry, status: "unclear" }).success).toBe(true);
});

test("unanswered calls reject an extraction", () => {
  const unansweredCall = callRecords.at(-1)!;
  const extraction = callRecords[0].extraction;
  expect(CallRecordSchema.safeParse({ ...unansweredCall, extraction }).success).toBe(false);
});

test("transcript consent defaults to false", () => {
  const { transcript: _transcript, ...settings } = consentSettings;
  expect(ConsentSettingsSchema.parse(settings).transcript).toBe(false);
});
