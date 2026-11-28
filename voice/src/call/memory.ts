import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CallRecordSchema, type CallRecord } from "@care/shared";
import { repoRoot } from "../env.js";
import { guardEvidence } from "../evidence.js";

const DAY_MS = 86400000;
const bangkokDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", dateStyle: "short" });

export async function readLastCallMemory(
  elderId: string,
  directory = fileURLToPath(new URL("data/calls/", repoRoot)),
  now = new Date(),
): Promise<string | undefined> {
  let files;
  try {
    files = await readdir(directory, { withFileTypes: true });
  } catch {
    return undefined;
  }

  let latest: CallRecord | undefined;
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith(".json")) continue;
    try {
      const parsed = CallRecordSchema.safeParse(JSON.parse(await readFile(join(directory, file.name), "utf8")));
      if (!parsed.success || parsed.data.elderId !== elderId || parsed.data.status !== "answered") continue;
      const time = Date.parse(parsed.data.startedAt);
      const age = now.getTime() - time;
      if (age < 0 || age > 7 * DAY_MS || (latest && time <= Date.parse(latest.startedAt))) continue;
      latest = parsed.data;
    } catch {
      // Skip unreadable or invalid files so the browser call can still start.
    }
  }

  if (!latest?.extraction) return undefined;
  const { issues, medication, appointments } = guardEvidence(latest.extraction, latest.transcript);
  const facts = [
    ...issues.map(({ description }) => description),
    ...medication.filter(({ status }) => status === "not_taken").map(({ name }) => `${name} was not taken`),
    ...appointments.map(({ what, whenText }) => `${what} (${whenText})`),
    ...medication.filter(({ status }) => status === "taken").map(({ name }) => `${name} was taken`),
  ].map((fact) => fact.replace(/\s+/gu, " ").trim().slice(0, 100)).filter(Boolean);
  if (!facts.length) return undefined;

  const date = bangkokDay.format(new Date(latest.startedAt));
  const yesterday = bangkokDay.format(new Date(now.getTime() - DAY_MS));
  return `Last call (${date === yesterday ? "yesterday" : date}): ${facts.slice(0, 3).join("; ")}.`;
}
