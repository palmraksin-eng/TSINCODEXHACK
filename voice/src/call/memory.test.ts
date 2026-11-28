import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callRecords, elder, siblings } from "@care/shared/fixtures";
import { afterEach, beforeEach, expect, test } from "vitest";
import { buildInstructions } from "./instructions.js";
import { readLastCallMemory } from "./memory.js";

let directory: string;
const now = new Date("2026-11-29T10:00:00+07:00");

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "care-call-memory-"));
});
afterEach(async () => rm(directory, { recursive: true, force: true }));

test("uses the latest answered call for this elder and ignores newer unanswered or unrelated calls", async () => {
  const records = [
    callRecords[4], callRecords[5], callRecords[6],
    { ...callRecords[5], id: "different-elder", elderId: "other", startedAt: "2026-11-29T09:00:00+07:00" },
  ];
  await Promise.all(records.map((call) => writeFile(join(directory, `${call.id}.json`), JSON.stringify(call))));
  const memory = await readLastCallMemory(elder.id, directory, now);
  expect(memory).toContain("Last call (yesterday): Hospital appointment (next Tuesday)");
  expect(memory).not.toContain("was not taken");
  expect(buildInstructions(elder, siblings, memory)).toContain("Right after she agrees to talk");
});

test("skips stale records, malformed files, and the follow-up when there is no memory", async () => {
  await writeFile(join(directory, "old.json"), JSON.stringify({
    ...callRecords[5], startedAt: "2026-11-22T09:59:59+07:00",
  }));
  await writeFile(join(directory, "invalid.json"), "{");
  expect(await readLastCallMemory(elder.id, directory, now)).toBeUndefined();
  expect(buildInstructions(elder, siblings)).not.toContain("ask one warm follow-up about the most important item");
});
