import type { Appointment, CallExtraction, CallRecord, ConsentSettings, Elder, Person } from "./index";

const amlodipine = "Amlodipine";
const metformin = "Metformin";

export const elder = {
  id: "yai-boonmee",
  name: "Yai Boonmee",
  role: "elder",
  phone: null,
  expectedMedications: [amlodipine, metformin],
  language: "th",
} satisfies Elder;

// Nok is the eldest. Nok and Pong live in Bangkok, and Mint lives abroad.
export const siblings = [
  { id: "nok", name: "Nok", role: "sibling", phone: null },
  { id: "pong", name: "Pong", role: "sibling", phone: null },
  { id: "mint", name: "Mint", role: "sibling", phone: null },
] satisfies Person[];

// Pa Lek is Yai's neighbour.
export const helper = {
  id: "pa-lek",
  name: "Pa Lek",
  role: "helper",
  phone: null,
} satisfies Person;

export const consentSettings = {
  elderId: elder.id,
  summary: true,
  mood: true,
  medication: true,
  issues: true,
  appointments: true,
  transcript: false,
} satisfies ConsentSettings;

const tookBoth = "Yes, ka. I took my amlodipine and metformin after breakfast.";
const missedAmlodipine = "I took the metformin, but I forgot the blood pressure pill.";
const soreKnee = "Sabai dee, mostly. My knee felt sore when I walked to the market.";

type CheckIn = {
  moodReply: string;
  moodScore: number;
  moodReason: string;
  summary: string;
  medicationReply?: string;
  amlodipineStatus?: "taken" | "not_taken";
  issues?: CallExtraction["issues"];
  appointment?: Appointment;
};

function answeredCall(date: string, checkIn: CheckIn): CallRecord {
  const id = `call-${date}`;
  const {
    moodReply,
    moodScore,
    moodReason,
    summary,
    medicationReply = tookBoth,
    amlodipineStatus = "taken",
    issues = [],
    appointment,
  } = checkIn;

  const transcript: CallRecord["transcript"] = [
    { itemId: `${id}-1`, speaker: "ai", text: "Sawasdee, Yai. How are you feeling today?", at: `${date}T09:00:00+07:00` },
    { itemId: `${id}-2`, speaker: "elder", text: moodReply, at: `${date}T09:00:06+07:00` },
    { itemId: `${id}-3`, speaker: "ai", text: "Did you take both of your tablets this morning?", at: `${date}T09:00:14+07:00` },
    { itemId: `${id}-4`, speaker: "elder", text: medicationReply, at: `${date}T09:00:19+07:00` },
  ];

  if (appointment) {
    transcript.push(
      { itemId: `${id}-5`, speaker: "ai", text: "Anything coming up this week?", at: `${date}T09:00:28+07:00` },
      { itemId: `${id}-6`, speaker: "elder", text: appointment.evidence, at: `${date}T09:00:33+07:00` },
    );
  }

  return {
    id,
    elderId: elder.id,
    startedAt: `${date}T09:00:00+07:00`,
    endedAt: `${date}T09:00:45+07:00`,
    status: "answered",
    transcript,
    extraction: {
      summary,
      medication: [
        { name: amlodipine, status: amlodipineStatus, evidence: medicationReply },
        { name: metformin, status: "taken", evidence: medicationReply },
      ],
      mood: { score: moodScore, reason: moodReason, evidence: moodReply },
      issues,
      appointments: appointment ? [appointment] : [],
    },
  };
}

export const callRecords: CallRecord[] = [
  answeredCall("2026-11-23", {
    moodReply: "Sabai dee, ka. I live on my own, and at 74 I still like getting up early to water the plants.",
    moodScore: 4,
    moodReason: "She sounded content and enjoyed tending her plants.",
    summary: "Yai felt well and watered her plants this morning. She took both tablets after breakfast.",
  }),
  answeredCall("2026-11-24", {
    moodReply: "I'm good today. Pa Lek brought over some bananas and stayed for tea.",
    moodScore: 4,
    moodReason: "She enjoyed her neighbour's visit.",
    summary: "Yai felt well and had tea with Pa Lek. She took both morning tablets.",
  }),
  answeredCall("2026-11-25", {
    moodReply: soreKnee,
    moodScore: 4,
    moodReason: "She said she felt mostly fine.",
    summary: "Yai felt mostly fine but mentioned a sore knee on her walk to the market. She took both morning tablets.",
    issues: [{ description: "Knee soreness while walking to the market.", evidence: soreKnee }],
  }),
  answeredCall("2026-11-26", {
    moodReply: "Chueai chueai. The house was quiet again. Nothing much to say.",
    moodScore: 2,
    moodReason: "She described another quiet day at home.",
    summary: "Yai said the house felt quiet and had little to share. She took both morning tablets.",
  }),
  answeredCall("2026-11-27", {
    moodReply: "Just the same, ka. I didn't feel like putting the radio on.",
    moodScore: 2,
    moodReason: "She did not feel like listening to the radio.",
    summary: "Yai said she felt much the same and left the radio off. She took metformin but forgot amlodipine.",
    medicationReply: missedAmlodipine,
    amlodipineStatus: "not_taken",
  }),
  answeredCall("2026-11-28", {
    moodReply: "I feel flat today. I made tea and just sat by the window.",
    moodScore: 2,
    moodReason: "She said she felt flat and sat quietly by the window.",
    summary: "Yai said she felt flat and took both morning tablets. She mentioned a hospital appointment next Tuesday.",
    appointment: {
      what: "Hospital appointment",
      whenText: "next Tuesday",
      dateIso: "2026-12-01",
      evidence: "Oh, and I need to go to the hospital next Tuesday.",
    },
  }),
  {
    id: "call-2026-11-29",
    elderId: elder.id,
    startedAt: "2026-11-29T09:00:00+07:00",
    endedAt: "2026-11-29T09:00:30+07:00",
    status: "no_answer",
    transcript: [],
    extraction: null,
  },
];
