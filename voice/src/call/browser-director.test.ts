import type { TranscriptTurn } from "@care/shared";
import type { RealtimeServerEvent } from "openai/resources/realtime/realtime";
import { afterEach, expect, test, vi } from "vitest";
import { attachDirector } from "./browser-director.js";
import { OPENING_GREETING } from "./instructions.js";

afterEach(() => vi.useRealTimers());

function mockDirector() {
  vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
  const send = vi.fn<(event: string) => void>();
  const end = vi.fn();
  const log = vi.fn();
  const transcript: TranscriptTurn[] = [];
  const director = attachDirector(
    { readyState: "open", send } as unknown as RTCDataChannel,
    { expectedMedications: ["Amlodipine"], instructions: "Original instructions." },
    end,
    log,
    () => transcript,
  );
  return {
    exchange: (question: string, answer?: string) => {
      const at = "2026-11-28T09:00:00+07:00";
      transcript.push({ itemId: `item-${transcript.length}`, speaker: "ai", text: question, at });
      if (answer) transcript.push({ itemId: `item-${transcript.length}`, speaker: "elder", text: answer, at });
    },
    receive: (event: { type: string; [key: string]: unknown }) => director.observe(event as unknown as RealtimeServerEvent),
    sent: () => send.mock.calls.map(([event]) => JSON.parse(event)),
    clearSent: () => send.mockClear(),
    start: director.start,
    stop: director.stop,
    end,
    log,
  };
}

function playGreeting({ start, receive }: ReturnType<typeof mockDirector>) {
  start();
  receive({ type: "response.created", response: { id: "greeting", metadata: { director_greeting: "1" } } });
  receive({ type: "output_audio_buffer.started", response_id: "greeting" });
  receive({ type: "response.done", response: { id: "greeting", status: "completed" } });
}

function hear(call: ReturnType<typeof mockDirector>, itemId: string, transcript: string, durationMs?: number) {
  call.receive({ type: "input_audio_buffer.speech_started", item_id: itemId, audio_start_ms: 1000 });
  call.receive({
    type: "input_audio_buffer.speech_stopped", item_id: itemId,
    audio_end_ms: durationMs === undefined ? undefined : 1000 + durationMs,
  });
  call.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: itemId, transcript });
}

test("requests the fixed greeting once and keeps Realtime automatic replies off", () => {
  const call = mockDirector();
  playGreeting(call);
  call.start();
  call.receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  expect(call.sent()).toEqual([{ type: "response.create", response: {
    instructions: expect.stringContaining(`"${OPENING_GREETING}"`),
    metadata: { director_greeting: "1" },
    tool_choice: "none",
  } }]);
  call.stop();
});

test.each([
  { durationMs: 850, transcript: "" },
  { durationMs: 300, transcript: "" },
  { durationMs: undefined, transcript: "" },
  { durationMs: 200, transcript: "… 123!" },
])("keeps unclear audio available for recovery (duration: $durationMs, transcript: $transcript)", ({
  durationMs, transcript,
}) => {
  const call = mockDirector();
  hear(call, "unclear", transcript, durationMs);
  expect(call.sent()).toEqual([{ type: "response.create", response: {
    instructions: expect.stringContaining(
      "Listen to her latest audio. If she said words, reply to them briefly and continue the check-in. If it was only a cough or background noise, gently repeat your last question in a few words.",
    ),
  } }]);
  expect(call.log).toHaveBeenCalledWith("noise or unclear audio, asked to recover", "unclear");
  call.stop();
});

test("deletes a proven short empty item and replies once to real Thai words, including filler", () => {
  const call = mockDirector();
  hear(call, "noise", "", 200);
  expect(call.sent()).toEqual([{ type: "conversation.item.delete", item_id: "noise" }]);
  expect(call.log).toHaveBeenCalledWith("ignored noise", "noise");
  hear(call, "elder", "อืม", 200);
  call.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "elder", transcript: "อืม" });
  expect(call.sent().filter(({ type }) => type === "response.create")).toHaveLength(1);
  call.stop();
});

test("rephrases after five seconds when unclear audio receives no playback", async () => {
  const call = mockDirector();
  hear(call, "cough-and-answer", "", 850);
  call.receive({ type: "response.created", response: { id: "stalled" } });
  await vi.advanceTimersByTimeAsync(4999);
  expect(call.sent()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(call.sent()[1]).toEqual({ type: "response.cancel", response_id: "stalled" });
  expect(call.sent()[2].response.instructions).toContain("ขอโทษค่ะ ขอถามใหม่นะคะ");
  expect(call.sent()[2].response.instructions).toContain("วันนี้รู้สึกอย่างไรบ้างคะ");
  call.stop();
});

test("starts no extra recovery once the unclear-audio reply plays", async () => {
  const call = mockDirector();
  hear(call, "cough-and-answer", "", 850);
  call.receive({ type: "response.created", response: { id: "recovering" } });
  await vi.advanceTimersByTimeAsync(4900);
  call.receive({ type: "output_audio_buffer.started", response_id: "recovering" });
  await vi.advanceTimersByTimeAsync(1000);
  expect(call.sent()).toHaveLength(1);
  call.stop();
});

test("queues one reply during AI audio without interrupting playback", () => {
  const call = mockDirector();
  playGreeting(call);
  call.clearSent();
  hear(call, "older", "สวัสดีค่ะ");
  hear(call, "latest", "สะดวกค่ะ");
  expect(call.sent()).toHaveLength(0);
  expect(call.log).toHaveBeenCalledWith("reply queued");
  call.receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  expect(call.sent()).toEqual([{ type: "response.create", response: {
    instructions: expect.stringContaining("Respond briefly to what the elder just said"),
  } }]);
  call.stop();
});

test("replies after 1.2 seconds if the transcript is late and does not reply twice", async () => {
  const call = mockDirector();
  call.receive({ type: "input_audio_buffer.speech_stopped", item_id: "elder" });
  await vi.advanceTimersByTimeAsync(1199);
  expect(call.sent()).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(call.sent()).toHaveLength(1);
  expect(call.sent()[0].response.instructions).toContain("transcript is late");
  call.receive({ type: "conversation.item.input_audio_transcription.completed", item_id: "elder", transcript: "สะดวกค่ะ" });
  expect(call.sent()).toHaveLength(1);
  call.stop();
});

test("rejects a decline after an affirmative reply and requests the next question", () => {
  const call = mockDirector();
  const { receive, sent, end, stop } = call;
  hear(call, "elder", "สะดวกค่ะ");
  receive({ type: "response.created", response: { id: "reply" } });
  call.clearSent();
  receive({
    type: "response.done",
    response: { id: "reply", status: "completed", output: [
      { type: "function_call", call_id: "tool", name: "end_check_in", arguments: '{"reason":"declined"}' },
    ] },
  });
  expect(end).not.toHaveBeenCalled();
  expect(sent()).toEqual([
    { type: "conversation.item.create", item: {
      type: "function_call_output", call_id: "tool", output: expect.stringContaining("Not finished."),
    } },
    { type: "response.create", response: { instructions: expect.stringContaining("Ask how she feels today") } },
  ]);
  stop();
});

test("acknowledges covered topics with the next topic and waits for closing audio to finish", () => {
  const { receive, sent, end, exchange } = mockDirector();
  exchange("วันนี้รู้สึกอย่างไรบ้างคะ", "สบายดีค่ะ");
  receive({ type: "response.created", response: { id: "topic-reply" } });
  receive({
    type: "response.done",
    response: { id: "topic-reply", status: "completed", output: [
      { type: "function_call", call_id: "topic", name: "topic_done", arguments: '{"topic":"feeling"}' },
    ] },
  });
  expect(sent()[0].item).toEqual({
    type: "function_call_output", call_id: "topic", output: expect.stringContaining("Move naturally to her ยาความดัน"),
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

test("moves on after two unclear topic_done answers without a separate permission tool", () => {
  const call = mockDirector();
  const { receive, sent, stop } = call;
  const topic = "medication:Amlodipine";
  const unclear = (id: string) => {
    receive({ type: "response.created", response: { id } });
    receive({
      type: "response.done",
      response: { id, status: "completed", output: [
        {
          type: "function_call", call_id: id, name: "topic_done",
          arguments: JSON.stringify({ topic, outcome: "unclear", detail: "" }),
        },
      ] },
    });
  };
  call.exchange("ทานยาความดันแล้วหรือยังคะ", "ไม่แน่ใจค่ะ");
  hear(call, "first-answer", "ไม่แน่ใจค่ะ");
  unclear("first-unclear");
  expect(sent().at(-2).item.output).toContain("once more in simpler words");
  expect(sent().at(-1).response.instructions).toContain("ยาความดัน");
  receive({ type: "response.created", response: { id: "retry-question" } });
  receive({ type: "output_audio_buffer.started", response_id: "retry-question" });
  receive({ type: "response.done", response: { id: "retry-question", status: "completed" } });
  receive({ type: "output_audio_buffer.stopped", response_id: "retry-question" });
  call.exchange("วันนี้กินยาความดันแล้วไหมคะ", "จำไม่ได้ค่ะ");
  hear(call, "second-answer", "จำไม่ได้ค่ะ");
  unclear("second-unclear");
  expect(sent().at(-2).item.output).toContain("still unclear after two tries");
  expect(sent().at(-1).response.instructions).toContain("Ask how she feels today");
  stop();
});

test("the silence guard runs without a cap and resets its counter after a completed normal reply", async () => {
  const call = mockDirector();
  const { receive, sent, log, stop } = call;
  playGreeting(call);
  receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  call.clearSent();

  await vi.advanceTimersByTimeAsync(11999);
  expect(sent()).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent()[0].response.instructions).toContain("ขอโทษค่ะ ขอถามใหม่นะคะ");
  await vi.advanceTimersByTimeAsync(36000);
  expect(sent()).toHaveLength(4);
  expect(log).toHaveBeenCalledWith("silence guard", { count: 4 });

  receive({ type: "response.created", response: { id: "normal" } });
  receive({ type: "output_audio_buffer.started", response_id: "normal" });
  receive({ type: "response.done", response: { id: "normal", status: "completed" } });
  expect(log).toHaveBeenCalledWith("normal reply reset rebounds");
  receive({ type: "output_audio_buffer.stopped", response_id: "normal" });
  await vi.advanceTimersByTimeAsync(12000);
  expect(log).toHaveBeenLastCalledWith("silence guard", { count: 1 });
  stop();
});

test("repeated short empty noise does not postpone the five-second recovery", async () => {
  const call = mockDirector();
  playGreeting(call);
  call.receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  call.clearSent();
  for (let n = 1; n <= 3; n++) {
    hear(call, `noise-${n}`, "", 150);
    await vi.advanceTimersByTimeAsync(2000);
  }

  expect(call.sent().filter(({ type }) => type === "conversation.item.delete")).toHaveLength(3);
  expect(call.sent().at(-1)).toMatchObject({ type: "response.create", response: {
    instructions: expect.stringContaining("ขอโทษค่ะ ขอถามใหม่นะคะ"),
  } });
  call.stop();
});

function completeTopics(call: ReturnType<typeof mockDirector>, includeEndTool = false) {
  call.exchange("วันนี้รู้สึกอย่างไรบ้างคะ", "สบายดีค่ะ");
  call.exchange("ทานยาความดันแล้วหรือยังคะ", "ทานแล้วค่ะ");
  call.exchange("มีอาการปวดไหมคะ", "ไม่มีอาการปวดค่ะ");
  call.exchange("มีนัดหมอเร็วๆ นี้ไหมคะ", "มีนัดวันอังคารค่ะ");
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
  expect(sent().at(-1).response.instructions).toContain("ทานยาความดันแล้ว");
  expect(sent().at(-1).response.instructions).toContain("มีนัดวันอังคาร");
  expect(end).not.toHaveBeenCalled();

  receive({ type: "response.created", response: { id: "recap", metadata: { director_closing: "1" } } });
  receive({ type: "output_audio_buffer.started", response_id: "recap" });
  receive({ type: "response.done", response: { id: "recap", status: "completed", output: [
    { type: "function_call", call_id: "duplicate-end", name: "end_check_in", arguments: '{"reason":"completed"}' },
  ] } });
  receive({ type: "output_audio_buffer.stopped", response_id: "other" });
  expect(end).not.toHaveBeenCalled();
  expect(sent().some(({ item }) => item?.call_id === "duplicate-end")).toBe(false);
  receive({ type: "output_audio_buffer.stopped", response_id: "recap" });
  expect(end).toHaveBeenCalledExactlyOnceWith("recap finished");
});

test("retries a recap once when audio never starts, then reports timeout", async () => {
  const call = mockDirector();
  completeTopics(call);
  call.receive({ type: "output_audio_buffer.stopped", response_id: "last-check-in" });
  expect(call.sent().at(-1).response.metadata).toEqual({ director_closing: "1" });
  call.receive({ type: "response.created", response: { id: "stalled", metadata: { director_closing: "1" } } });
  await vi.advanceTimersByTimeAsync(3999);
  expect(call.end).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(call.sent().at(-2)).toEqual({ type: "response.cancel", response_id: "stalled" });
  expect(call.sent().at(-1).response).toMatchObject({
    metadata: { director_closing: "2" },
    instructions: expect.stringContaining("Retry the closing."),
  });
  await vi.advanceTimersByTimeAsync(3999);
  expect(call.end).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(call.end).toHaveBeenCalledExactlyOnceWith("recap timeout");
});

test("successful retry waits for its audio to finish and ignores elder filler", async () => {
  const call = mockDirector();
  completeTopics(call);
  call.receive({ type: "output_audio_buffer.stopped", response_id: "last-check-in" });
  await vi.advanceTimersByTimeAsync(4000);
  call.receive({ type: "response.created", response: { id: "late-first", metadata: { director_closing: "1" } } });
  call.receive({ type: "output_audio_buffer.stopped", response_id: "late-first" });
  expect(call.end).not.toHaveBeenCalled();
  call.receive({ type: "response.created", response: { id: "retry", metadata: { director_closing: "2" } } });
  call.receive({ type: "output_audio_buffer.started", response_id: "retry" });
  const sentWhilePlaying = call.sent().length;
  hear(call, "filler", "ฮิฮิ");
  await vi.advanceTimersByTimeAsync(5000);
  expect(call.sent()).toHaveLength(sentWhilePlaying);
  expect(call.end).not.toHaveBeenCalled();
  call.receive({ type: "output_audio_buffer.stopped", response_id: "retry" });
  expect(call.end).toHaveBeenCalledExactlyOnceWith("recap finished");
});

test("does not send the silence guard within six seconds of greeting playback", async () => {
  const call = mockDirector();
  playGreeting(call);
  await vi.advanceTimersByTimeAsync(11000);
  call.receive({ type: "output_audio_buffer.stopped", response_id: "greeting" });
  await vi.advanceTimersByTimeAsync(6000);
  expect(call.sent()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(6000);
  expect(call.sent().at(-1).response.metadata).toEqual({ director_rebound: "1" });
  call.stop();
});

test("rejects an unasked medicine and cannot close on memory facts", () => {
  const { exchange, receive, sent, end, stop } = mockDirector();
  exchange("วันนี้รู้สึกอย่างไรบ้างคะ", "สบายดีค่ะ");
  receive({ type: "response.created", response: { id: "unsupported" } });
  receive({ type: "response.done", response: { id: "unsupported", status: "completed", output: [
    { type: "function_call", call_id: "medicine", name: "topic_done",
      arguments: '{"topic":"medication:Amlodipine","outcome":"confirmed","detail":"ทานแล้วเมื่อวาน"}' },
    { type: "function_call", call_id: "end", name: "end_check_in", arguments: '{"reason":"completed"}' },
  ] } });
  expect(sent().find(({ item }) => item?.call_id === "medicine").item.output).toContain("Ask now");
  expect(sent().find(({ item }) => item?.call_id === "end").item.output).toContain("Not finished");
  expect(sent().some(({ response }) => response?.metadata?.director_closing)).toBe(false);
  expect(end).not.toHaveBeenCalled();
  stop();
});

test("accepts topic_done when the question is present and the elder transcript is late", async () => {
  const call = mockDirector();
  call.exchange("ทานยาความดันแล้วหรือยังคะ");
  call.receive({ type: "input_audio_buffer.speech_stopped", item_id: "late-elder" });
  await vi.advanceTimersByTimeAsync(1200);
  call.receive({ type: "response.created", response: { id: "early-tool" } });
  call.receive({ type: "response.done", response: { id: "early-tool", status: "completed", output: [
    { type: "function_call", call_id: "topic", name: "topic_done",
      arguments: '{"topic":"medication:Amlodipine","outcome":"confirmed","detail":"ทานแล้ว"}' },
  ] } });
  expect(call.sent().find(({ item }) => item?.call_id === "topic").item.output).toContain("Topic covered");
  call.stop();
});

test("rejects a memory-only question once and accepts the second report without a recap fact", () => {
  const call = mockDirector();
  call.exchange("เมื่อวานทานยาความดันแล้วใช่ไหมคะ", "ใช่ค่ะ");
  for (const id of ["first", "second"]) {
    call.receive({ type: "response.created", response: { id } });
    call.receive({ type: "response.done", response: { id, status: "completed", output: [
      { type: "function_call", call_id: id, name: "topic_done",
        arguments: '{"topic":"medication:Amlodipine","outcome":"confirmed","detail":"ทานแล้ว"}' },
    ] } });
  }
  expect(call.sent().find(({ item }) => item?.call_id === "first").item.output).toContain("ทานยาความดันแล้วหรือยังคะ");
  expect(call.sent().find(({ item }) => item?.call_id === "second").item.output).toContain("without a confirmed fact");
  call.stop();
});
