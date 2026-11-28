import { callRecords, elder } from "@care/shared/fixtures";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { extractCall } from "./extract.js";

const { transcript, startedAt, extraction } = callRecords[4];
const input = { transcript, elder, callDate: startedAt.slice(0, 10) };

beforeEach(() => vi.stubEnv("OPENAI_EXTRACT_MODEL", "mock-model"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("sends a strict Zod v4 format through the official SDK", async () => {
  vi.stubEnv("OPENAI_API_KEY", "synthetic-test-key");
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
    object: "response",
    output: [{
      type: "message",
      role: "assistant",
      content: [{ type: "output_text", text: JSON.stringify(extraction) }],
    }],
  }));
  vi.stubGlobal("fetch", fetch);

  await expect(extractCall(input)).resolves.toEqual(extraction);
  expect(fetch).toHaveBeenCalledOnce();
  expect(JSON.parse(fetch.mock.calls[0][1]?.body as string)).toMatchObject({
    text: { format: { strict: true, schema: { type: "object", additionalProperties: false } } },
  });
});

test("extracts a validated reply with the configured model and context", async () => {
  const send = vi.fn().mockResolvedValue(JSON.stringify(extraction));

  await expect(extractCall(input, send)).resolves.toEqual(extraction);
  expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ model: "mock-model" }));
  expect(send.mock.calls[0][0].instructions).toContain("Do not guess what a short or unclear answer means.");
  expect(send.mock.calls[0][0].instructions).toContain("Medication was not discussed.");
  for (const name of ["ยาโรคเบาหวาน", "ยารักษาเบาหวาน", "ยาคุมน้ำตาล"]) {
    expect(send.mock.calls[0][0].instructions).toContain(name);
  }
  expect(send.mock.calls[0][0].instructions).toContain(
    "Prefer an exact quote of the caller's confirmation question when the elder affirms it in the immediately following turn.",
  );
  expect(JSON.parse(send.mock.calls[0][0].input)).toMatchObject({
    callDate: input.callDate,
    expectedMedications: elder.expectedMedications,
    transcript: transcript.map(({ speaker, text }) => ({ speaker, text })),
  });
});

test("retries once after an invalid reply", async () => {
  const send = vi.fn().mockResolvedValueOnce("{}").mockResolvedValueOnce(JSON.stringify(extraction));

  await expect(extractCall(input, send)).resolves.toEqual(extraction);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0].instructions).toContain("previous reply was invalid");
});

test("throws after two invalid replies", async () => {
  const send = vi.fn().mockResolvedValue("invalid JSON");

  await expect(extractCall(input, send)).rejects.toThrow("validation after two replies");
  expect(send).toHaveBeenCalledTimes(2);
});

test("asks extraction to use the corrected mood even when the original mood was confirmed", async () => {
  const corrected = "ง่วงนิดหน่อย ไม่ใช่เหงา";
  const moodTranscript = [
    { ...transcript[0], speaker: "elder" as const, text: "รู้สึกเหงาค่ะ" },
    { ...transcript[1], speaker: "ai" as const, text: "รู้สึกเหงาใช่ไหมคะ" },
    { ...transcript[2], speaker: "elder" as const, text: "ใช่ค่ะ" },
    { ...transcript[3], speaker: "elder" as const, text: corrected },
  ];
  const revised = {
    ...extraction,
    mood: { score: 3, reason: "She said she was a little sleepy.", evidence: corrected },
    summary: "Yai clarified that she was a little sleepy. Medication was not discussed.",
  };
  const send = vi.fn().mockResolvedValue(JSON.stringify(revised));
  const result = await extractCall({ ...input, transcript: moodTranscript }, send);

  expect(send.mock.calls[0][0].instructions).toContain("Later corrections override earlier statements.");
  expect(send.mock.calls[0][0].instructions).toContain("quote the corrected line as mood evidence");
  expect(send.mock.calls[0][0].instructions).toContain("no advice, recommendations, or directions to the family");
  expect(JSON.parse(send.mock.calls[0][0].input).transcript.map(({ text }: { text: string }) => text))
    .toEqual(["รู้สึกเหงาค่ะ", "รู้สึกเหงาใช่ไหมคะ", "ใช่ค่ะ", corrected]);
  expect(result.mood).toEqual(revised.mood);
  expect(result.summary).not.toContain("lonely");
});

test("supplies the local weekday for resolving relative appointment dates", async () => {
  const send = vi.fn().mockResolvedValue(JSON.stringify(callRecords[5].extraction));

  await extractCall({ ...input, transcript: callRecords[5].transcript, callDate: "2026-11-28" }, send);
  expect(send.mock.calls[0][0].instructions).toContain("2026-11-28 (Saturday)");
  expect(send.mock.calls[0][0].instructions).toContain('"วันอังคารหน้า" and "next Tuesday"');
  expect(JSON.parse(send.mock.calls[0][0].input)).toMatchObject({ callDate: "2026-11-28", callWeekday: "Saturday" });
});

test("retries a bare appointment confirmation and preserves the actual timing phrase", async () => {
  const { extraction: sample, transcript: daySix } = callRecords[5];
  const question = "มีนัดหมอวันอังคารหน้าใช่ไหมคะ";
  const appointmentTurns = [
    { ...daySix[0], speaker: "ai" as const, text: question },
    { ...daySix[1], speaker: "elder" as const, text: "ตรงค่ะ" },
  ];
  const corrected = {
    ...sample!,
    appointments: [{ ...sample!.appointments[0], whenText: "วันอังคารหน้า", evidence: question }],
  };
  const send = vi.fn()
    .mockResolvedValueOnce(JSON.stringify({
      ...corrected, appointments: [{ ...corrected.appointments[0], whenText: "ตรงค่ะ" }],
    }))
    .mockResolvedValueOnce(JSON.stringify(corrected));
  const result = await extractCall({ ...input, transcript: appointmentTurns }, send);
  expect(send).toHaveBeenCalledTimes(2);
  expect(result.appointments[0].whenText).toBe("วันอังคารหน้า");
});
