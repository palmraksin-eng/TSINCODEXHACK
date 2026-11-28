import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createBrowserSession } from "./session.js";

const send = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "synthetic-test-key");
  vi.stubEnv("OPENAI_REALTIME_MODEL", "synthetic-realtime-model");
  vi.stubEnv("OPENAI_REALTIME_VOICE", "synthetic-voice");
  vi.stubEnv("OPENAI_TRANSCRIBE_MODEL", undefined);
  vi.stubEnv("OPENAI_TRANSCRIBE_LANGUAGE", undefined);
  send.mockReset().mockResolvedValue(Response.json({ value: "ek_synthetic" }));
  vi.stubGlobal("fetch", send);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("configures Thai transcription and leaves automatic replies disabled during the browser greeting", async () => {
  await createBrowserSession();
  const { session } = JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(session.audio.input.transcription).toEqual({
    model: "gpt-live-transcribe",
    language: "th",
    prompt: "Thai conversation with an elderly woman about her health, medicines (amlodipine, metformin), mood and hospital appointments. May include some English.",
  });
  expect(session.instructions).toContain("For all later turns, skip greetings and introductions.");
  expect(session.instructions).toContain("ค่ะ for statements and คะ for questions");
  expect(session.instructions).toContain("It allows at most one simpler retry.");
  expect(session.instructions).toContain("in this demo scenario her family will be alerted right away");
  expect(session.instructions).toContain("Ask exactly one question per turn");
  expect(session.instructions).toContain("Do not restart your previous sentence.");
  expect(session.audio.input.turn_detection).toEqual({
    type: "semantic_vad",
    eagerness: "low",
    interrupt_response: false,
    create_response: false,
  });
  expect(session.audio.input.noise_reduction).toEqual({ type: "near_field" });
  expect(session.max_output_tokens).toBe(1500);
  expect(session.tools).toEqual([
    expect.objectContaining({
      name: "topic_turn",
      parameters: expect.objectContaining({ required: ["topic", "action"] }),
    }),
    expect.objectContaining({
      name: "topic_done",
      parameters: expect.objectContaining({
        properties: {
          topic: { type: "string", enum: expect.arrayContaining(["feeling", "medication:Amlodipine"]) },
          detail: expect.objectContaining({ type: "string" }),
        },
        required: ["topic", "detail"],
      }),
    }),
    expect.objectContaining({
      name: "end_check_in",
      parameters: expect.objectContaining({
        properties: { reason: { type: "string", enum: ["completed", "declined", "emergency"] } },
        required: ["reason"],
      }),
    }),
  ]);
});

test("uses environment overrides and omits the context prompt for unsupported models", async () => {
  vi.stubEnv("OPENAI_TRANSCRIBE_MODEL", "gpt-realtime-whisper");
  vi.stubEnv("OPENAI_TRANSCRIBE_LANGUAGE", "en");
  await createBrowserSession();
  const { session } = JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(session.audio.input.transcription).toEqual({ model: "gpt-realtime-whisper", language: "en" });
});
