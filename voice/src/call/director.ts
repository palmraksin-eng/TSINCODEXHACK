import { spokenMedicationName } from "./instructions.js";

export const REFUSALS = ["ไม่สะดวก", "ไม่ว่าง", "ไว้ทีหลัง", "ไม่คุย", "not now", "no", "later"] as const;
export const END_REASONS = ["completed", "declined", "emergency"] as const;
export const MAX_REBOUNDS = 3;

type Topic = { id: string; hint: string };
type GreetingPhase = "pending" | "playing" | "waiting-for-reply" | "finished";
type TopicAttempts = { asked: number; unclear: number; lastAskedAfter?: string; lastUnclearItem?: string };
export type DirectorState = {
  remaining: readonly Topic[];
  rebounds: number;
  greeting: GreetingPhase;
  attempts: ReadonlyMap<string, TopicAttempts>;
};

export function createDirectorState(medications: readonly string[]): DirectorState {
  return {
    remaining: [
      { id: "feeling", hint: "ถามว่าวันนี้รู้สึกอย่างไร" },
      ...[...new Set(medications)].map((name) => ({
        id: `medication:${name}`,
        hint: `ถามว่าทาน${spokenMedicationName(name)}แล้วหรือยัง`,
      })),
      { id: "problems", hint: "ถามว่ามีอะไรไม่สบายใจหรือไม่สบายตัวไหม" },
      { id: "appointments", hint: "ถามว่ามีนัดหมายอะไรเร็วๆ นี้ไหม" },
    ],
    rebounds: 0,
    greeting: "pending",
    attempts: new Map(),
  };
}

export function advanceGreeting(state: DirectorState, event: "start" | "played" | "elder-replied"): DirectorState {
  const transition = {
    start: ["pending", "playing"],
    played: ["playing", "waiting-for-reply"],
    "elder-replied": ["waiting-for-reply", "finished"],
  } as const;
  const [from, to] = transition[event];
  return state.greeting === from ? { ...state, greeting: to } : state;
}

export function nextTopic(state: DirectorState): Topic | undefined {
  return state.remaining[0];
}

export function coverTopic(state: DirectorState, id: string): DirectorState {
  if (!state.remaining.some((topic) => topic.id === id)) return state;
  return { ...state, remaining: state.remaining.filter((topic) => topic.id !== id) };
}

export function recordTopicAttempt(
  state: DirectorState,
  id: string,
  action: "ask" | "unclear",
  elderItemId?: string,
): { state: DirectorState; result: "ask" | "retry" | "covered-unclear" | "limit" | "unchanged" } {
  if (!state.remaining.some((topic) => topic.id === id)) return { state, result: "unchanged" };
  const attempts = state.attempts.get(id) ?? { asked: 0, unclear: 0 };
  if (action === "ask") {
    if (attempts.asked >= 2) return { state, result: "limit" };
    return {
      state: {
        ...state,
        attempts: new Map(state.attempts).set(id, { ...attempts, asked: attempts.asked + 1, lastAskedAfter: elderItemId }),
      },
      result: "ask",
    };
  }
  if (!elderItemId || attempts.lastAskedAfter === elderItemId ||
      attempts.lastUnclearItem === elderItemId || attempts.unclear >= attempts.asked) {
    return { state, result: "unchanged" };
  }
  const count = attempts.unclear + 1;
  const updated = {
    ...state,
    attempts: new Map(state.attempts).set(id, { ...attempts, unclear: count, lastUnclearItem: elderItemId }),
  };
  return count >= 2
    ? { state: coverTopic(updated, id), result: "covered-unclear" }
    : { state: updated, result: "retry" };
}

export function canEnd(state: DirectorState, reason: unknown, lastElderText: string): boolean {
  if (reason === "emergency") return true;
  if (reason === "completed") return state.remaining.length === 0;
  if (reason !== "declined") return false;

  const text = lastElderText.toLowerCase().replace(/\s+/gu, " ").trim();
  return REFUSALS.some((phrase) => {
    if (phrase === "no") return /^no(?:[.!?\s,]*(?:thanks|thank you))?[.!?\s,]*$/u.test(text);
    if (phrase === "later") return /^(?:(?:maybe|call (?:me )?back)\s+)?later[.!?\s,]*$/u.test(text);
    if (phrase === "not now") return /\bnot now\b/u.test(text);
    return text.includes(phrase);
  });
}

export type ReboundTiming = {
  speechStoppedAt?: number;
  responseStartedAt?: number;
  interruptedAt?: number;
  questionFinishedAt?: number;
};

export function nextInstruction(state: DirectorState): string {
  const topic = nextTopic(state);
  return topic
    ? `Ask one short question about ${topic.id} (${topic.hint}).`
    : "All topics are covered. Give a short goodbye and request ending the call as completed.";
}

export function nextRebound(state: DirectorState, timing: ReboundTiming) {
  if (state.greeting !== "finished" || state.rebounds >= MAX_REBOUNDS) return undefined;

  const responseStarted = timing.responseStartedAt ?? -Infinity;
  const speechStopped = timing.speechStoppedAt ?? -Infinity;
  const interruption = timing.interruptedAt ?? -Infinity;
  const recoveryStart = Math.max(interruption, speechStopped);
  if (recoveryStart !== -Infinity && recoveryStart >= responseStarted) {
    const interrupted = timing.interruptedAt !== undefined && interruption >= responseStarted;
    return {
      kind: interrupted ? "interrupted" : "stalled",
      at: recoveryStart + (interrupted ? 2500 : 3000),
      instruction: `You were cut off, maybe by background noise. If she said something, reply to it in one short sentence. Otherwise continue. ${nextInstruction(state)}`,
    } as const;
  }

  const question = timing.questionFinishedAt;
  if (question !== undefined && question >= responseStarted) {
    return {
      kind: "silent",
      at: question + 10000,
      instruction: "Ask the last question again in fewer, simpler words.",
    } as const;
  }
  return undefined;
}
