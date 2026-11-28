import type { Speaker, TranscriptTurn } from "@care/shared";

export type TranscriptEvent =
  | {
      type: "conversation.item.added" | "conversation.item.created";
      item: { id: string };
      previous_item_id?: string | null;
    }
  | {
      type: "conversation.item.input_audio_transcription.completed" | "response.output_audio_transcript.done";
      item_id: string;
      content_index: number;
      transcript: string;
    }
  | {
      type: "conversation.item.truncated" | "conversation.item.deleted";
      item_id: string;
    };

export type TimedTranscriptEvent = { event: TranscriptEvent; receivedAt: string };

export function collectTranscript(events: readonly TimedTranscriptEvent[]): TranscriptTurn[] {
  const links = new Map<string, { previousId: string | null; at: string; inferred: boolean }>();
  const audio = new Map<string, { speaker: Speaker; parts: Map<number, string> }>();
  const removed = new Set<string>();
  let lastAdded: string | null = null;

  for (const { event, receivedAt } of events) {
    switch (event.type) {
      case "conversation.item.added":
      case "conversation.item.created": {
        const id = event.item.id;
        const existing = links.get(id);
        const inferred = event.previous_item_id === undefined;
        if (existing && (!existing.inferred || inferred)) break;
        const previous = event.previous_item_id === undefined ? lastAdded : event.previous_item_id;
        links.set(id, {
          previousId: previous === "root" ? null : previous,
          at: existing?.at ?? receivedAt,
          inferred,
        });
        if (!existing) lastAdded = id;
        break;
      }
      case "conversation.item.input_audio_transcription.completed":
      case "response.output_audio_transcript.done": {
        const speaker = event.type === "response.output_audio_transcript.done" ? "ai" : "elder";
        const item = audio.get(event.item_id) ?? { speaker, parts: new Map<number, string>() };
        item.parts.set(event.content_index, event.transcript.trim());
        audio.set(event.item_id, item);
        break;
      }
      case "conversation.item.truncated":
      case "conversation.item.deleted":
        removed.add(event.item_id);
        break;
    }
  }

  const successors = new Map<string | null, string[]>();
  for (const [id, { previousId }] of links) {
    const siblings = successors.get(previousId) ?? [];
    siblings.push(id);
    successors.set(previousId, siblings);
  }

  for (const id of removed) {
    const children = successors.get(id) ?? [];
    const predecessor = links.get(id)?.previousId ?? null;
    const siblings = successors.get(predecessor) ?? [];
    const position = siblings.indexOf(id);
    if (position >= 0) {
      siblings.splice(position, 1, ...children);
    } else {
      // If metadata for the removed anchor never arrived, retain its descendants
      // after the known turns rather than leaving them unreachable.
      siblings.unshift(...children);
    }
    for (const child of children) links.get(child)!.previousId = predecessor;
    successors.set(predecessor, siblings);
    successors.delete(id);
  }

  const turns: TranscriptTurn[] = [];
  const pending = [...(successors.get(null) ?? [])];
  while (pending.length > 0) {
    const itemId = pending.pop()!;
    const item = audio.get(itemId);
    if (item && !removed.has(itemId)) {
      const text = [...item.parts].sort(([a], [b]) => a - b).map(([, part]) => part).filter(Boolean).join(" ");
      if (text) turns.push({ itemId, speaker: item.speaker, text, at: links.get(itemId)!.at });
    }
    // A later item inserted after the same predecessor comes before its older successor.
    pending.push(...(successors.get(itemId) ?? []));
  }
  return turns;
}
