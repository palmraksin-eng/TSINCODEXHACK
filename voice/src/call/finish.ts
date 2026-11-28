import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CallRecordSchema, type CallRecord } from "@care/shared";
import { consentSettings, elder } from "@care/shared/fixtures";
import { z } from "zod";
import { repoRoot } from "../env.js";
import { guardEvidence } from "../evidence.js";
import { extractCall } from "../extract.js";

export const FinishCallBodySchema = z.strictObject({
  elderId: CallRecordSchema.shape.elderId,
  startedAt: CallRecordSchema.shape.startedAt,
  transcript: CallRecordSchema.shape.transcript.max(150),
});

type FinishCallInput = z.infer<typeof FinishCallBodySchema> & { callId: string };
type FinishDependencies = {
  extract?: typeof extractCall;
  callsDirectory?: string;
  now?: () => Date;
  send?: typeof fetch;
};

const bangkokDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", dateStyle: "short" });

export async function finishCall(
  { callId, elderId, startedAt, transcript }: FinishCallInput,
  {
    extract = extractCall,
    callsDirectory = fileURLToPath(new URL("data/calls/", repoRoot)),
    now = () => new Date(),
    send = fetch,
  }: FinishDependencies = {},
): Promise<CallRecord> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(callId)) throw new Error("Invalid call ID.");
  if (elderId !== elder.id) throw new Error("Unknown demo elder.");

  const recordPath = join(callsDirectory, `${callId}.json`);
  const readRecord = async () => CallRecordSchema.parse(JSON.parse(await readFile(recordPath, "utf8")));
  try {
    return await readRecord();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const endedAt = now().toISOString();
  const callDate = bangkokDate.format(new Date(startedAt));
  const extracted = await extract({ elder, transcript, callDate });
  const record = CallRecordSchema.parse({
    id: callId,
    elderId,
    startedAt,
    endedAt,
    status: "answered",
    transcript,
    extraction: guardEvidence(extracted, transcript),
  });

  await mkdir(callsDirectory, { recursive: true, mode: 0o700 });
  const temporaryPath = join(callsDirectory, `.${callId}-${randomUUID()}.tmp`);
  try {
    await writeFile(temporaryPath, `${JSON.stringify(record, null, 2)}\n`, { mode: 0o600, flag: "wx" });
    // Publish the complete file without replacing a record saved by a concurrent request.
    await link(temporaryPath, recordPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return await readRecord();
    throw error;
  } finally {
    await rm(temporaryPath, { force: true });
  }

  const dashboard = process.env.WEB_BASE_URL?.trim();
  // This demo has one fixture consent profile. Defer delivery if a summary category
  // is private, since its content could also appear in the plain-language summary.
  const { summary, mood, medication, issues, appointments } = consentSettings;
  if (dashboard && summary && mood && medication && issues && appointments) {
    const dashboardRecord = { ...record, transcript: consentSettings.transcript ? record.transcript : [] };
    try {
      const response = await send(`${dashboard.replace(/\/+$/, "")}/api/calls`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dashboardRecord),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) console.warn(`Dashboard delivery failed with status ${response.status}; call saved locally.`);
    } catch {
      console.warn("Dashboard delivery failed; call saved locally.");
    }
  }

  return record;
}
