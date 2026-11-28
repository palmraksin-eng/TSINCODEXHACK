import type { CallExtraction, TranscriptTurn } from "@care/shared";

export const AFFIRMATIONS = [
  "ใช่", "ค่ะ", "คะ", "ครับ", "ถูก", "ถูกต้อง", "ตรง", "จ้ะ", "จ้า", "yes", "yeah", "right", "correct",
] as const;

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, " ").trim();
}

const affirmationWord = `(?:${AFFIRMATIONS.join("|")})(?:ค่ะ|คะ|ครับ|จ้ะ|จ้า)?`;
const affirmationStart = new RegExp(`^${affirmationWord}(?=$|[\\s.!?,…])`, "u");
const affirmationOnly = new RegExp(`^${affirmationWord}(?:[\\s.!?,…]+${affirmationWord})*[\\s.!?,…]*$`, "u");
const correction = /\b(?:no|not|but|actually|wrong)\b|ไม่ใช่|ไม่ถูก|ไม่ได้|แต่/u;
const confirmationQuestion = /(?:ใช่(?:ไหม|มั้ย)|ถูก(?:ไหม|มั้ย)|หรือเปล่า|เหรอ)(?:ค่ะ|คะ|ครับ)?[\s.!?…]*$|(?:\b(?:is that (?:right|correct)|did i get that right)|,\s*(?:right|correct))\s*\?$/u;

export function isConfirmationQuestion(text: string): boolean {
  return confirmationQuestion.test(normalize(text));
}

export function isAffirmation(text: string): boolean {
  const normalized = normalize(text);
  return affirmationStart.test(normalized) && !correction.test(normalized);
}

function bare(text: string): string {
  return text.replace(/[\p{P}\s]/gu, "");
}

function hasContent(text: string): boolean {
  const words = bare(text).replace(/(?:ค่ะ|คะ|ครับ|นะ|จ้ะ|จ้า)+$/u, "");
  return !affirmationOnly.test(text) && !/^(?:อ|อืม|เอ่อ|อ้อ)+$/u.test(words) &&
    (words.match(/\p{L}/gu)?.length ?? 0) >= 3;
}

export function guardEvidence(extraction: CallExtraction, transcript: TranscriptTurn[]): CallExtraction {
  const confirmations: { question: string; reply: string; original?: string }[] = [];
  const evidenceLines = transcript.flatMap(({ speaker, text }, index) => {
    const line = normalize(text);
    const reply = transcript[index + 1];
    if (speaker === "elder") return hasContent(line) ? [line] : [];
    if (reply?.speaker === "elder" && isConfirmationQuestion(line) && isAffirmation(reply.text)) {
      const previous = transcript[index - 1];
      confirmations.push({
        question: text,
        reply: normalize(reply.text),
        original: previous?.speaker === "elder" ? normalize(previous.text) : undefined,
      });
      return [line];
    }
    return [];
  });

  const resolveEvidence = (evidence: string | null): string | null => {
    const quote = normalize(evidence ?? "");
    if (!quote) return null;
    if (hasContent(quote)) return evidenceLines.some((line) => line.includes(quote)) ? evidence : null;

    const matches = new Set(confirmations
      .filter(({ reply, original }) => bare(reply) === bare(quote) || (original && bare(original) === bare(quote)))
      .map(({ question }) => question));
    // A bare yes cannot identify which fact was confirmed when multiple distinct questions match it.
    return matches.size === 1 ? (matches.values().next().value ?? null) : null;
  };
  const moodEvidence = resolveEvidence(extraction.mood.evidence);
  const withEvidence = <T extends { evidence: string }>(entry: T) => {
    const evidence = resolveEvidence(entry.evidence);
    return evidence ? [{ ...entry, evidence }] : [];
  };

  return {
    ...extraction,
    medication: extraction.medication.map((entry) => {
      const evidence = resolveEvidence(entry.evidence);
      return { ...entry, status: evidence ? entry.status : "unclear", evidence };
    }),
    mood: {
      ...extraction.mood,
      score: moodEvidence ? extraction.mood.score : null,
      evidence: moodEvidence,
    },
    issues: extraction.issues.flatMap(withEvidence),
    appointments: extraction.appointments.flatMap(withEvidence),
  };
}
