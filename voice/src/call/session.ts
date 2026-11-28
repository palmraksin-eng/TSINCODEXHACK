import { randomUUID } from "node:crypto";
import { elder, siblings } from "@care/shared/fixtures";
import { requireEnv } from "../env.js";
import { buildInstructions } from "./instructions.js";

export async function createBrowserSession() {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY") });
  const secret = await client.realtime.clientSecrets.create({
    expires_after: { anchor: "created_at", seconds: 60 },
    session: {
      type: "realtime",
      model: requireEnv("OPENAI_REALTIME_MODEL"),
      instructions: buildInstructions(elder, siblings),
      output_modalities: ["audio"],
      audio: {
        input: { transcription: { model: "gpt-live-transcribe" } },
        output: { voice: requireEnv("OPENAI_REALTIME_VOICE") },
      },
      tools: [{
        type: "function",
        name: "end_check_in",
        description: "End the session after the caller has spoken their closing words.",
        parameters: { type: "object", properties: {}, additionalProperties: false },
      }],
    },
  });

  return { value: secret.value, callId: randomUUID(), elderId: elder.id };
}
