import { randomUUID } from "node:crypto";
import { elder, siblings } from "@care/shared/fixtures";
import { requireEnv } from "../env.js";
import { buildInstructions } from "./instructions.js";

const transcriptionPrompt = "Thai conversation with an elderly woman about her health, medicines (amlodipine, metformin), mood and hospital appointments. May include some English.";

export async function createBrowserSession() {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY") });
  const model = process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-live-transcribe";
  const language = process.env.OPENAI_TRANSCRIBE_LANGUAGE?.trim() || "th";
  const acceptsContext = /^(gpt-live-transcribe|gpt-transcribe|gpt-4o(-mini)?-transcribe)(-\d{4}-\d{2}-\d{2})?$/.test(model);
  const secret = await client.realtime.clientSecrets.create({
    expires_after: { anchor: "created_at", seconds: 60 },
    session: {
      type: "realtime",
      model: requireEnv("OPENAI_REALTIME_MODEL"),
      instructions: buildInstructions(elder, siblings),
      output_modalities: ["audio"],
      audio: {
        input: {
          transcription: { model, language, ...(acceptsContext ? { prompt: transcriptionPrompt } : {}) },
          turn_detection: {
            type: "semantic_vad",
            eagerness: "low",
            interrupt_response: true,
            create_response: true,
          },
        },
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
