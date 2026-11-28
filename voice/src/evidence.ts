import type { CallExtraction, TranscriptTurn } from "@care/shared";

export const AFFIRMATIONS = [
  "ใช่", "ค่ะ", "คะ", "ครับ", "ถูก", "ถูกต้อง", "จ้ะ", "จ้า", "yes", "yeah", "right", "correct",
] as const;

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, " ").trim();
}

const affirmationWord = `(?:${AFFIRMATIONS.join("|")})(?:ค่ะ|คะ|ครับ|จ้ะ|จ้า)?`;
const affirmationStart = new RegExp(`^${affirmationWord}(?=$|[\\s.!?,…])`, "u");
const affirmationOnly = new RegExp(`^${affirmationWord}(?:[\\s.!?,…]+${affirmationWord})*[\\s.!?,…]*$`, "u");
const correction = /\b(?:no|not|but|actually|wrong)\b|ไม่ใช่|ไม่ถูก|ไม่ได้|แต่/u;
const confirmationQuestion = /(?:ใช่(?:ไหม|มั้ย)|ถูก(?:ไหม|มั้ย)|หรือเปล่า)(?:ค่ะ|คะ|ครับ)?[\s.!?…]*$|(?:\b(?:is that (?:right|correct)|did i get that right)|,\s*(?:right|correct))\s*\?$/u;

export function isAffirmation(text: string): boolean {
  const normalized = normalize(text);
  return affirmationStart.test(normalized) && !correction.test(normalized);
}

export function guardEvidence(extraction: CallExtraction, transcript: TranscriptTurn[]): CallExtraction {
  const confirmations: { question: string; reply: string }[] = [];
  const evidenceLines = transcript.flatMap(({ speaker, text }, index) => {
    const line = normalize(text);
    const reply = transcript[index + 1];
    if (speaker === "elder") return affirmationOnly.test(line) ? [] : [line];
    if (reply?.speaker === "elder" && confirmationQuestion.test(line) && isAffirmation(reply.text)) {
      confirmations.push({ question: text, reply: normalize(reply.text) });
      return [line];
    }
    return [];
  });

  const resolveEvidence = (evidence: string | null): string | null => {
    const quote = normalize(evidence ?? "");
    if (!quote) return null;
    if (!affirmationOnly.test(quote)) return evidenceLines.some((line) => line.includes(quote)) ? evidence : null;

    const bare = (text: string) => text.replace(/[.!?,…]/gu, "").replace(/\s+/gu, "");
    const matches = new Set(confirmations
      .filter(({ reply }) => bare(reply) === bare(quote))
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
