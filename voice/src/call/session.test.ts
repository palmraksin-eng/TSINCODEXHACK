import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createBrowserSession } from "./session.js";

const send = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "synthetic-test-key");
  vi.stubEnv("OPENAI_REALTIME_MODEL", "synthetic-realtime-model");
  vi.stubEnv("OPENAI_REALTIME_VOICE", "synthetic-voice");
  vi.stubEnv("OPENAI_TRANSCRIBE_MODEL", undefined);
  vi.stubEnv("OPENAI_TRANSCRIBE_LANGUAGE", undefined);
  vi.stubEnv("VOICE_CALL_MEMORY", undefined);
  send.mockReset().mockImplementation(async () => Response.json({ value: "ek_synthetic" }));
  vi.stubGlobal("fetch", send);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("configures Thai transcription and leaves automatic replies disabled throughout the browser call", async () => {
  await createBrowserSession();
  const { session } = JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(session.audio.input.transcription).toEqual({
    model: "gpt-live-transcribe",
    language: "th",
    prompt: "Thai conversation with an elderly woman about her health, medicines (amlodipine, metformin), mood and hospital appointments. May include some English.",
  });
  expect(session.instructions).toContain("Do not greet or introduce yourself again.");
  expect(session.instructions).toContain("ค่ะ for statements and คะ for questions");
  expect(session.instructions).toContain("Ask each question once.");
  expect(session.instructions).toContain("in this demo scenario her family will be alerted right away");
  expect(session.instructions).toContain("ask at most one question, and wait");
  expect(session.instructions).toContain("A follow-up counts as the one question.");
  expect(session.audio.input.turn_detection).toEqual({
    type: "semantic_vad",
    eagerness: "low",
    interrupt_response: false,
    create_response: false,
  });
  expect(session.audio.input.noise_reduction).toEqual({ type: "near_field" });
  expect(session.audio.output).toEqual({ voice: "synthetic-voice" });
  expect(session.max_output_tokens).toBe(1500);
  expect(session.tools).toEqual([
    expect.objectContaining({
      name: "topic_done",
      parameters: expect.objectContaining({
        properties: {
          topic: { type: "string", enum: expect.arrayContaining(["feeling", "medication:Amlodipine"]) },
          outcome: { type: "string", enum: ["confirmed", "unclear"] },
          detail: expect.objectContaining({ type: "string" }),
        },
        required: ["topic", "outcome", "detail"],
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

test("sessions use recent-call memory only when opted in and never on a fresh call", async () => {
  const memory = await import("./memory.js");
  const readMemory = vi.spyOn(memory, "readLastCallMemory").mockResolvedValue("Last call: back pain.");
  try {
    const normal = await createBrowserSession();
    expect(normal.memoryEnabled).toBe(false);
    expect(normal.instructions).not.toContain("Last call: back pain.");
    expect(readMemory).not.toHaveBeenCalled();

    vi.stubEnv("VOICE_CALL_MEMORY", "1");
    const fresh = await createBrowserSession(true);
    expect(fresh.memoryEnabled).toBe(false);
    expect(fresh.instructions).not.toContain("Last call: back pain.");
    expect(readMemory).not.toHaveBeenCalled();
    const withMemory = await createBrowserSession();
    expect(withMemory.memoryEnabled).toBe(true);
    expect(withMemory.instructions).toContain("Last call: back pain.");
    expect(readMemory).toHaveBeenCalledOnce();
  } finally {
    readMemory.mockRestore();
  }
});

test("fast pace detects the end of a turn sooner while the director stays in control", async () => {
  const session = await createBrowserSession(true, true);
  expect(session.quickReplies).toBe(true);
  const request = JSON.parse(send.mock.calls[0][1]?.body as string);
  expect(request.session.audio.input.turn_detection).toEqual({
    type: "semantic_vad",
    eagerness: "medium",
    interrupt_response: false,
    create_response: false,
  });
});
