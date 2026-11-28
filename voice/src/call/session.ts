import { randomUUID } from "node:crypto";
import { elder, siblings } from "@care/shared/fixtures";
import { requireEnv } from "../env.js";
import { buildInstructions } from "./instructions.js";
import { readLastCallMemory } from "./memory.js";
import { createDirectorState, END_REASONS } from "./director.js";

const transcriptionPrompt = "Thai conversation with an elderly woman about her health, medicines (amlodipine, metformin), mood and hospital appointments. May include some English.";

export async function createBrowserSession(fresh = false, quickReplies = false) {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY") });
  const model = process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-live-transcribe";
  const language = process.env.OPENAI_TRANSCRIBE_LANGUAGE?.trim() || "th";
  const acceptsContext = /^(gpt-live-transcribe|gpt-transcribe|gpt-4o(-mini)?-transcribe)(-\d{4}-\d{2}-\d{2})?$/.test(model);
  const expectedMedications = elder.expectedMedications;
  const topics = createDirectorState(expectedMedications).remaining.map(({ id }) => id);
  const memory = !fresh && process.env.VOICE_CALL_MEMORY === "1" ? await readLastCallMemory(elder.id) : undefined;
  const instructions = buildInstructions(elder, siblings, memory);
  const secret = await client.realtime.clientSecrets.create({
    expires_after: { anchor: "created_at", seconds: 60 },
    session: {
      type: "realtime",
      model: requireEnv("OPENAI_REALTIME_MODEL"),
      instructions,
      max_output_tokens: 1500,
      output_modalities: ["audio"],
      audio: {
        input: {
          transcription: { model, language, ...(acceptsContext ? { prompt: transcriptionPrompt } : {}) },
          noise_reduction: { type: "near_field" },
          turn_detection: {
            type: "semantic_vad",
            eagerness: quickReplies ? "medium" : "low",
            // The browser requests replies after checking the elder's transcript.
            interrupt_response: false,
            create_response: false,
          },
        },
        output: { voice: requireEnv("OPENAI_REALTIME_VOICE") },
      },
      tools: [{
        type: "function",
        name: "topic_done",
        description: `Report one confirmed or unclear answer. Valid topic IDs: ${topics.join(", ")}. Wait for the result before speaking again.`,
        parameters: {
          type: "object",
          properties: {
            topic: { type: "string", enum: topics },
            outcome: { type: "string", enum: ["confirmed", "unclear"] },
            detail: { type: "string", description: "A short fact the elder confirmed, in simple Thai." },
          },
          required: ["topic", "outcome", "detail"],
          additionalProperties: false,
        },
      }, {
        type: "function",
        name: "end_check_in",
        description: "Request a checked ending with the reason completed, declined, or emergency.",
        parameters: {
          type: "object",
          properties: { reason: { type: "string", enum: END_REASONS } },
          required: ["reason"],
          additionalProperties: false,
        },
      }],
    },
  });

  return { value: secret.value, callId: randomUUID(), elderId: elder.id, expectedMedications, instructions, memoryEnabled: Boolean(memory), quickReplies };
}
