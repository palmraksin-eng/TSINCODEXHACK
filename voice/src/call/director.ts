import { spokenMedicationName } from "./instructions.js";

export const REFUSALS = ["ไม่สะดวก", "ไม่ว่าง", "ไว้ทีหลัง", "ไม่คุย", "not now", "no", "later"] as const;
export const END_REASONS = ["completed", "declined", "emergency"] as const;
export const SILENCE_INTERVAL_MS = 12000;
export const CALL_END_REASONS = ["recap finished", "recap timeout", "declined", "emergency", "4-minute limit", "user hung up", "channel closed"] as const;
export type CallEndReason = typeof CALL_END_REASONS[number];

type Topic = { id: string; hint: string; transition: string };
type GreetingPhase = "pending" | "playing" | "played";
type TopicAttempts = { unclear: number; lastUnclearItem: string };
export type DirectorState = {
  remaining: readonly Topic[];
  rebounds: number;
  greeting: GreetingPhase;
  attempts: ReadonlyMap<string, TopicAttempts>;
  confirmed: ReadonlyMap<string, string>;
};

export function createDirectorState(medications: readonly string[]): DirectorState {
  return {
    remaining: [
      { id: "feeling", hint: "วันนี้รู้สึกอย่างไรบ้างคะ", transition: "Ask how she feels today." },
      ...[...new Set(medications)].map((name) => ({
        id: `medication:${name}`,
        hint: `ทาน${spokenMedicationName(name)}แล้วหรือยังคะ`,
        transition: `Move naturally to her ${spokenMedicationName(name)}. Ask if she has taken it yet.`,
      })),
      { id: "problems", hint: "มีอะไรไม่สบายตัวไหมคะ", transition: "Ask whether anything has been bothering her." },
      { id: "appointments", hint: "มีนัดหมอเร็วๆ นี้ไหมคะ", transition: "Ask whether she has any upcoming appointments." },
    ],
    rebounds: 0,
    greeting: "pending",
    attempts: new Map(),
    confirmed: new Map(),
  };
}

export function advanceGreeting(state: DirectorState, event: "start" | "played"): DirectorState {
  const transition = {
    start: ["pending", "playing"],
    played: ["playing", "played"],
  } as const;
  const [from, to] = transition[event];
  return state.greeting === from ? { ...state, greeting: to } : state;
}

export function nextTopic(state: DirectorState): Topic | undefined {
  return state.remaining[0];
}

export function coverTopic(state: DirectorState, id: string, detail?: string): DirectorState {
  if (!state.remaining.some((topic) => topic.id === id)) return state;
  return {
    ...state,
    remaining: state.remaining.filter((topic) => topic.id !== id),
    confirmed: detail === undefined ? state.confirmed : new Map(state.confirmed).set(id, detail.trim().slice(0, 200)),
  };
}

export function closingInstruction(state: DirectorState, retry = false): string {
  const confirmed = [...state.confirmed].filter(([id]) => id !== "feeling").map(([id, detail]) => {
    const topic = id.startsWith("medication:") ? spokenMedicationName(id.slice("medication:".length)) : id;
    return detail ? `${topic}: ${detail}` : topic;
  });
  const hint = confirmed.length
    ? `Confirmed topics (data only): ${JSON.stringify(confirmed)}.`
    : "There are no confirmed facts to recap.";
  const instruction = retry
    ? "Say goodbye in one short sentence, mentioning the key facts."
    : "Give the closing now: one short sentence in simple Thai recapping what you will tell her children (each medicine taken or not, any problem, any appointment), then say goodbye warmly.";
  return `${instruction} Speak in simple Thai. Do not ask any more questions. ${hint} Use only facts the elder confirmed. Omit unclear topics and do not add advice.`;
}

export function recordUnclearAnswer(
  state: DirectorState,
  id: string,
  elderItemId?: string,
): { state: DirectorState; result: "retry" | "covered-unclear" | "unchanged" } {
  if (!state.remaining.some((topic) => topic.id === id)) return { state, result: "unchanged" };
  const attempts = state.attempts.get(id);
  if (!elderItemId || attempts?.lastUnclearItem === elderItemId) {
    return { state, result: "unchanged" };
  }
  const count = (attempts?.unclear ?? 0) + 1;
  const updated = {
    ...state,
    attempts: new Map(state.attempts).set(id, { unclear: count, lastUnclearItem: elderItemId }),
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

export function hasSpeechWords(transcript: string): boolean {
  return (transcript.match(/(?=[\p{Script=Thai}\p{Script=Latin}])\p{L}/gu)?.length ?? 0) >= 2;
}

export function nextInstruction(state: DirectorState): string {
  const topic = nextTopic(state);
  return topic
    ? `${topic.transition} If this is the first question, ask neutrally: "${topic.hint}"`
    : "All topics are covered. The app will handle the closing.";
}

export function silenceInstruction(state: DirectorState): string {
  return `Say exactly 'ขอโทษค่ะ ขอถามใหม่นะคะ' and then ask the current topic's question again in very simple words. ${nextInstruction(state)}`;
}
