import { randomUUID } from "node:crypto";
import { elder, siblings } from "@care/shared/fixtures";
import { requireEnv } from "../env.js";
import { buildInstructions } from "./instructions.js";
import { createDirectorState, END_REASONS } from "./director.js";

const transcriptionPrompt = "Thai conversation with an elderly woman about her health, medicines (amlodipine, metformin), mood and hospital appointments. May include some English.";

export async function createBrowserSession() {
  const { default: OpenAI } = await import("openai");
  const client = new OpenAI({ apiKey: requireEnv("OPENAI_API_KEY") });
  const model = process.env.OPENAI_TRANSCRIBE_MODEL?.trim() || "gpt-live-transcribe";
  const language = process.env.OPENAI_TRANSCRIBE_LANGUAGE?.trim() || "th";
  const acceptsContext = /^(gpt-live-transcribe|gpt-transcribe|gpt-4o(-mini)?-transcribe)(-\d{4}-\d{2}-\d{2})?$/.test(model);
  const expectedMedications = elder.expectedMedications;
  const topics = createDirectorState(expectedMedications).remaining.map(({ id }) => id);
  const instructions = buildInstructions(elder, siblings);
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
            eagerness: "low",
            // The browser enables these after the single opening response finishes playing.
            interrupt_response: false,
            create_response: false,
          },
        },
        output: { voice: requireEnv("OPENAI_REALTIME_VOICE") },
      },
      tools: [{
        type: "function",
        name: "topic_turn",
        description: "Request permission to ask a topic question, or report that the elder's answer to the last question about that topic was unclear.",
        parameters: {
          type: "object",
          properties: { topic: { type: "string", enum: topics }, action: { type: "string", enum: ["ask", "unclear"] } },
          required: ["topic", "action"],
          additionalProperties: false,
        },
      }, {
        type: "function",
        name: "topic_done",
        description: `Mark a topic after the elder confirms it. Valid topic IDs: ${topics.join(", ")}. Wait for the output before continuing.`,
        parameters: {
          type: "object",
          properties: {
            topic: { type: "string", enum: topics },
            detail: { type: "string", description: "A short fact the elder confirmed, in simple Thai." },
          },
          required: ["topic", "detail"],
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

  return { value: secret.value, callId: randomUUID(), elderId: elder.id, expectedMedications, instructions };
}
