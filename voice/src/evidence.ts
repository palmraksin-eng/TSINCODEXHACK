import type { CallExtraction, TranscriptTurn } from "@care/shared";

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/gu, " ").trim();
}

export function guardEvidence(extraction: CallExtraction, transcript: TranscriptTurn[]): CallExtraction {
  const elderLines = transcript.filter(({ speaker }) => speaker === "elder").map(({ text }) => normalize(text));

  const hasEvidence = (evidence: string | null) => {
    const quote = normalize(evidence ?? "");
    return quote.length > 0 && elderLines.some((line) => line.includes(quote));
  };

  return {
    ...extraction,
    medication: extraction.medication.map((entry) =>
      hasEvidence(entry.evidence) ? entry : { ...entry, status: "unclear", evidence: null },
    ),
    mood: {
      ...extraction.mood,
      evidence: hasEvidence(extraction.mood.evidence) ? extraction.mood.evidence : null,
    },
    issues: extraction.issues.filter(({ evidence }) => hasEvidence(evidence)),
    appointments: extraction.appointments.filter(({ evidence }) => hasEvidence(evidence)),
  };
}
