import { useMemo, useState } from "react";
import { localizeDoseText, medicationDisplayName, useLanguage } from "./i18n";

type DoseEvent = { scheduled_at: string; status: string; source: string };
type Medication = { name: string; dose_text: string; times?: string[]; events?: DoseEvent[] };
type DayStatus = "taken" | "missed" | "partial" | "unlogged";
type DoseStatus = Exclude<DayStatus, "partial">;

function dateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function doseStatus(status?: string): DoseStatus {
  return status === "taken" || status === "missed" ? status : "unlogged";
}

function dosesForDay(medication: Medication, day: string) {
  const events = (medication.events || []).filter((event) => event.scheduled_at.slice(0, 10) === day);
  const scheduled = events.filter((event) => event.source !== "call");
  const report = events.find((event) => event.source === "call" && doseStatus(event.status) !== "unlogged");
  const times = medication.times?.length ? medication.times : [...new Set(scheduled.map((event) => event.scheduled_at.slice(11, 16)))];
  const doses = times.map((time) => {
    const event = scheduled.find((entry) => entry.scheduled_at.slice(11, 16) === time);
    return { time, status: doseStatus(event?.status), source: event?.source };
  });
  // A call report gives a status for the day without establishing a dose time.
  const replacesEmptyDose = report && doses.length === 1 && doses[0].source === undefined;
  const reportedDose = { time: "", status: doseStatus(report?.status), source: "call" };
  const countedStatuses = replacesEmptyDose || (report && !doses.length)
    ? [reportedDose.status]
    : doses.map(({ status }) => status);
  return {
    doses: report ? [...(replacesEmptyDose ? [] : doses), reportedDose] : doses,
    countedStatuses: countedStatuses.length ? countedStatuses : ["unlogged"],
    hasReport: Boolean(report),
  };
}

function statusForDay(medications: Medication[], key: string): DayStatus {
  const logs = medications.map((medication) => dosesForDay(medication, key));
  const statuses = logs.flatMap(({ countedStatuses }) => countedStatuses);
  const taken = statuses.filter((status) => status === "taken").length;
  const missed = statuses.filter((status) => status === "missed").length;
  if (!taken && !missed) return logs.some(({ hasReport }) => hasReport) ? "partial" : "unlogged";
  if (taken === statuses.length) return "taken";
  if (missed > 0 && taken === 0) return "missed";
  return "partial";
}

const statusCopy = {
  taken: "calendarTaken",
  missed: "calendarMissed",
  partial: "calendarPartial",
  unlogged: "calendarUnlogged",
} as const;

export function FamilyMedicationCalendar({ medications }: { medications: Medication[] }) {
  const { language, t } = useLanguage();
  const now = new Date();
  const [month, setMonth] = useState(() => new Date(now.getFullYear(), now.getMonth(), 1));
  const [selectedDay, setSelectedDay] = useState(() => dateKey(now.getFullYear(), now.getMonth(), now.getDate()));
  const days = useMemo(() => {
    const year = month.getFullYear();
    const monthIndex = month.getMonth();
    const firstOffset = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
    const monthLength = new Date(year, monthIndex + 1, 0).getDate();
    return [
      ...Array.from({ length: firstOffset }, () => null as null | number),
      ...Array.from({ length: monthLength }, (_, index) => index + 1),
    ];
  }, [month]);
  const weekDays = language === "th"
    ? ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."]
    : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const monthLabel = month.toLocaleDateString(language === "th" ? "th-TH" : "en-GB", { month: "long", year: "numeric" });
  const selected = new Date(`${selectedDay}T12:00:00`);
  const selectedLabel = selected.toLocaleDateString(language === "th" ? "th-TH" : "en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const selectedEvents = medications.map((medication) => ({ medication, doses: dosesForDay(medication, selectedDay).doses }));
  const goMonth = (delta: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(next);
    setSelectedDay(dateKey(next.getFullYear(), next.getMonth(), 1));
  };

  return <section className="card medication-calendar">
    <div className="section-head calendar-heading"><div><p className="eyebrow">{t("medicines")}</p><h2>{t("calendarTitle")}</h2></div></div>
    <p className="muted calendar-intro">{t("calendarIntro")}</p>
    <div className="calendar-legend" aria-label={language === "th" ? "คำอธิบายสถานะยา" : "Medication status legend"}>
      {(Object.keys(statusCopy) as DayStatus[]).map((status) => <span key={status}><i className={`calendar-key status-${status}`} />{t(statusCopy[status])}</span>)}
    </div>
    <div className="calendar-layout">
      <div className="calendar-month">
        <div className="calendar-month-nav"><button className="outline" aria-label={language === "th" ? "เดือนก่อนหน้า" : "Previous month"} onClick={() => goMonth(-1)}>‹</button><h3>{monthLabel}</h3><button className="outline" aria-label={language === "th" ? "เดือนถัดไป" : "Next month"} onClick={() => goMonth(1)}>›</button></div>
        <div className="calendar-grid" role="grid" aria-label={monthLabel}>
          {weekDays.map((day) => <span className="calendar-weekday" role="columnheader" key={day}>{day}</span>)}
          {days.map((day, index) => day === null
            ? <span className="calendar-empty" key={`blank-${index}`} />
            : <button
                key={day}
                type="button"
                role="gridcell"
                aria-pressed={selectedDay === dateKey(month.getFullYear(), month.getMonth(), day)}
                aria-label={`${day} ${monthLabel}: ${t(statusCopy[statusForDay(medications, dateKey(month.getFullYear(), month.getMonth(), day))])}`}
                className={`calendar-day status-${statusForDay(medications, dateKey(month.getFullYear(), month.getMonth(), day))}${selectedDay === dateKey(month.getFullYear(), month.getMonth(), day) ? " selected" : ""}`}
                onClick={() => setSelectedDay(dateKey(month.getFullYear(), month.getMonth(), day))}
              >{day}</button>)}
        </div>
      </div>
      <div className="calendar-day-details">
        <p className="eyebrow">{t("calendarDoses")}</p><h3>{selectedLabel}</h3>
        {selectedEvents.every(({ doses }) => doses.length === 0) && <p className="muted">{t("calendarNoEvents")}</p>}
        {selectedEvents.map(({ medication, doses }) => <article className="calendar-medication" key={medication.name}>
          <strong>{medicationDisplayName(medication.name, language)}</strong>
          <small>{localizeDoseText(medication.dose_text,language)}</small>
          {doses.map((dose) => <span className="calendar-dose" key={dose.time || "call"}>
            {dose.source === "call" ? <span>{t("reportedInCall")}</span> : <time>{dose.time}</time>}
            <b className={`dose-status status-${dose.status}`}>{t(dose.status === "taken" ? "taken" : statusCopy[dose.status])}</b>
          </span>)}
        </article>)}
      </div>
    </div>
  </section>;
}
