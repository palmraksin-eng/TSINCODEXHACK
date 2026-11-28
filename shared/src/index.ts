import { z } from "zod";

export const SpeakerSchema = z.enum(["ai", "elder"]);
export type Speaker = z.infer<typeof SpeakerSchema>;

export const MedStatusSchema = z.enum(["taken", "not_taken", "unclear"]);
export type MedStatus = z.infer<typeof MedStatusSchema>;

export const CallStatusSchema = z.enum(["answered", "no_answer", "failed"]);
export type CallStatus = z.infer<typeof CallStatusSchema>;

export const RoleSchema = z.enum(["elder", "sibling", "helper"]);
export type Role = z.infer<typeof RoleSchema>;

export const ConsentCategorySchema = z.enum([
  "summary", "mood", "medication", "issues", "appointments", "transcript",
]);
export type ConsentCategory = z.infer<typeof ConsentCategorySchema>;

export const FlagSeveritySchema = z.enum(["info", "warn", "urgent"]);
export type FlagSeverity = z.infer<typeof FlagSeveritySchema>;

export const EscalationStepSchema = z.enum(["retry", "helper", "siblings", "emergency"]);
export type EscalationStep = z.infer<typeof EscalationStepSchema>;

export const ClaimKindSchema = z.enum(["call", "visit", "appointment"]);
export type ClaimKind = z.infer<typeof ClaimKindSchema>;

export const MedicationEntrySchema = z.strictObject({
  name: z.string(),
  status: MedStatusSchema,
  evidence: z.string().nullable().describe(
    "Exact line quoted from the transcript. Use null only if the medication status is unclear.",
  ),
}).refine(({ status, evidence }) => status === "unclear" || evidence !== null, {
  path: ["evidence"],
  message: "Taken and not_taken require a line quoted from the transcript.",
});
export type MedicationEntry = z.infer<typeof MedicationEntrySchema>;

export const MoodSchema = z.strictObject({
  score: z.int().min(1).max(5).nullable().describe("Use null if the mood score is unclear."),
  reason: z.string(),
  evidence: z.string().nullable().describe("Exact line quoted from the transcript, if available."),
});
export type Mood = z.infer<typeof MoodSchema>;

export const IssueSchema = z.strictObject({
  description: z.string(),
  evidence: z.string().describe("Exact line quoted from the transcript."),
});
export type Issue = z.infer<typeof IssueSchema>;

export const AppointmentSchema = z.strictObject({
  what: z.string(),
  whenText: z.string().describe("Timing in the elder's own words."),
  dateIso: z.iso.date().nullable().describe("Calendar date as YYYY-MM-DD when known."),
  evidence: z.string().describe("Exact line quoted from the transcript."),
});
export type Appointment = z.infer<typeof AppointmentSchema>;

export const CallExtractionSchema = z.strictObject({
  summary: z.string().describe("Summarize the call in two to three plain-language sentences."),
  medication: z.array(MedicationEntrySchema),
  mood: MoodSchema,
  issues: z.array(IssueSchema),
  appointments: z.array(AppointmentSchema),
});
export type CallExtraction = z.infer<typeof CallExtractionSchema>;

const timestamp = z.iso.datetime({ offset: true });

export const TranscriptTurnSchema = z.object({
  itemId: z.string(),
  speaker: SpeakerSchema,
  text: z.string(),
  at: timestamp,
});
export type TranscriptTurn = z.infer<typeof TranscriptTurnSchema>;

export const CallRecordSchema = z.object({
  id: z.string(),
  elderId: z.string(),
  startedAt: timestamp,
  endedAt: timestamp.nullable(),
  status: CallStatusSchema,
  transcript: z.array(TranscriptTurnSchema),
  extraction: CallExtractionSchema.nullable(),
}).refine(({ status, extraction }) => status === "answered" || extraction === null, {
  path: ["extraction"],
  message: "Only answered calls can have an extraction.",
});
export type CallRecord = z.infer<typeof CallRecordSchema>;

export const CallStatusEventSchema = z.object({
  callId: z.string(),
  elderId: z.string(),
  status: CallStatusSchema,
  at: timestamp,
});
export type CallStatusEvent = z.infer<typeof CallStatusEventSchema>;

export const PersonSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: RoleSchema,
  phone: z.string().nullable(),
});
export type Person = z.infer<typeof PersonSchema>;

export const ElderSchema = PersonSchema.extend({
  role: z.literal("elder"),
  expectedMedications: z.array(z.string()),
  language: z.string(),
});
export type Elder = z.infer<typeof ElderSchema>;

const consentPermissions = {
  summary: z.boolean(),
  mood: z.boolean(),
  medication: z.boolean(),
  issues: z.boolean(),
  appointments: z.boolean(),
  transcript: z.boolean().default(false),
} satisfies Record<ConsentCategory, z.ZodType<boolean>>;

export const ConsentSettingsSchema = z.object({
  elderId: z.string(),
  ...consentPermissions,
});
export type ConsentSettings = z.infer<typeof ConsentSettingsSchema>;

export const FlagSchema = z.object({
  id: z.string(),
  elderId: z.string(),
  callId: z.string().nullable(),
  rule: z.string(),
  severity: FlagSeveritySchema,
  message: z.string(),
  createdAt: timestamp,
});
export type Flag = z.infer<typeof FlagSchema>;

export const EscalationEventSchema = z.object({
  id: z.string(),
  elderId: z.string(),
  flagId: z.string().nullable(),
  step: EscalationStepSchema,
  at: timestamp,
  note: z.string(),
});
export type EscalationEvent = z.infer<typeof EscalationEventSchema>;

export const ClaimSchema = z.object({
  id: z.string(),
  elderId: z.string(),
  personId: z.string(),
  kind: ClaimKindSchema,
  refId: z.string().nullable(),
  createdAt: timestamp,
});
export type Claim = z.infer<typeof ClaimSchema>;

export const CareNoteSchema = z.object({
  id: z.string(),
  elderId: z.string(),
  authorId: z.string(),
  text: z.string(),
  createdAt: timestamp,
});
export type CareNote = z.infer<typeof CareNoteSchema>;
