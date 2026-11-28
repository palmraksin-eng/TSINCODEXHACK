import type { TranscriptTurn } from "@care/shared";
import { isAffirmation, isConfirmationQuestion } from "../evidence.js";
import { METFORMIN_ALIASES, spokenMedicationName } from "./instructions.js";

export const REFUSALS = ["ไม่สะดวก", "ไม่ว่าง", "ไว้ทีหลัง", "ไม่คุย", "not now", "no", "later"] as const;
export const END_REASONS = ["completed", "declined", "emergency"] as const;
export const SILENCE_INTERVAL_MS = 12000;
export const CALL_END_REASONS = ["recap finished", "recap timeout", "declined", "emergency", "4-minute limit", "user hung up", "channel closed"] as const;
export type CallEndReason = typeof CALL_END_REASONS[number];

type Topic = { id: string; hint: string; transition: string };
export type DirectorState = {
  remaining: readonly Topic[];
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
    confirmed: new Map(),
  };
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

const topicWords: Record<string, RegExp> = {
  feeling: /รู้สึก|อารมณ์|สบายดี|how (?:are|do) you|feel|mood/iu,
  problems: /ไม่สบาย|ปวด|เจ็บ|อาการ|นอน|กินข้าว|pain|ache|symptom|bother|sleep|appetite/iu,
  appointments: /นัด|พบหมอ|ไปหาหมอ|โรงพยาบาล|appointment|doctor visit|hospital/iu,
};
const questionEnding = /[?？]|(?:ไหม|มั้ย|เหรอ|หรือยัง|หรือเปล่า|อย่างไร|ยังไง|เมื่อไหร่|เมื่อไร|ตรงไหน|ที่ไหน|แค่ไหน|อะไร)(?:บ้าง)?(?:นะ)?(?:ค่ะ|คะ|ครับ)?[.!\s]*$/u;
const normalize = (value: string) => value.toLowerCase().replace(/[\p{P}\s]/gu, "");

function medicineNames(name: string): readonly string[] {
  return [name, spokenMedicationName(name), ...(name.toLowerCase() === "metformin" ? METFORMIN_ALIASES : [])];
}

function topicQuestionMatcher(topicId: string) {
  const medicine = topicId.startsWith("medication:") ? topicId.slice("medication:".length) : "";
  const names = medicine ? medicineNames(medicine).map((name) => name.toLowerCase()) : [];
  return ({ speaker, text }: TranscriptTurn) => {
    if (speaker !== "ai" || !questionEnding.test(text.trim())) return false;
    if (/เมื่อวาน|ครั้งก่อน|yesterday|last time/iu.test(text) && !/วันนี้|today|ตอนนี้|now/iu.test(text)) return false;
    return medicine ? names.some((name) => text.toLowerCase().includes(name)) : Boolean(topicWords[topicId]?.test(text));
  };
}

export function hasAskedTopic(topicId: string, transcript: readonly TranscriptTurn[]): boolean {
  return transcript.some(topicQuestionMatcher(topicId));
}

export function topicExchange(topicId: string, transcript: readonly TranscriptTurn[]) {
  const matches = topicQuestionMatcher(topicId);
  for (let i = transcript.length - 2; i >= 0; i--) {
    const question = transcript[i];
    const answer = transcript[i + 1];
    if (matches(question) && answer.speaker === "elder" && hasSpeechWords(answer.text)) return { question, answer };
  }
  return undefined;
}

function medicationStatus(medicine: string, words: string, medications: readonly string[]) {
  if (medications.some((name) => name !== medicine &&
      medicineNames(name).some((alias) => words.toLowerCase().includes(alias.toLowerCase())))) return undefined;
  if (/เมื่อวาน|ครั้งก่อน|yesterday|last time/iu.test(words) && !/วันนี้|today/iu.test(words)) return undefined;
  if (/ไม่(?:ได้)?(?:ทาน|กิน)|^\s*ยัง(?:ค่ะ|คะ|ครับ)?[.!\s]*$|forgot|didn.t take|not taken|missed|not yet/iu.test(words)) return "not_taken";
  if (/ทาน(?:ยา[^?]*?)?แล้ว|กิน(?:ยา[^?]*?)?แล้ว|^\s*(?:ทาน|กิน)(?:ค่ะ|ครับ)?[.!\s]*$|\btook\b|already taken/iu.test(words)) return "taken";
  return undefined;
}

export function confirmedDetail(
  topicId: string,
  exchange: NonNullable<ReturnType<typeof topicExchange>>,
  detail: unknown,
  medications: readonly string[] = [],
) {
  const { question, answer } = exchange;
  const confirmedQuestion = isConfirmationQuestion(question.text) && isAffirmation(answer.text);
  if (topicId.startsWith("medication:")) {
    const medicine = topicId.slice("medication:".length);
    const words = confirmedQuestion ? question.text : answer.text;
    return medicationStatus(medicine, words, medications);
  }
  if (topicId === "feeling") return answer.text;
  if (typeof detail !== "string" || !hasSpeechWords(detail)) return undefined;
  const phrase = normalize(detail);
  return [answer.text, ...(confirmedQuestion ? [question.text] : [])]
    .some((words) => normalize(words).includes(phrase)) ? detail : undefined;
}

export function volunteeredDetail(
  topicId: string,
  transcript: readonly TranscriptTurn[],
  detail: unknown,
  medications: readonly string[],
) {
  const medicine = topicId.startsWith("medication:") ? topicId.slice("medication:".length) : undefined;
  const aliases = medicine ? medicineNames(medicine).map((name) => name.toLowerCase()) : [];
  for (const { speaker, text } of [...transcript].reverse()) {
    if (speaker !== "elder" || !hasSpeechWords(text)) continue;
    if (medicine && aliases.some((alias) => text.toLowerCase().includes(alias))) {
      return medicationStatus(medicine, text, medications);
    }
    if (typeof detail === "string" && hasSpeechWords(detail) && topicWords[topicId]?.test(detail) &&
        normalize(text).includes(normalize(detail))) return detail;
  }
  return undefined;
}

export function buildClosingSentence(state: DirectorState): string {
  const facts = [...state.confirmed].flatMap(([id, detail]) => {
    if (id === "feeling" || !detail) return [];
    if (!id.startsWith("medication:")) return [detail];
    const medicine = spokenMedicationName(id.slice("medication:".length));
    if (detail === "taken") return [`ทาน${medicine}แล้ว`];
    if (detail === "not_taken") return [`ยังไม่ได้ทาน${medicine}`];
    return [];
  });
  return facts.length ? `ดิฉันจะบอกลูกๆ ว่า ${facts.join(" และ ")}นะคะ ขอบคุณค่ะ สวัสดีค่ะ` : "ขอบคุณที่คุยกันนะคะ สวัสดีค่ะ";
}

export function closingInstruction(state: DirectorState, retry = false): string {
  const words = JSON.stringify(buildClosingSentence(state));
  return `${retry ? "Retry the closing." : "Give the closing now."} Say exactly these Thai words, then stop: ${words} Do not add any facts or questions.`;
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

export function nextInstruction(state: DirectorState, transcript: readonly TranscriptTurn[]): string {
  const topic = state.remaining.find(({ id }) => !hasAskedTopic(id, transcript));
  if (topic) return `${topic.transition} Ask neutrally: "${topic.hint}"`;
  return state.remaining.length
    ? "The remaining questions have all been asked. Report any unresolved answers with topic_done. Ask no further routine questions."
    : "All topics are covered. The app will handle the closing.";
}
