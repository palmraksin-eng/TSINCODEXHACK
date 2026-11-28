import type { RealtimeServerEvent } from "openai/resources/realtime/realtime";
import { afterEach, expect, test, vi } from "vitest";
import { attachDirector } from "./browser-director.js";
import { OPENING_GREETING } from "./instructions.js";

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
    clearSent: () => send.mockClear(),
    start: director.start,
    stop: director.stop,
    end,
  };
}

function playGreeting({ start, receive }: ReturnType<typeof mockDirector>) {
  start();
  receive({ type: "response.created", response: { id: "greeting", metadata: { director_greeting: "1" } } });
  receive({ type: "output_audio_buffer.started", response_id: "greeting" });
  receive({ type: "response.done", response: { id: "greeting", status: "completed" } });
}

test("requests the fixed greeting once and allows recovery only after playback and a reply", async () => {
  const call = mockDirector();
  const { start, receive, sent, stop } = call;
  playGreeting(call);
  start();
  await vi.advanceTimersByTimeAsync(12000);
  expect(sent()).toEqual([{ type: "response.create", response: {
    instructions: expect.stringContaining(`"${OPENING_GREETING}"`),
    metadata: { director_greeting: "1" },
    tool_choice: "none",
  } }]);

  receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  expect(sent()[1]).toMatchObject({ type: "session.update", session: { audio: { input: {
    turn_detection: { interrupt_response: true, create_response: true },
  } } } });
  receive({ type: "input_audio_buffer.speech_stopped", item_id: "elder" });
  await vi.advanceTimersByTimeAsync(4000);
  expect(sent()).toHaveLength(2); // VAD alone does not prove the elder replied.
  receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "elder", transcript: "สะดวกค่ะ" });
  expect(sent()[2]).toMatchObject({ type: "response.create", response: { metadata: { director_rebound: "1" } } });
  expect(sent()[2].response.instructions).not.toContain(OPENING_GREETING);
  stop();
});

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

test("the browser leaves a medicine unclear and sends the next topic after two tries", () => {
  const { receive, sent, stop } = mockDirector();
  const topic = "medication:Amlodipine";
  const toolTurn = (id: string, action: "ask" | "unclear") => {
    receive({ type: "response.created", response: { id } });
    receive({
      type: "response.done",
      response: { id, status: "completed", output: [
        { type: "function_call", call_id: id, name: "topic_turn", arguments: JSON.stringify({ topic, action }) },
      ] },
    });
  };

  toolTurn("first", "ask");
  expect(sent().at(-1).response).toMatchObject({
    instructions: expect.stringContaining("ยาความดัน"), tool_choice: "none",
  });
  receive({ type: "input_audio_buffer.speech_stopped", item_id: "first-answer" });
  toolTurn("first-unclear", "unclear");
  expect(sent().at(-2).item.output).toContain("once more in simpler words");
  toolTurn("second", "ask");
  receive({ type: "input_audio_buffer.speech_stopped", item_id: "second-answer" });
  toolTurn("second-unclear", "unclear");
  expect(sent().at(-2).item.output).toContain("covered as unclear after two answers");
  expect(sent().at(-1).response.instructions).toContain("Ask one short question about feeling");
  stop();
});

test("does not rebound during speech and stops after three unanswered rebounds", async () => {
  const call = mockDirector();
  const { receive, sent, stop, clearSent } = call;
  playGreeting(call);
  receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  receive({ type: "input_audio_buffer.speech_stopped", item_id: "opening-reply" });
  receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "opening-reply", transcript: "สะดวกค่ะ" });
  clearSent();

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

function completeTopics(call: ReturnType<typeof mockDirector>, includeEndTool = false) {
  const topics = [
    ["feeling", "สบายดีค่ะ"],
    ["medication:Amlodipine", "ทานแล้ว"],
    ["problems", "ไม่มีอาการปวด"],
    ["appointments", "มีนัดวันอังคาร"],
  ];
  const output = topics.map(([topic, detail]) => ({
    type: "function_call", call_id: topic, name: "topic_done", arguments: JSON.stringify({ topic, detail }),
  }));
  if (includeEndTool) {
    output.push({ type: "function_call", call_id: "complete", name: "end_check_in", arguments: '{"reason":"completed"}' });
  }
  call.receive({ type: "response.created", response: { id: "last-check-in" } });
  call.receive({ type: "output_audio_buffer.started", response_id: "last-check-in" });
  call.receive({ type: "response.done", response: { id: "last-check-in", status: "completed", output } });
}

test("requests one app-driven recap and hangs up only after that response's playback", () => {
  const call = mockDirector();
  const { receive, sent, end } = call;
  completeTopics(call, true);
  expect(sent().filter(({ type }) => type === "response.create")).toHaveLength(0);
  receive({ type: "output_audio_buffer.stopped", response_id: "last-check-in" });
  expect(sent().filter(({ type }) => type === "response.create")).toHaveLength(1);
  expect(sent().at(-1).response).toMatchObject({ metadata: { director_closing: "1" }, tool_choice: "none" });
  expect(sent().at(-1).response.instructions).toContain("ยาความดัน: ทานแล้ว");
  expect(sent().at(-1).response.instructions).toContain("มีนัดวันอังคาร");
  expect(end).not.toHaveBeenCalled();

  receive({ type: "response.created", response: { id: "recap", metadata: { director_closing: "1" } } });
  receive({ type: "response.done", response: { id: "recap", status: "completed", output: [
    { type: "function_call", call_id: "duplicate-end", name: "end_check_in", arguments: '{"reason":"completed"}' },
  ] } });
  receive({ type: "output_audio_buffer.stopped", response_id: "other" });
  expect(end).not.toHaveBeenCalled();
  expect(sent().some(({ item }) => item?.call_id === "duplicate-end")).toBe(false);
  receive({ type: "output_audio_buffer.stopped", response_id: "recap" });
  expect(end).toHaveBeenCalledOnce();
});

test("starts a recap when all topics are covered and times out if playback never finishes", async () => {
  const call = mockDirector();
  completeTopics(call);
  call.receive({ type: "output_audio_buffer.stopped", response_id: "last-check-in" });
  expect(call.sent().at(-1).response.metadata).toEqual({ director_closing: "1" });
  await vi.advanceTimersByTimeAsync(14999);
  expect(call.end).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(call.end).toHaveBeenCalledOnce();
});
