import { useEffect, useState } from "react";
import { post, request } from "./api";
import { MoodChart } from "./MoodChart";
import { elderDisplayName, elderName, localizeDoseText, localizeProvince, localizeWarmDetail, medicationDisplayName, translateSignal, useLanguage } from "./i18n";

type QueueItem = { elder: { id: string; name_th: string; nickname_th: string; province: string; mode: string }; score: number; tier: "contact_today" | "keep_an_eye" | "doing_fine"; reasons: string[]; state: string; contacted_today: boolean };
type PlanItem = {
  elder: { id: string; name_th: string; nickname_th: string; province: string };
  action_th: string; explanation_th: string; action_en: string; explanation_en: string;
  suggested_topics_th: string[]; suggested_topics_en: string[]; line_message_th: string; line_message_en: string;
};
type Detail = { elder: Record<string, any>; medications: any[]; calls: any[]; mood_points: any[]; dose_events: any[]; alerts: any[]; signals: any };
type MockTask = { elderId: string; elderName: string; createdAt: string };

function localDateInputValue() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

export function CareDashboard() {
  const { language, toggle, t } = useLanguage();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [todayPlan, setTodayPlan] = useState<PlanItem[]>([]);
  const [selected, setSelected] = useState("somsri");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState("");
  const [journalDate, setJournalDate] = useState(localDateInputValue);
  const [messageFor, setMessageFor] = useState<PlanItem | null>(null);
  const [messageDraft, setMessageDraft] = useState("");
  const [mockTasks, setMockTasks] = useState<MockTask[]>([]);
  const [doingFineExpanded, setDoingFineExpanded] = useState(false);
  const refresh = async () => {
    const [rows, plan, d] = await Promise.all([
      request<QueueItem[]>("/triage"), request<PlanItem[]>("/todays-plan"), request<Detail>(`/elders/${selected}`),
    ]);
    setQueue(rows); setTodayPlan(plan); setDetail(d);
  };
  useEffect(() => { refresh().catch((e) => setMessage(e.message)); }, [selected]);
  const simulate = async () => { await post("/demo/simulate-next-day"); setMessage(t("dayAdvanced")); await refresh(); };
  const setContacted = async (elderId: string, contactedToday: boolean) => {
    const previous = queue.find((item) => item.elder.id === elderId)?.contacted_today ?? false;
    setQueue((rows) => rows.map((item) => item.elder.id === elderId ? { ...item, contacted_today: contactedToday } : item));
    try {
      await request(`/elders/${elderId}/contacted`, {
        method: "PUT", body: JSON.stringify({ contacted_today: contactedToday }),
      });
      setMessage(contactedToday ? t("humanRecorded") : t("humanUnrecorded"));
      await refresh();
    } catch (e) {
      setQueue((rows) => rows.map((item) => item.elder.id === elderId ? { ...item, contacted_today: previous } : item));
      setMessage(e instanceof Error ? e.message : "Could not update today's contact status.");
    }
  };
  const resolve = async (id: string) => { await post(`/alerts/${id}/resolve`); await refresh(); };
  const updateDose = async (eventId: string, status: string) => {
    try {
      await request(`/elders/${selected}/dose-events/${eventId}`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      await refresh();
      setMessage(t("updatedDose"));
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not update the medication journal."); }
  };
  const openCall = (item: PlanItem) => {
    const topics = language === "th" ? item.suggested_topics_th : item.suggested_topics_en;
    const base = (import.meta as any).env?.VITE_VOICE_URL || `${window.location.protocol}//${window.location.hostname}:8081`;
    const call = new URL("/call", base);
    call.searchParams.set("elderId", item.elder.id);
    call.searchParams.set("suggestedTopics", topics.join("|"));
    setSelected(item.elder.id);
    window.open(call.toString(), "_blank", "noopener,noreferrer");
  };
  const openFamilyMessage = (item: PlanItem) => {
    setMessageFor(item);
    setMessageDraft(language === "th" ? item.line_message_th : item.line_message_en);
  };
  const sendDemoMessage = () => { setMessage(t("messageSent")); setMessageFor(null); };
  const askVolunteer = (item: PlanItem) => {
    const name = elderDisplayName(item.elder.id, item.elder.name_th, item.elder.nickname_th, language);
    setMockTasks((tasks) => [{ elderId: item.elder.id, elderName: name, createdAt: new Date().toISOString() }, ...tasks]);
    setMessage(`${t("taskCreated")} ${name}`);
  };
  const journalEvents = (detail?.dose_events || []).filter((event: any) => event.scheduled_at.slice(0, 10) === journalDate);
  const selectedContacted = queue.find((row) => row.elder.id === selected)?.contacted_today ?? false;
  const contactToday = queue.filter((item) => item.tier === "contact_today");
  const keepAnEye = queue.filter((item) => item.tier === "keep_an_eye");
  const doingFine = queue.filter((item) => item.tier === "doing_fine");
  const renderQueueRows = (items: QueueItem[]) => <div className="queue-list">{items.map((item) => <div key={item.elder.id} className={`queue-row ${item.elder.id === selected ? "selected" : ""} ${item.contacted_today ? "is-contacted" : ""}`}>
    <button className="queue-select" onClick={() => setSelected(item.elder.id)}>
      <span className={`avatar ${item.state === "needs_attention" ? "urgent" : ""}`}>{elderName(item.elder.id, item.elder.name_th, language).slice(0, 1)}</span>
      <span className="row-copy"><strong>{elderDisplayName(item.elder.id,item.elder.name_th,item.elder.nickname_th,language)}</strong><small>{localizeProvince(item.elder.province, language)} · {item.elder.mode === "family_remote" ? t("familyVolunteer") : t("careTeam")}</small><small>{translateSignal(item.reasons[0] || t("noConcerns"),language)}</small></span>
    </button>
    <label className="queue-contact"><input type="checkbox" checked={item.contacted_today} aria-label={`${elderName(item.elder.id,item.elder.name_th,language)}: ${item.contacted_today ? t("contactedToday") : t("contacted")}`} onChange={(event) => void setContacted(item.elder.id, event.target.checked)} /><span>{item.contacted_today ? t("contactedToday") : t("contacted")}</span></label>
  </div>)}</div>;
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="/">DOO <span>{language === "th" ? "ดูแล" : "Care"}</span></a><nav><a className="active" href="/care">{t("care")}</a><a href="/family/somsri">{t("family")}</a></nav><button className="outline language-switch" onClick={toggle}>{t("language")}</button><button className="outline" onClick={simulate}>{t("simulate")}</button></header>
    <main className="dashboard-layout">
      <section className="today-plan">
        <div className="section-head"><div><p className="eyebrow">{t("coordination")}</p><h1>{t("todayPlan")}</h1><p className="muted">{t("todayPlanIntro")}</p></div><span className="count-pill">{todayPlan.length} {t("elders")}</span></div>
        {todayPlan.length === 0 ? <p className="muted">{t("noPlan")}</p> : <div className="plan-list">
          {todayPlan.map((item) => {
            const name = elderDisplayName(item.elder.id, item.elder.name_th, item.elder.nickname_th, language);
            const topics = language === "th" ? item.suggested_topics_th : item.suggested_topics_en;
            const action = language === "th" ? item.action_th : item.action_en;
            const explanation = language === "th" ? item.explanation_th : item.explanation_en;
            const taskExists = mockTasks.some((task) => task.elderId === item.elder.id);
            return <article className="plan-card" key={item.elder.id}>
              <p className="eyebrow">{localizeProvince(item.elder.province, language)}</p>
              <h2>{name}</h2>
              <p className="plan-action">{action}</p>
              <p className="plan-explanation">{explanation}</p>
              <div className="plan-topics"><strong>{t("suggestedTopics")}:</strong> {topics.join(" · ")}</div>
              <div className="plan-actions">
                <button className="solid" onClick={() => openCall(item)}>{t("callNow")}</button>
                <button className="outline" onClick={() => openFamilyMessage(item)}>{t("messageFamily")}</button>
                <button className="outline" onClick={() => askVolunteer(item)}>{t("askVolunteer")}</button>
              </div>
              {taskExists && <p className="plan-task-mark">✓ {t("taskCreated")}</p>}
            </article>;
          })}
        </div>}
      </section>
      <aside className="queue-panel">
        <div className="section-head"><div><p className="eyebrow">{t("coordination")}</p><h2>{t("todaysCheckins")}</h2></div><span className="count-pill">{queue.length} {t("elders")}</span></div>
        <p className="muted">{t("sharedQueue")}</p>
        <section className="queue-tier"><div className="queue-tier-heading"><h3>{t("tierContactToday")}</h3><span>{contactToday.length}</span></div>{renderQueueRows(contactToday)}</section>
        <section className="queue-tier"><div className="queue-tier-heading"><h3>{t("tierKeepAnEye")}</h3><span>{keepAnEye.length}</span></div>{renderQueueRows(keepAnEye)}</section>
        <section className="queue-tier">
          <button className="queue-tier-toggle" aria-expanded={doingFineExpanded} onClick={() => setDoingFineExpanded((expanded) => !expanded)}>
            <strong>{t("tierDoingFine")}</strong><span>{doingFine.length}</span><small>{doingFineExpanded ? t("collapseTier") : t("expandTier")}</small><b aria-hidden="true">{doingFineExpanded ? "−" : "+"}</b>
          </button>
          {doingFineExpanded && renderQueueRows(doingFine)}
        </section>
      </aside>
      <section className="detail-panel">
        {detail && <>
          <div className="profile-head"><div><p className="eyebrow">{t("profile")}</p><h2>{elderDisplayName(detail.elder.id,detail.elder.name_th,detail.elder.nickname_th,language)}</h2><p className="muted">{detail.elder.age} · {localizeProvince(detail.elder.province,language)} · {t("dailyCall")} {detail.elder.checkin_time}</p></div><div className="head-actions"><label className="contacted-detail"><input type="checkbox" checked={selectedContacted} onChange={(event) => void setContacted(selected, event.target.checked)} /><span>{selectedContacted ? t("contactedToday") : t("contacted")}</span></label><button className="solid" onClick={() => setMessage(t("palmSlot"))}>{t("callNow")}</button></div></div>
          {message && <p className="toast">{message}</p>}
          <div className="reason-strip">{detail.signals.reasons?.slice(0,3).map((r: string) => <span key={r}>↗ {translateSignal(r,language)}</span>)}</div>
          <div className="content-grid">
            <section className="card chart-card"><div className="section-head"><div><p className="eyebrow">{t("wellbeing")}</p><h3>{t("mood")}</h3></div><span className="soft-tag">{t("days14")}</span></div><MoodChart points={detail.mood_points} language={language} /></section>
            <section id="meds" className="card medication-journal">
              <div className="section-head"><div><p className="eyebrow">{t("meds")}</p><h3>{t("dailyLog")}</h3></div><label className="journal-date">{t("day")}<input type="date" value={journalDate} onChange={(e) => setJournalDate(e.target.value)} /></label></div>
              <p className="journal-intro">{t("journalIntro")}</p>
              {detail.medications.map((med) => {
                const events = journalEvents.filter((event: any) => event.medication_id === med.id);
                return <div className="journal-med" key={med.id}>
                  <div className="journal-med-head"><span className="med-dot">✚</span><div><strong>{medicationDisplayName(med.name, language)}</strong><small>{localizeDoseText(med.dose_text,language)} · {med.times.join(" · ")}</small></div><span className="journal-adherence">{med.adherence_7d}% <small>7d</small></span></div>
                  {events.map((event: any) => <div className="journal-entry" key={event.id}>
                    <span className="journal-time">{event.scheduled_at.slice(11, 16)}</span>
                    <span className="journal-source">{event.source === "care_team_edit" ? t("editedByTeam") : event.source === "call_self_report" ? t("reportedInCall") : t("scheduledDose")}</span>
                    <div className="journal-controls" role="group" aria-label={`Dose status at ${event.scheduled_at.slice(11, 16)}`}>
                      {[ ["taken", t("taken")], ["missed", t("missed")], ["unknown", t("unlogged")] ].map(([value, label]) => <button key={value} className={`journal-choice ${event.status === value ? `is-${value}` : ""}`} aria-pressed={event.status === value} onClick={() => void updateDose(event.id, value)}>{label}</button>)}
                    </div>
                  </div>)}
                  {!events.length && <p className="journal-empty">{t("noDoses")}</p>}
                </div>;
              })}
              <p className="tiny muted">{t("logDisclaimer")}</p>
            </section>
            <section className="card"><div className="section-head"><div><p className="eyebrow">{t("callHistory")}</p><h3>{t("callHistoryTitle")}</h3></div><span className="soft-tag">{detail.calls.length} {t("calls")}</span></div>{detail.calls.slice(0,4).map((call: any) => <article className="call-row" key={call.id}><span className="call-date">{call.started_at.slice(5,10)}</span><div><strong>{language === "th" ? call.summary_th : call.summary_en}</strong><small>{language === "th" ? call.warm_detail : localizeWarmDetail(call.warm_detail,language)}</small></div></article>)}</section>
            <section className="card"><div className="section-head"><div><p className="eyebrow">{t("flags")}</p><h3>{t("needsAttention")}</h3></div></div>{detail.alerts.filter((a) => !a.resolved_at || a.derived).length ? detail.alerts.filter((a) => !a.resolved_at || a.derived).map((a, i) => <div className={`alert-row ${a.severity}`} key={a.id || `${a.kind}-${i}`}><span>!</span><div><strong>{translateSignal(a.reason,language)}</strong><small>{a.severity} · {a.created_at.slice(0,10)}</small></div>{!a.derived && <button className="text-link" onClick={() => resolve(a.id)}>{language === "th" ? "ปิดการแจ้งเตือน" : "Resolve"}</button>}</div>) : <p className="muted">{t("noOpenFlags")}</p>}</section>
            <section className="card call-slot"><p className="eyebrow">{t("callAgentSlot")}</p><strong>{t("callPanelSlot")}</strong><p className="muted">{t("palmSlot")}</p></section>
          </div>
        </>}
      </section>
    </main>
    {messageFor && <div className="modal-scrim" role="presentation" onClick={() => setMessageFor(null)}><section className="message-modal" role="dialog" aria-modal="true" aria-labelledby="message-title" onClick={(event) => event.stopPropagation()}>
      <div className="section-head"><div><p className="eyebrow">LINE · {elderDisplayName(messageFor.elder.id,messageFor.elder.name_th,messageFor.elder.nickname_th,language)}</p><h2 id="message-title">{t("lineDraft")}</h2></div><button className="outline" onClick={() => setMessageFor(null)}>{t("cancel")}</button></div>
      <textarea value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} rows={5} />
      <button className="solid" onClick={sendDemoMessage}>{t("mockSend")}</button>
    </section></div>}
  </div>;
}
