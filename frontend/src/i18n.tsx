import { createContext, useContext, useState, type ReactNode } from "react";

export type Language = "th" | "en";

const copy = {
  en: {
    language: "Thai", care: "Care team", family: "Family view", simulate: "Simulate next day",
    todayPlan: "Today’s plan", todayPlanIntro: "A short list of the people who need a human check-in today.",
    suggestedTopics: "Suggested topics", messageFamily: "Message family", askVolunteer: "Ask volunteer to visit",
    mockSend: "Send demo message", cancel: "Cancel", lineDraft: "Message to family", taskCreated: "Demo visit task created.",
    messageSent: "Demo message prepared. Nothing was sent to LINE.", openCall: "Open call page", noPlan: "No one is in today’s contact list.",
    careCircle: "CARE CIRCLE", eldersConnected: "elders connected", checkins: "CHECK IN TODAY", needHuman: "need a human touch",
    sharedCare: "SHARED CARE", familiesLocal: "patients with local support caregiver", callHistory: "AI CALL HISTORY", selectedElder: "for the elder receiving care",
    coordination: "TODAY’S CARE LOAD", todaysCheckins: "People to see or talk to", sharedQueue: "A shared queue, so one sibling or volunteer does not carry the whole load.",
    elders: "elders", familyVolunteer: "Family + local volunteer", careTeam: "Care team", noConcerns: "No new concerns",
    tierContactToday: "Contact today", tierKeepAnEye: "Keep an eye on", tierDoingFine: "Doing fine", expandTier: "Show elders", collapseTier: "Hide elders",
    profile: "ELDER PROFILE · SYNTHETIC DEMO DATA", dailyCall: "Daily call", contacted: "Mark contacted", contactedToday: "Contacted today", humanUnrecorded: "Contact mark removed.", callNow: "Call now",
    mood: "Mood trend", wellbeing: "WELLBEING", days14: "14 days", meds: "MEDICATION JOURNAL", dailyLog: "Daily log", day: "Day",
    journalIntro: "Review and correct each scheduled dose. Updates are recorded as care-team edits.", taken: "Taken", missed: "Missed", unlogged: "Unlogged",
    editedByTeam: "Edited by care team", reportedInCall: "Reported in call", scheduledDose: "Scheduled dose", noDoses: "No scheduled doses recorded for this day.",
    logDisclaimer: "Status history is for coordination only. It does not change the prescribed schedule.", callHistoryTitle: "Recent AI conversations", calls: "calls",
    flags: "FLAGS", needsAttention: "Needs attention", noOpenFlags: "No open flags.", callAgentSlot: "CALL AGENT INTEGRATION", callPanelSlot: "Call panel slot",
    palmSlot: "Palm’s call panel can mount here without changing the dashboard modules.", updatedDose: "Medication journal updated.", humanRecorded: "Human contact recorded.", dayAdvanced: "Demo day advanced.",
    familyIntro: "A LITTLE CHECK-IN, EVERY DAY", callMum: "Call {parent}",
    doingWell: "Doing well", worthCall: "Worth a call today", urgentAttention: "Needs attention now", latestCall: "LATEST CALL", howToday: "How Mum is today",
    medicines: "MEDICINES", thisWeek: "This week", howBeen: "HOW SHE HAS BEEN", recentMood: "Recent mood trend", familyCheckin: "FAMILY CHECK-IN", thingsKnow: "Things to know",
    noFlagsShared: "No flags to share today.", weeklyNote: "WEEKLY NOTE", weeklyDigest: "A small update for the family", previewOnly: "Preview only",
    elderChoice: "ELDER’S CHOICE · FAMILY VIEW", familySharing: "Family sharing & consent", sharingIntro: "Choose what each sibling can see. The server applies these choices to every family request.",
    siblingPreview: "Sibling in this preview", openFamily: "Open the family dashboard", openFamilyHelp: "Allow this sibling to see any shared details.",
    callSummaries: "Call summaries", callSummariesHelp: "Short call notes and warm moments.", medicationUpdates: "Medication updates", medicationUpdatesHelp: "Scheduled medicines and reported adherence.",
    moodTrend: "Mood trend", moodTrendHelp: "A gentle trend over recent calls.", flagsAlerts: "Flags and alerts", flagsAlertsHelp: "Items that may need a family check-in.",
    transcript: "Call transcript", transcriptHelp: "Private words from the conversation.", weeklyConsent: "Weekly digest", weeklyConsentHelp: "A weekly summary for this sibling.",
    dailyConsent: "Daily digest", dailyConsentHelp: "A summary of the day, shared only with your permission.", saveSharing: "Save sharing choices", sharingSaved: "Sharing choices saved.",
    accessEnforced: "A sibling without permission receives no data for that section, even if they request its API route directly.",
    lockedTitle: "These updates aren’t shared with this sibling", lockedHelp: "The elder can change the sharing choices here. A sibling cannot open private sections by changing the page or API request.",
    latestCallSection: "LATEST CALL", english: "English", thai: "ภาษาไทย", digestTitle: "TODAY’S DIGEST", dailyDigestTitle: "Daily summary for {parent}",
    digestNoSections: "No daily details are currently shared with this sibling.", digestNoCall: "No call summary is available for this day.", digestDate: "Day",
    digestCall: "Call summary", digestMeds: "Medication log", digestMood: "Suggestions", digestFlags: "Follow-ups", digestNoMood: "No mood entry for this day.",
    insights: "MOOD CHECK-IN", insightsTitle: "Suggestions", insightMoodTitle: "A gentle check-in may help", insightMood: "The recent mood trend is lower than usual. Consider calling to ask how today feels.",
    insightMedicineTitle: "Coordinate a medicine check", insightMedicine: "A recent scheduled dose was marked missed. Ask how the routine is going; do not change the prescribed schedule.",
    insightRefillTitle: "Plan ahead for a refill", insightRefill: "A medicine supply may run low soon. Coordinate with the family or care team.", insightPositiveTitle: "Keep sharing the good moments", insightPositive: "Recent check-ins show a steady pattern. A friendly call can help keep the connection going.",
    noSuggestions: "No new suggestions today. Keep up the regular check-ins.",
    trendDisclaimer: "Mood trends are analyzed by AI and may be inaccurate or contain mistakes. This is not a diagnosis.", languageLabel: "Thai",
    phoneTitle: "Demo phone page", phoneDescription: "This screen belongs to Palm’s call-agent component. The dashboard and seed data are ready for it.", phoneBack: "Back to care dashboard",
    familyOverviewTab: "Overview", familyMedicationTab: "Medicine calendar", calendarTitle: "Medication calendar", calendarIntro: "A shared view of reported doses. It does not change the prescribed schedule.",
    calendarTaken: "All taken", calendarMissed: "Not taken", calendarPartial: "Partially taken", calendarUnlogged: "Not logged", calendarSelectDay: "Select a day to see dose details.", calendarDoses: "Dose details", calendarNoMedicationAccess: "Medication details are not shared with this family member.", calendarEmptyMedication: "No medication schedule is available for this elder.", calendarNoEvents: "No doses were logged for this day.",
  },
  th: {
    language: "English", care: "ผู้ดูแล", family: "ครอบครัว", simulate: "จำลองวันถัดไป",
    todayPlan: "แผนการดูแลวันนี้", todayPlanIntro: "รายชื่อผู้สูงอายุที่ควรมีผู้ดูแลพูดคุยด้วยวันนี้",
    suggestedTopics: "หัวข้อแนะนำ", messageFamily: "ส่งข้อความหาครอบครัว", askVolunteer: "ขอให้ผู้ดูแลในพื้นที่ไปเยี่ยม",
    mockSend: "ส่งข้อความตัวอย่าง", cancel: "ยกเลิก", lineDraft: "ข้อความถึงครอบครัว", taskCreated: "สร้างงานเยี่ยมตัวอย่างแล้ว",
    messageSent: "เตรียมข้อความตัวอย่างแล้ว ยังไม่ได้ส่งไปยัง LINE", openCall: "เปิดหน้าการโทร", noPlan: "วันนี้ไม่มีรายชื่อที่ต้องติดต่อเป็นพิเศษ",
    careCircle: "เครือข่ายการดูแล", eldersConnected: "ผู้สูงอายุในระบบ", checkins: "ติดตามวันนี้", needHuman: "ควรมีคนติดตาม",
    sharedCare: "ดูแลร่วมกัน", familiesLocal: "ผู้ป่วยที่มีผู้ดูแลเสริมในพื้นที่", callHistory: "ประวัติการโทรคุยกับ AI", selectedElder: "สำหรับผู้สูงอายุที่รับบริการ",
    coordination: "ภาระการดูแลของวันนี้", todaysCheckins: "คนไข้ที่ควรพบ/คุยด้วย", sharedQueue: "แบ่งกันดูแล เพื่อไม่ให้ภาระตกอยู่กับคนใดคนหนึ่ง", elders: "ท่าน",
    familyVolunteer: "ครอบครัวและผู้ดูแลในพื้นที่", careTeam: "ผู้ดูแล", noConcerns: "ยังไม่มีเรื่องที่ต้องติดตาม",
    tierContactToday: "ต้องติดต่อวันนี้", tierKeepAnEye: "ควรติดตาม", tierDoingFine: "ปกติดี", expandTier: "แสดงรายชื่อ", collapseTier: "ซ่อนรายชื่อ",
    profile: "ข้อมูลผู้สูงอายุ · ข้อมูลตัวอย่าง", dailyCall: "โทรทุกวัน", contacted: "ทำเครื่องหมายว่าติดต่อแล้ว", contactedToday: "ติดต่อแล้ววันนี้", humanUnrecorded: "ยกเลิกบันทึกการติดต่อแล้ว", callNow: "โทรเลย",
    mood: "แนวโน้มอารมณ์", wellbeing: "สุขภาวะ", days14: "14 วัน", meds: "บันทึกการใช้ยา", dailyLog: "บันทึกประจำวัน", day: "วันที่",
    journalIntro: "ตรวจสอบและแก้ไขสถานะยาตามเวลา ระบบจะบันทึกว่าแก้ไขโดยผู้ดูแล", taken: "รับประทานแล้ว", missed: "ยังไม่ได้รับประทาน", unlogged: "ยังไม่บันทึก",
    editedByTeam: "แก้ไขโดยผู้ดูแล", reportedInCall: "แจ้งระหว่างโทร", scheduledDose: "ยาตามกำหนด", noDoses: "ไม่มีรายการยาตามกำหนดในวันนี้",
    logDisclaimer: "บันทึกนี้ใช้เพื่อประสานงานเท่านั้น ไม่ได้เปลี่ยนคำสั่งใช้ยา", callHistoryTitle: "ประวัติการโทรคุยกับ AI", calls: "ครั้ง",
    flags: "การแจ้งเตือน", needsAttention: "เรื่องที่ควรติดตาม", noOpenFlags: "ไม่มีการแจ้งเตือนที่ค้างอยู่", callAgentSlot: "ส่วนเชื่อมต่อระบบโทร", callPanelSlot: "พื้นที่สำหรับหน้าจอโทร",
    palmSlot: "สามารถเพิ่มหน้าจอโทรของ Palm ได้โดยไม่ต้องเปลี่ยนส่วนอื่นของแดชบอร์ด", updatedDose: "อัปเดตบันทึกการใช้ยาแล้ว", humanRecorded: "บันทึกการติดต่อแล้ว", dayAdvanced: "จำลองวันถัดไปแล้ว",
    familyIntro: "โทรถามไถ่กันทุกวัน", callMum: "โทรหา{parent}",
    doingWell: "วันนี้สบายดี", worthCall: "วันนี้ควรโทรไปคุยกับ{parent}นะ", urgentAttention: "ควรติดตามโดยเร็ว", latestCall: "สรุปการพูดคุย", howToday: "อารมณ์ของ{parent}",
    medicines: "สรุปการรับประทานยา", thisWeek: "สัปดาห์นี้", howBeen: "ช่วงที่ผ่านมา", recentMood: "แนวโน้มอารมณ์ล่าสุด", familyCheckin: "ติดตามในครอบครัว", thingsKnow: "เรื่องที่ควรรู้",
    noFlagsShared: "วันนี้ไม่มีเรื่องแจ้งเตือนสำหรับครอบครัว", weeklyNote: "สรุปรายสัปดาห์", weeklyDigest: "อัปเดตสั้น ๆ สำหรับครอบครัว", previewOnly: "ตัวอย่าง",
    elderChoice: "สิทธิ์ที่ผู้สูงอายุเลือก · มุมมองครอบครัว", familySharing: "การแชร์ข้อมูลและความยินยอม", sharingIntro: "เลือกได้ว่าจะให้สมาชิกแต่ละคนเห็นข้อมูลใด ระบบจะตรวจสอบสิทธิ์ทุกครั้งที่เรียกดู",
    siblingPreview: "เลือกสมาชิกครอบครัวในตัวอย่างนี้", openFamily: "เปิดหน้าครอบครัว", openFamilyHelp: "อนุญาตให้สมาชิกครอบครัวเห็นข้อมูลสรุป",
    callSummaries: "สรุปการโทร", callSummariesHelp: "บันทึกการโทรสั้น ๆ และเรื่องราวดี ๆ", medicationUpdates: "ข้อมูลการใช้ยา", medicationUpdatesHelp: "กำหนดยาและการรายงานว่ารับประทานแล้ว",
    moodTrend: "แนวโน้มอารมณ์", moodTrendHelp: "แนวโน้มจากการโทรครั้งที่ผ่านมา", flagsAlerts: "การแจ้งเตือน", flagsAlertsHelp: "เรื่องที่ครอบครัวอาจต้องช่วยติดตาม",
    transcript: "บทถอดเสียงการโทร", transcriptHelp: "คำพูดส่วนตัวจากบทสนทนา", weeklyConsent: "สรุปรายสัปดาห์", weeklyConsentHelp: "สรุปประจำสัปดาห์สำหรับสมาชิกคนนี้",
    dailyConsent: "สรุปประจำวัน", dailyConsentHelp: "สรุปเรื่องราวในแต่ละวัน แชร์เมื่อผู้สูงอายุยินยอมเท่านั้น", saveSharing: "บันทึกการตั้งค่าแชร์ข้อมูล", sharingSaved: "บันทึกการตั้งค่าการแชร์แล้ว",
    accessEnforced: "หากไม่ได้รับอนุญาต สมาชิกจะไม่เห็นข้อมูลส่วนนั้น แม้จะพยายามเรียกข้อมูลโดยตรงก็ตาม",
    lockedTitle: "สมาชิกคนนี้ไม่ได้รับอนุญาตให้ดูข้อมูล", lockedHelp: "ผู้สูงอายุสามารถเปลี่ยนการตั้งค่าการแชร์ได้ที่นี่ สมาชิกครอบครัวไม่สามารถเปิดดูส่วนที่เป็นส่วนตัวด้วยการเปลี่ยนหน้าเว็บหรือคำขอ API",
    latestCallSection: "สรุปการพูดคุย", english: "English", thai: "ภาษาไทย", digestTitle: "สรุปวันนี้", dailyDigestTitle: "สรุปวันของ{parent}",
    digestNoSections: "ขณะนี้ไม่มีข้อมูลประจำวันที่แชร์ให้สมาชิกคนนี้", digestNoCall: "ไม่มีสรุปการโทรของวันนี้", digestDate: "วันที่",
    digestCall: "อารมณ์ของ{parent}", digestMeds: "สรุปการรับประทานยา", digestMood: "คำแนะนำ", digestFlags: "เรื่องที่ต้องติดตาม", digestNoMood: "ไม่มีบันทึกอารมณ์ของวันนี้",
    insights: "การพูดคุยเรื่องอารมณ์", insightsTitle: "คำแนะนำ", insightMoodTitle: "ลองโทรถามไถ่ด้วยความห่วงใย", insightMood: "ช่วงนี้แนวโน้มอารมณ์ต่ำกว่าปกติ ลองโทรถามว่าวันนี้รู้สึกอย่างไร",
    insightMedicineTitle: "ช่วยกันติดตามเรื่องยา", insightMedicine: "มีรายการยาที่ระบุว่ายังไม่ได้รับประทาน ลองถามถึงกิจวัตรการใช้ยา โดยไม่เปลี่ยนแปลงคำสั่งใช้ยา",
    insightRefillTitle: "วางแผนเติมยาล่วงหน้า", insightRefill: "ยาอาจใกล้หมด ลองประสานงานกับครอบครัวหรือผู้ดูแล",
    insightPositiveTitle: "แบ่งปันช่วงเวลาดี ๆ ต่อไป", insightPositive: "การพูดคุยช่วงล่าสุดเป็นไปอย่างสม่ำเสมอ โทรทักทายกันต่อเพื่อรักษาความใกล้ชิด",
    noSuggestions: "วันนี้ยังไม่มีข้อแนะนำเพิ่มเติม โทรถามไถ่กันเป็นประจำต่อไป", trendDisclaimer: "แนวโน้มอารมณ์ถูกวิเคราะห์จาก AI อาจจะมีข้อผิดพลาด · เป็นเพียงแนวโน้ม ไม่ใช่การวินิจฉัย", languageLabel: "ไทย",
    phoneTitle: "หน้าจอโทรตัวอย่าง", phoneDescription: "หน้าจอนี้เป็นส่วนของระบบโทรโดย Palm ส่วนแดชบอร์ดและข้อมูลตัวอย่างพร้อมใช้งานแล้ว", phoneBack: "กลับไปหน้าแดชบอร์ดผู้ดูแล",
    familyOverviewTab: "ภาพรวม", familyMedicationTab: "ปฏิทินการใช้ยา", calendarTitle: "ปฏิทินการใช้ยา", calendarIntro: "แสดงสถานะยาที่มีการรายงานเพื่อช่วยกันดูแล ไม่ได้เปลี่ยนแผนการใช้ยาที่แพทย์สั่ง",
    calendarTaken: "รับประทานครบแล้ว", calendarMissed: "ไม่ได้รับประทาน", calendarPartial: "รับประทานบางส่วน", calendarUnlogged: "ยังไม่บันทึก", calendarSelectDay: "เลือกวันที่เพื่อดูรายละเอียดการรับประทานยา", calendarDoses: "รายละเอียดการใช้ยา", calendarNoMedicationAccess: "สมาชิกครอบครัวคนนี้ไม่ได้รับอนุญาตให้ดูข้อมูลยา", calendarEmptyMedication: "ไม่มีตารางยาที่แชร์สำหรับผู้สูงอายุท่านนี้", calendarNoEvents: "ไม่มีบันทึกการใช้ยาในวันนี้",
  },
} as const;

export type CopyKey = keyof typeof copy.en;
const LanguageContext = createContext<{ language: Language; toggle: () => void; t: (key: CopyKey) => string }>({
  language: "th", toggle: () => {}, t: (key) => copy.th[key],
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem("doo-language") === "en" ? "en" : "th");
  const toggle = () => setLanguage((value) => {
    const next = value === "th" ? "en" : "th";
    localStorage.setItem("doo-language", next);
    return next;
  });
  const t = (key: CopyKey) => copy[language][key];
  return <LanguageContext.Provider value={{ language, toggle, t }}>{children}</LanguageContext.Provider>;
}

export function useLanguage() { return useContext(LanguageContext); }

const colorSurname: Record<string, string> = {
  somsri: "แดง", boonmee: "ทอง", lamduan: "ฟ้า", somchai: "เขียว",
  mali: "ชมพู", pranee: "ม่วง", chai: "ขาว", duang: "น้ำเงิน",
};

const elderEnglishNames: Record<string, [string, string, string]> = {
  somsri: ["Grandma Somsri", "Somsri", "Red"], boonmee: ["Grandpa Boonmee", "Boonmee", "Gold"],
  lamduan: ["Aunt Lamduan", "Lamduan", "Blue"], somchai: ["Uncle Somchai", "Somchai", "Green"],
  mali: ["Grandma Mali", "Mali", "Pink"], pranee: ["Aunt Pranee", "Pranee", "Purple"],
  chai: ["Uncle Chai", "Chai", "White"], duang: ["Grandma Duang", "Duang", "Navy"],
};

export function elderName(id: string, name: string, language: Language) {
  return language === "en" ? (elderEnglishNames[id]?.[0] || (/[^\u0000-\u007f]/.test(name) ? "Elder" : name)) : name;
}

export function elderDisplayName(id: string, name: string, nickname: string, language: Language = "th") {
  if (language === "en") {
    const [englishName, englishNickname, colour] = elderEnglishNames[id] || ["Elder", "Elder", "Care"];
    return `${englishName} (${englishNickname} ${colour})`;
  }
  return `${name} (${nickname} ${colorSurname[id] || "ใจดี"})`;
}

const provinceEnglish: Record<string, string> = {
  "ขอนแก่น": "Khon Kaen", "เชียงใหม่": "Chiang Mai", "สงขลา": "Songkhla", "นครราชสีมา": "Nakhon Ratchasima",
};

export function localizeProvince(value: string, language: Language) {
  return language === "en" ? (provinceEnglish[value] || (/[^\u0000-\u007f]/.test(value) ? "Location on file" : value)) : value;
}

const doseEnglish: Record<string, string> = {
  "1 เม็ด หลังอาหารเย็น": "1 tablet after dinner", "1 เม็ด หลังอาหารเช้า": "1 tablet after breakfast",
  "1 เม็ด ตอนเช้า": "1 tablet in the morning", "1 เม็ด ตอนเย็น": "1 tablet in the evening",
  "1 เม็ด หลังอาหาร": "1 tablet after a meal", "ตามที่แพทย์สั่ง": "As prescribed",
};

export function localizeDoseText(value: string, language: Language) {
  return language === "en" ? (doseEnglish[value] || (/[^\u0000-\u007f]/.test(value) ? "Schedule on file" : value)) : value;
}

const warmDetailEnglish: Record<string, string> = {
  "เล่าเรื่องหลานที่ชอบเล่นฟุตบอล": "She talked about her grandchildren, who enjoy playing football.",
};

export function localizeWarmDetail(value: string, language: Language) {
  return language === "en" ? (warmDetailEnglish[value] || "A warm moment from the conversation.") : value;
}

const contactEnglishNames: Record<string, string> = {
  daughter_somsri: "Nida", son_somsri: "Somchai", daughter_lamduan: "Woraphon", son_mali: "Akechai",
};

export function localizeContactName(id: string, name: string, language: Language) {
  return language === "en" ? (contactEnglishNames[id] || (/[^\u0000-\u007f]/.test(name) ? "Family member" : name)) : name;
}

export function localizeTranscript(value: string, language: Language) {
  if (language === "th") return value;
  return value.split("\n").map((line) => {
    if (line.startsWith("ผู้ช่วย:")) return `Assistant: ${line.slice("ผู้ช่วย:".length).trim() === "วันนี้รู้สึกอย่างไรบ้างคะ" ? "How are you feeling today?" : "How are you feeling today?"}`;
    if (line.startsWith("ผู้สูงอายุ:")) {
      const text = line.slice("ผู้สูงอายุ:".length).trim();
      if (text.includes("คิดถึงหลาน")) return "Elder: I miss my grandchildren today.";
      if (text.includes("คิดถึงครอบครัว")) return "Elder: I miss my family today.";
      return "Elder: (Thai response; English translation unavailable.)";
    }
    return "";
  }).filter(Boolean).join("\n") || "English transcript unavailable for this call.";
}

const medicationPurposeTh: Record<string, string> = {
  metformin: "ยาเบาหวาน",
  amlodipine: "ยาควบคุมความดันโลหิต",
  losartan: "ยาควบคุมความดันโลหิต",
};

export function medicationDisplayName(name: string, language: Language) {
  if (language !== "th") return /[^\u0000-\u007f]/.test(name) ? "Medication" : name;
  const purpose = medicationPurposeTh[name.trim().toLocaleLowerCase()];
  return purpose ? `${name} · ${purpose}` : name;
}

export function translateSignal(value: string, language: Language): string {
  if (language === "en") {
    if (!/[^\u0000-\u007f]/.test(value)) return value;
    if (value.includes("หกล้ม") || value.includes("ล้ม")) return "A fall-related follow-up was recorded.";
    if (value.includes("พลาดยา")) return "A missed medicine dose was recorded.";
    if (value.includes("ยาใกล้หมด") || value.includes("เติมยา")) return "A medicine refill may be due soon.";
    return "A follow-up item was recorded; its English wording is unavailable.";
  }
  const missed = value.match(/(\d+) missed dose/);
  if (missed) return `พลาดยาตามกำหนด ${missed[1]} ครั้ง`;
  const contact = value.match(/No human contact recorded for (\d+) days?/i);
  if (contact) return `ผู้ดูแลยังไม่ได้ติดต่อมา ${contact[1]} วัน`;
  const refill = value.match(/(.+) refill due in (\d+) days?/i);
  if (refill) return `${refill[1]} อาจต้องเติมยาในอีก ${refill[2]} วัน`;
  const calls = value.match(/(?:Three missed calls|No answer on (\d+) calls) in a row/i);
  if (calls) return `ไม่ได้รับสาย ${calls[1] || "3"} ครั้งติดต่อกัน`;
  if (value.includes("Low mood for 3 days with a missed dose")) return "อารมณ์ไม่สดใสต่อเนื่อง 3 วันและพลาดยา ควรโทรถามไถ่";
  if (value.includes("Mood trend is worth checking")) return "ควรติดตามแนวโน้มอารมณ์";
  if (value.includes("Mood trend needs attention")) return "แนวโน้มอารมณ์ควรได้รับการติดตาม";
  if (value.includes("Your parent has seemed low for several days")) return "ช่วงนี้คุณแม่ดูไม่ค่อยสดใส ลองโทรถามไถ่ด้วยความห่วงใย";
  const familyMissed = value.match(/Your parent missed (\d+) scheduled medicine doses? recently/i);
  if (familyMissed) return `คุณแม่พลาดยาตามกำหนด ${familyMissed[1]} ครั้งในช่วงที่ผ่านมา`;
  if (value.includes("Your parent missed")) return "คุณแม่พลาดยาตามกำหนด ควรโทรสอบถามด้วยความห่วงใย";
  if (value.includes("Your parent may appreciate a check-in")) return "คุณแม่อาจอยากให้โทรถามไถ่";
  return value;
}
