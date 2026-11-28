import { useEffect, useState } from "react";
import { post, request } from "./api";
import { MoodChart } from "./MoodChart";

type QueueItem = { elder: { id: string; name_th: string; nickname_th: string; province: string; mode: string }; score: number; reasons: string[]; state: string };
type Detail = { elder: Record<string, any>; medications: any[]; calls: any[]; mood_points: any[]; dose_events: any[]; alerts: any[]; signals: any };

export function CareDashboard() {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selected, setSelected] = useState("somsri");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState("");
  const refresh = async () => {
    const rows = await request<QueueItem[]>("/triage");
    setQueue(rows);
    const d = await request<Detail>(`/elders/${selected}`);
    setDetail(d);
  };
  useEffect(() => { refresh().catch((e) => setMessage(e.message)); }, [selected]);
  const simulate = async () => { await post("/demo/simulate-next-day"); setMessage("Demo day advanced."); await refresh(); };
  const contacted = async () => { await post(`/elders/${selected}/contacted`); setMessage("Human contact recorded."); await refresh(); };
  const resolve = async (id: string) => { await post(`/alerts/${id}/resolve`); await refresh(); };
  const statuses = detail?.dose_events.slice(0, 10) || [];
  const attentionCount = queue.filter((row) => row.score >= 15).length;
  const remoteCount = queue.filter((row) => row.elder.mode === "family_remote").length;
  return <div className="app-shell">
    <header className="topbar"><a className="brand" href="/">DOO <span>ดูแล</span></a><nav><a className="active" href="/care">Care team</a><a href="/family/somsri">Family view</a></nav><button className="outline" onClick={simulate}>Simulate next day</button></header>
    <main className="dashboard-layout">
      <section className="metric-strip">
        <div className="metric-tile"><span className="metric-glyph green">◌</span><div><small>CARE CIRCLE</small><strong>{queue.length}</strong><span>elders connected</span></div></div>
        <div className="metric-tile"><span className="metric-glyph amber">↗</span><div><small>CHECK IN TODAY</small><strong>{attentionCount}</strong><span>need a human touch</span></div></div>
        <div className="metric-tile"><span className="metric-glyph blue">⌂</span><div><small>SHARED CARE</small><strong>{remoteCount}</strong><span>families + local team</span></div></div>
        <div className="metric-tile"><span className="metric-glyph pale">◷</span><div><small>CALL HISTORY</small><strong>{detail?.calls.length || 0}</strong><span>for selected elder</span></div></div>
      </section>
      <aside className="queue-panel">
        <div className="section-head"><div><p className="eyebrow">CARE COORDINATION</p><h1>Today’s check-ins</h1></div><span className="count-pill">{queue.length} elders</span></div>
        <p className="muted">A shared queue, so one sibling or volunteer does not carry the whole load.</p>
        <div className="queue-list">{queue.map((item) => <button key={item.elder.id} className={`queue-row ${item.elder.id === selected ? "selected" : ""}`} onClick={() => setSelected(item.elder.id)}>
          <span className={`avatar ${item.state === "needs_attention" ? "urgent" : ""}`}>{item.elder.name_th.slice(0, 1)}</span>
          <span className="row-copy"><strong>{item.elder.name_th}</strong><small>{item.elder.province} · {item.elder.mode === "family_remote" ? "Family + local volunteer" : "Care team"}</small><small>{item.reasons[0] || "No new concerns"}</small></span>
          <span className="score">{item.score}</span>
        </button>)}</div>
      </aside>
      <section className="detail-panel">
        {detail && <>
          <div className="profile-head"><div><p className="eyebrow">ELDER PROFILE · SYNTHETIC DEMO DATA</p><h2>{detail.elder.name_th} <span className="muted">({detail.elder.nickname_th})</span></h2><p className="muted">{detail.elder.age} · {detail.elder.province} · Daily call {detail.elder.checkin_time}</p></div><div className="head-actions"><button className="outline" onClick={contacted}>Mark contacted</button><button className="solid" onClick={() => setMessage("Call panel integration slot for Palm’s call agent.")}>Call now</button></div></div>
          {message && <p className="toast">{message}</p>}
          <div className="reason-strip">{detail.signals.reasons?.slice(0,3).map((r: string) => <span key={r}>↗ {r}</span>)}</div>
          <div className="content-grid">
            <section className="card chart-card"><div className="section-head"><div><p className="eyebrow">WELLBEING</p><h3>Mood trend</h3></div><span className="soft-tag">14 days</span></div><MoodChart points={detail.mood_points} /></section>
            <section id="meds" className="card"><div className="section-head"><div><p className="eyebrow">MEDICATIONS</p><h3>Adherence</h3></div></div>{detail.medications.map((m) => <div className="med-row" key={m.id}><span className="med-dot">✚</span><div><strong>{m.name}</strong><small>{m.dose_text} · {m.adherence_7d}% / 7d · {m.adherence_30d}% / 30d</small></div><b>{m.refill_days_remaining <= 5 ? `Refill ${m.refill_days_remaining}d` : `${m.pills_remaining} left`}</b></div>)}<div className="event-pills">{statuses.slice(0,7).reverse().map((e: any) => <span key={e.id} title={`${e.scheduled_at} · ${e.source}`} className={e.status === "taken" ? "taken" : e.status === "missed" ? "missed" : "unknown"}>{e.status === "taken" ? "✓" : e.status === "missed" ? "×" : "·"}</span>)}</div><p className="tiny muted">Most recent doses · self-reported unless witnessed</p></section>
            <section className="card"><div className="section-head"><div><p className="eyebrow">CALL HISTORY</p><h3>Recent conversations</h3></div><span className="soft-tag">{detail.calls.length} calls</span></div>{detail.calls.slice(0,4).map((call: any) => <article className="call-row" key={call.id}><span className="call-date">{call.started_at.slice(5,10)}</span><div><strong>{call.summary_en}</strong><small>{call.warm_detail}</small></div></article>)}</section>
            <section className="card"><div className="section-head"><div><p className="eyebrow">FLAGS</p><h3>Needs attention</h3></div></div>{detail.alerts.filter((a) => !a.resolved_at || a.derived).length ? detail.alerts.filter((a) => !a.resolved_at || a.derived).map((a, i) => <div className={`alert-row ${a.severity}`} key={a.id || `${a.kind}-${i}`}><span>!</span><div><strong>{a.reason}</strong><small>{a.severity} · {a.created_at.slice(0,10)}{a.derived ? " · clears automatically when the rule no longer matches" : ""}</small></div>{!a.derived && <button className="text-link" onClick={() => resolve(a.id)}>Resolve</button>}</div>) : <p className="muted">No open flags.</p>}</section>
            <section className="card consent-card"><div><p className="eyebrow">SHARING</p><h3>Family consent</h3><p className="muted">The elder’s choices are checked by the server on each family request.</p></div><a className="outline link-button" href={`/family/${selected}?consent=1`}>Manage demo choices</a></section>
            <section className="card call-slot"><p className="eyebrow">CALL AGENT INTEGRATION</p><strong>Call panel slot</strong><p className="muted">Palm’s call panel can mount here without changing the dashboard modules.</p></section>
          </div>
        </>}
      </section>
    </main>
  </div>;
}
