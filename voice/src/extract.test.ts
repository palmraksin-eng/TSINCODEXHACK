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
