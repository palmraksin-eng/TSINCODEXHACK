import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CallRecordSchema } from "@care/shared";
import { callRecords, elder } from "@care/shared/fixtures";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { finishCall } from "./finish.js";

const { transcript, extraction } = callRecords[4];
const input = { callId: "fixture-call", elderId: elder.id, startedAt: "2026-11-26T19:00:00Z", transcript };
let callsDirectory: string;

beforeEach(async () => {
  callsDirectory = await mkdtemp(join(tmpdir(), "care-finish-"));
  vi.stubEnv("WEB_BASE_URL", "");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(callsDirectory, { recursive: true, force: true });
});

test("uses the Thai call date, guards evidence and saves a valid local record", async () => {
  const extract = vi.fn().mockResolvedValue({
    ...extraction!,
    issues: [{ description: "Invented issue", evidence: "Not in the transcript" }],
  });
  const send = vi.fn<typeof fetch>();
  const result = await finishCall(input, {
    callsDirectory,
    extract,
    send,
    now: () => new Date("2026-11-26T19:03:00Z"),
  });

  expect(extract).toHaveBeenCalledExactlyOnceWith({ elder, transcript, callDate: "2026-11-27" });
  expect(result.extraction?.issues).toEqual([]);
  expect(result.endedAt).toBe("2026-11-26T19:03:00.000Z");
  expect(CallRecordSchema.parse(JSON.parse(await readFile(join(callsDirectory, "fixture-call.json"), "utf8"))))
    .toEqual(result);
  expect(send).not.toHaveBeenCalled();
});

test("saves before attempting delivery and withholds the transcript from the dashboard", async () => {
  vi.stubEnv("WEB_BASE_URL", "http://localhost:3000/");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 503 }));
  const result = await finishCall(input, {
    callsDirectory,
    extract: vi.fn().mockResolvedValue(extraction),
    send,
  });

  expect(send).toHaveBeenCalledExactlyOnceWith(
    "http://localhost:3000/api/calls",
    expect.objectContaining({ method: "POST", body: JSON.stringify({ ...result, transcript: [] }) }),
  );
  expect(warn).toHaveBeenCalledOnce();
  expect(JSON.parse(await readFile(join(callsDirectory, "fixture-call.json"), "utf8")).transcript).toEqual(transcript);
});

test("retries reuse the saved record without extracting or posting again", async () => {
  vi.stubEnv("WEB_BASE_URL", "http://localhost:3000");
  const extract = vi.fn().mockResolvedValue(extraction);
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }));
  const dependencies = { callsDirectory, extract, send };
  const saved = await finishCall(input, dependencies);

  await expect(finishCall(input, dependencies)).resolves.toEqual(saved);
  expect(extract).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledOnce();
});
