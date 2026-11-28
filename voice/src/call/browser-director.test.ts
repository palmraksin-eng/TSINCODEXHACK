import type { RealtimeServerEvent } from "openai/resources/realtime/realtime";
import { afterEach, expect, test, vi } from "vitest";
import { attachDirector } from "./browser-director.js";

afterEach(() => vi.useRealTimers());

function mockDirector() {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  const send = vi.fn<(event: string) => void>();
  const end = vi.fn();
  const director = attachDirector(
    { readyState: "open", send } as unknown as RTCDataChannel,
    { expectedMedications: ["Amlodipine"], instructions: "Original instructions." },
    end,
    vi.fn(),
  );
  return {
    receive: (event: { type: string; [key: string]: unknown }) => director.observe(event as unknown as RealtimeServerEvent),
    sent: () => send.mock.calls.map(([event]) => JSON.parse(event)),
    stop: director.stop,
    end,
  };
}

test("rejects a decline after an affirmative reply and requests the next question", () => {
  const { receive, sent, end, stop } = mockDirector();
  receive({ type: "input_audio_buffer.speech_started", item_id: "elder" });
  receive({ type: "input_audio_buffer.speech_stopped", item_id: "elder" });
  receive({ type: "response.created", response: { id: "reply" } });
  receive({
    type: "response.done",
    response: { id: "reply", status: "completed", output: [
      { type: "function_call", call_id: "tool", name: "end_check_in", arguments: '{"reason":"declined"}' },
    ] },
  });
  expect(sent()).toEqual([]);

  receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "elder", transcript: "สะดวกค่ะ" });
  expect(end).not.toHaveBeenCalled();
  expect(sent()).toEqual([
    { type: "conversation.item.create", item: {
      type: "function_call_output", call_id: "tool", output: expect.stringContaining("Not finished."),
    } },
    { type: "response.create", response: { instructions: expect.stringContaining("Ask one short question about feeling") } },
  ]);
  stop();
});

test("acknowledges covered topics with the next topic and waits for closing audio to finish", () => {
  const { receive, sent, end } = mockDirector();
  receive({ type: "response.created", response: { id: "topic-reply" } });
  receive({
    type: "response.done",
    response: { id: "topic-reply", status: "completed", output: [
      { type: "function_call", call_id: "topic", name: "topic_done", arguments: '{"topic":"feeling"}' },
    ] },
  });
  expect(sent()[0].item).toEqual({
    type: "function_call_output", call_id: "topic", output: expect.stringContaining("medication:Amlodipine"),
  });
  receive({ type: "response.created", response: { id: "closing" } });
  receive({ type: "output_audio_buffer.started", response_id: "closing" });
  receive({
    type: "response.done",
    response: { id: "closing", status: "completed", output: [
      { type: "function_call", call_id: "ending", name: "end_check_in", arguments: '{"reason":"emergency"}' },
    ] },
  });
  expect(end).not.toHaveBeenCalled();
  receive({ type: "output_audio_buffer.stopped", response_id: "closing" });
  expect(end).toHaveBeenCalledOnce();
});

test("does not rebound during speech and stops after three unanswered rebounds", async () => {
  const { receive, sent, stop } = mockDirector();

  receive({ type: "response.created", response: { id: "first" } });
  receive({ type: "input_audio_buffer.speech_started", item_id: "elder" });
  receive({ type: "output_audio_buffer.cleared", response_id: "first" });
  receive({ type: "response.done", response: { id: "first", status: "cancelled" } });
  await vi.advanceTimersByTimeAsync(4000);
  expect(sent()).toEqual([]);

  receive({ type: "input_audio_buffer.speech_stopped", item_id: "elder" });
  await vi.advanceTimersByTimeAsync(2499);
  expect(sent()).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(15000);
  expect(sent()).toHaveLength(3);

  receive({ type: "response.created", response: { id: "normal" } });
  receive({ type: "output_audio_buffer.started", response_id: "normal" });
  receive({ type: "response.output_audio_transcript.done", response_id: "normal", transcript: "ทานยาแล้วหรือยังคะ" });
  receive({
    type: "response.done",
    response: { id: "normal", status: "completed", output: [
      { type: "message", role: "assistant", content: [{ type: "output_audio" }] },
    ] },
  });
  receive({ type: "output_audio_buffer.stopped", response_id: "normal" });
  await vi.advanceTimersByTimeAsync(10000);
  expect(sent().at(-1)?.response.instructions).toContain("Ask the last question again in fewer, simpler words.");
  expect(sent()).toHaveLength(4);
  stop();
});
