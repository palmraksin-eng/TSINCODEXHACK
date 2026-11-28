import { callRecords, elder } from "@care/shared/fixtures";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { extractCall } from "./extract.js";

const { transcript, startedAt, extraction } = callRecords[4];
const input = { transcript, elder, callDate: startedAt.slice(0, 10) };

beforeEach(() => vi.stubEnv("OPENAI_EXTRACT_MODEL", "mock-model"));
afterEach(() => vi.unstubAllEnvs());

test("extracts a validated reply with the configured model and context", async () => {
  const send = vi.fn().mockResolvedValue(JSON.stringify(extraction));

  await expect(extractCall(input, send)).resolves.toEqual(extraction);
  expect(send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ model: "mock-model" }));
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
