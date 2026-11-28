import type { CallExtraction, TranscriptTurn } from "@care/shared";

export const AFFIRMATIONS = [
  "ใช่", "ค่ะ", "คะ", "ครับ", "ถูก", "ถูกต้อง", "จ้ะ", "จ้า", "yes", "yeah", "right", "correct",
] as const;

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, " ").trim();
}

const affirmationStart = new RegExp(
  `^(?:${[...AFFIRMATIONS].sort((a, b) => b.length - a.length).join("|")})(?:ค่ะ|คะ|ครับ|จ้ะ|จ้า)?(?=$|[\\s.!?,…])`,
  "u",
);
const correction = /\b(?:no|not|but|actually|wrong)\b|ไม่ใช่|ไม่ถูก|ไม่ได้|แต่/u;
const confirmationQuestion = /(?:ใช่(?:ไหม|มั้ย)|ถูก(?:ไหม|มั้ย)|หรือเปล่า)(?:ค่ะ|คะ|ครับ)?[\s.!?…]*$|(?:\b(?:is that (?:right|correct)|did i get that right)|,\s*(?:right|correct))\s*\?$/u;

export function isAffirmation(text: string): boolean {
  const normalized = normalize(text);
  return affirmationStart.test(normalized) && !correction.test(normalized);
}

export function guardEvidence(extraction: CallExtraction, transcript: TranscriptTurn[]): CallExtraction {
  const evidenceLines = transcript.flatMap(({ speaker, text }, index) => {
    const line = normalize(text);
    const reply = transcript[index + 1];
    if (speaker === "elder" || (reply?.speaker === "elder" && confirmationQuestion.test(line) && isAffirmation(reply.text))) {
      return [line];
    }
    return [];
  });

  const hasEvidence = (evidence: string | null) => {
    const quote = normalize(evidence ?? "");
    return quote.length > 0 && evidenceLines.some((line) => line.includes(quote));
  };
  const hasMoodEvidence = hasEvidence(extraction.mood.evidence);

  return {
    ...extraction,
    medication: extraction.medication.map((entry) =>
      hasEvidence(entry.evidence) ? entry : { ...entry, status: "unclear", evidence: null },
    ),
    mood: {
      ...extraction.mood,
      score: hasMoodEvidence ? extraction.mood.score : null,
      evidence: hasMoodEvidence ? extraction.mood.evidence : null,
    },
    issues: extraction.issues.filter(({ evidence }) => hasEvidence(evidence)),
    appointments: extraction.appointments.filter(({ evidence }) => hasEvidence(evidence)),
  };
}
