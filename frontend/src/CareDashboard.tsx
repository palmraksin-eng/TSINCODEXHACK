import { useEffect, useState } from "react";
import { post, request } from "./api";
import { MoodChart } from "./MoodChart";
import { elderDisplayName, medicationDisplayName, translateSignal, useLanguage } from "./i18n";

type QueueItem = { elder: { id: string; name_th: string; nickname_th: string; province: string; mode: string }; score: number; reasons: string[]; state: string; contacted_today: boolean };
type Detail = { elder: Record<string, any>; medications: any[]; calls: any[]; mood_points: any[]; dose_events: any[]; alerts: any[]; signals: any };

function localDateInputValue() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

export function CareDashboard() {
  const { language, toggle, t } = useLanguage();
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selected, setSelected] = useState("somsri");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState("");
  const [journalDate, setJournalDate] = useState(localDateInputValue);
  const refresh = async () => {
    const rows = await request<QueueItem[]>("/triage");
    setQueue(rows);
    const d = await request<Detail>(`/elders/${selected}`);
    setDetail(d);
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
  const journalEvents = (detail?.dose_events || []).filter((event: any) => event.scheduled_at.slice(0, 10) === journalDate);
  const attentionCount = queue.filter((row) => row.score >= 15).length;
  const remoteCount = queue.filter((row) => row.elder.mode === "family_remote").length;
  const selectedContacted = queue.find((row) => row.elder.id === selected)?.contacted_today ?? false;
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="/">DOO <span>ดูแล</span></a><nav><a className="active" href="/care">{t("care")}</a><a href="/family/somsri">{t("family")}</a></nav><button className="outline language-switch" onClick={toggle}>{t("language")}</button><button className="outline" onClick={simulate}>{t("simulate")}</button></header>
    <main className="dashboard-layout">
      <section className="metric-strip">
        <div className="metric-tile"><span className="metric-glyph green">◌</span><div><small>{t("careCircle")}</small><strong>{queue.length}</strong><span>{t("eldersConnected")}</span></div></div>
        <div className="metric-tile"><span className="metric-glyph amber">↗</span><div><small>{t("checkins")}</small><strong>{attentionCount}</strong><span>{t("needHuman")}</span></div></div>
        <div className="metric-tile"><span className="metric-glyph blue">⌂</span><div><small>{t("sharedCare")}</small><strong>{remoteCount}</strong><span>{t("familiesLocal")}</span></div></div>
        <div className="metric-tile"><span className="metric-glyph pale">◷</span><div><small>{t("callHistory")}</small><strong>{detail?.calls.length || 0}</strong><span>{t("selectedElder")}</span></div></div>
      </section>
      <aside className="queue-panel">
        <div className="section-head"><div><p className="eyebrow">{t("coordination")}</p><h1>{t("todaysCheckins")}</h1></div><span className="count-pill">{queue.length} {t("elders")}</span></div>
        <p className="muted">{t("sharedQueue")}</p>
        <div className="queue-list">{queue.map((item) => <div key={item.elder.id} className={`queue-row ${item.elder.id === selected ? "selected" : ""} ${item.contacted_today ? "is-contacted" : ""}`}>
          <button className="queue-select" onClick={() => setSelected(item.elder.id)}>
            <span className={`avatar ${item.state === "needs_attention" ? "urgent" : ""}`}>{item.elder.name_th.slice(0, 1)}</span>
            <span className="row-copy"><strong>{elderDisplayName(item.elder.id,item.elder.name_th,item.elder.nickname_th)}</strong><small>{item.elder.province} · {item.elder.mode === "family_remote" ? t("familyVolunteer") : t("careTeam")}</small><small>{translateSignal(item.reasons[0] || t("noConcerns"),language)}</small></span>
            <span className={`score ${item.score <= 10 ? "score-good" : item.score <= 30 ? "score-watch" : "score-urgent"}`} title={`Triage score ${item.score}`}>{item.score}</span>
          </button>
          <label className="queue-contact"><input type="checkbox" checked={item.contacted_today} aria-label={`${item.elder.name_th}: ${item.contacted_today ? t("contactedToday") : t("contacted")}`} onChange={(event) => void setContacted(item.elder.id, event.target.checked)} /><span>{item.contacted_today ? t("contactedToday") : t("contacted")}</span></label>
        </div>)}</div>
      </aside>
      <section className="detail-panel">
        {detail && <>
          <div className="profile-head"><div><p className="eyebrow">{t("profile")}</p><h2>{elderDisplayName(detail.elder.id,detail.elder.name_th,detail.elder.nickname_th)}</h2><p className="muted">{detail.elder.age} · {detail.elder.province} · {t("dailyCall")} {detail.elder.checkin_time}</p></div><div className="head-actions"><label className="contacted-detail"><input type="checkbox" checked={selectedContacted} onChange={(event) => void setContacted(selected, event.target.checked)} /><span>{selectedContacted ? t("contactedToday") : t("contacted")}</span></label><button className="solid" onClick={() => setMessage(t("palmSlot"))}>{t("callNow")}</button></div></div>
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
                  <div className="journal-med-head"><span className="med-dot">✚</span><div><strong>{medicationDisplayName(med.name, language)}</strong><small>{med.dose_text} · {med.times.join(" · ")}</small></div><span className="journal-adherence">{med.adherence_7d}% <small>7d</small></span></div>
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
            <section className="card"><div className="section-head"><div><p className="eyebrow">{t("callHistory")}</p><h3>{t("callHistoryTitle")}</h3></div><span className="soft-tag">{detail.calls.length} {t("calls")}</span></div>{detail.calls.slice(0,4).map((call: any) => <article className="call-row" key={call.id}><span className="call-date">{call.started_at.slice(5,10)}</span><div><strong>{language === "th" ? call.summary_th : call.summary_en}</strong><small>{language === "th" ? call.transcript_th?.split("\n").at(-1) : call.warm_detail}</small></div></article>)}</section>
            <section className="card"><div className="section-head"><div><p className="eyebrow">{t("flags")}</p><h3>{t("needsAttention")}</h3></div></div>{detail.alerts.filter((a) => !a.resolved_at || a.derived).length ? detail.alerts.filter((a) => !a.resolved_at || a.derived).map((a, i) => <div className={`alert-row ${a.severity}`} key={a.id || `${a.kind}-${i}`}><span>!</span><div><strong>{translateSignal(a.reason,language)}</strong><small>{a.severity} · {a.created_at.slice(0,10)}</small></div>{!a.derived && <button className="text-link" onClick={() => resolve(a.id)}>{language === "th" ? "ปิดการแจ้งเตือน" : "Resolve"}</button>}</div>) : <p className="muted">{t("noOpenFlags")}</p>}</section>
            <section className="card call-slot"><p className="eyebrow">{t("callAgentSlot")}</p><strong>{t("callPanelSlot")}</strong><p className="muted">{t("palmSlot")}</p></section>
          </div>
        </>}
      </section>
    </main>
  </div>;
}
