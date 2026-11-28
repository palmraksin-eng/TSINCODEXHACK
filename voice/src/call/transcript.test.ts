import { expect, test } from "vitest";
import { collectTranscript, type TimedTranscriptEvent, type TranscriptEvent } from "./transcript.js";

const at = (second: number, event: TranscriptEvent): TimedTranscriptEvent => ({
  event,
  receivedAt: `2026-11-28T02:00:${String(second).padStart(2, "0")}.000Z`,
});

// Realtime event sequence with late user transcription and out-of-order item metadata.
const sequence = [
  at(1, { type: "conversation.item.added", item: { id: "greeting" }, previous_item_id: null }),
  at(5, { type: "response.output_audio_transcript.done", item_id: "greeting", content_index: 0, transcript: "Sawasdee, Yai." }),
  at(14, { type: "conversation.item.added", item: { id: "question" }, previous_item_id: "reply" }),
  at(18, { type: "response.output_audio_transcript.done", item_id: "question", content_index: 0, transcript: "Did you take your morning tablets?" }),
  at(19, { type: "conversation.item.added", item: { id: "reply" }, previous_item_id: "greeting" }),
  at(20, { type: "conversation.item.input_audio_transcription.completed", item_id: "reply", content_index: 0, transcript: "I'm well, ka." }),
];

test("orders completed audio turns by predecessor, independent of transcription arrival", () => {
  expect(collectTranscript(sequence)).toEqual([
    { itemId: "greeting", speaker: "ai", text: "Sawasdee, Yai.", at: sequence[0].receivedAt },
    { itemId: "reply", speaker: "elder", text: "I'm well, ka.", at: sequence[4].receivedAt },
    { itemId: "question", speaker: "ai", text: "Did you take your morning tablets?", at: sequence[2].receivedAt },
  ]);
});

test("keeps successors of truncated items and emits each audio item once", () => {
  expect(collectTranscript([
    ...sequence,
    sequence[5],
    at(22, { type: "conversation.item.truncated", item_id: "greeting" }),
  ]).map(({ itemId }) => itemId)).toEqual(["reply", "question"]);
});

test.each(["deleted", "ignored", "deleted without item metadata"] as const)(
  "preserves the greeting, answer and reply across a %s noise item",
  (noise) => {
    const events = [
      at(1, { type: "conversation.item.added", item: { id: "greeting" }, previous_item_id: null }),
      at(2, { type: "response.output_audio_transcript.done", item_id: "greeting", content_index: 0, transcript: "สวัสดีค่ะ" }),
      ...(noise === "deleted without item metadata" ? [] : [
        at(3, { type: "conversation.item.added", item: { id: "noise" }, previous_item_id: "greeting" }),
      ]),
      at(4, { type: "conversation.item.added", item: { id: "answer" }, previous_item_id: "noise" }),
      at(5, { type: "conversation.item.input_audio_transcription.completed", item_id: "answer", content_index: 0, transcript: "สะดวกค่ะ" }),
      at(6, { type: "conversation.item.added", item: { id: "reply" }, previous_item_id: "answer" }),
      at(7, { type: "response.output_audio_transcript.done", item_id: "reply", content_index: 0, transcript: "วันนี้รู้สึกอย่างไรบ้างคะ" }),
      ...(noise === "ignored" ? [] : [at(8, { type: "conversation.item.deleted", item_id: "noise" })]),
    ];
    expect(collectTranscript(events).map(({ itemId }) => itemId)).toEqual(["greeting", "answer", "reply"]);
  },
);
