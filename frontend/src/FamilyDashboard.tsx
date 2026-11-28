import { useEffect, useState } from "react";
import { request } from "./api";
import { MoodChart } from "./MoodChart";

type Permissions = { dashboard_access: boolean; summary_access: boolean; medication_access: boolean; mood_access: boolean; flags_access: boolean; transcript_access: boolean; digest_consent: boolean };
type Contact = { id: string; name: string; relation: string } & Permissions;
type FamilyData = { elder: any; contact: any; permissions: Permissions; status?: any; summary?: any; medications?: any[]; mood_points?: any[]; flags?: any[]; digest?: any; transcript?: string };
const fields: { key: keyof Permissions; label: string; help: string }[] = [
  { key: "dashboard_access", label: "Open the family dashboard", help: "Allow this sibling to see any shared details." },
  { key: "summary_access", label: "Call summaries", help: "Short call notes and warm moments." },
  { key: "medication_access", label: "Medication updates", help: "Scheduled medicines and reported adherence." },
  { key: "mood_access", label: "Mood trend", help: "A gentle trend over recent calls." },
  { key: "flags_access", label: "Flags and alerts", help: "Items that may need a family check-in." },
  { key: "transcript_access", label: "Call transcript", help: "Private words from the conversation." },
  { key: "digest_consent", label: "Weekly digest", help: "A weekly summary for this sibling." },
];

export function FamilyDashboard({ elderId }: { elderId: string }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactId, setContactId] = useState("");
  const [data, setData] = useState<FamilyData | null>(null);
  const [choices, setChoices] = useState<Permissions | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [english, setEnglish] = useState(false);
  const load = async (id: string) => {
    setLoading(true); setMessage(""); setData(null);
    try { const value = await request<FamilyData>(`/family/${elderId}?contact_id=${encodeURIComponent(id)}`); setData(value); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Unable to load shared details."); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    request<Contact[]>(`/demo/family-contacts/${elderId}`).then((rows) => {
      setContacts(rows); const first = rows.find((c) => c.dashboard_access)?.id || rows[0]?.id || "";
      setContactId(first); if (first) void load(first);
    }).catch((e) => setMessage(e.message));
  }, [elderId]);
  const selected = contacts.find((c) => c.id === contactId);
  const permissions = choices || (selected ? {
    dashboard_access: Boolean(selected.dashboard_access), summary_access: Boolean(selected.summary_access),
    medication_access: Boolean(selected.medication_access), mood_access: Boolean(selected.mood_access),
    flags_access: Boolean(selected.flags_access), transcript_access: Boolean(selected.transcript_access),
    digest_consent: Boolean(selected.digest_consent),
  } : null);
  const saveConsent = async () => {
    if (!selected || !permissions) return;
    try {
      const result = await request<{ permissions: Permissions }>("/demo/consent", {
        method: "PATCH", body: JSON.stringify({ elder_id: elderId, contact_id: selected.id, ...permissions }),
      });
      setChoices(result.permissions); setContacts((rows) => rows.map((c) => c.id === selected.id ? { ...c, ...result.permissions } : c));
      setMessage("Sharing choices saved. The server applies them on the next request.");
      await load(selected.id);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save sharing choices."); }
  };
  const statusLabels: Record<string, string> = { doing_well: "Doing well", worth_a_call: "Worth a call today", needs_attention: "Needs attention now" };
  const statusClass = data?.status?.state === "needs_attention" ? "urgent" : data?.status?.state === "worth_a_call" ? "watch" : "good";
  return <div className="app-shell family-shell">
    <header className="topbar"><a className="brand" href="/">DOO <span>ดูแล</span></a><nav><a href="/care">Care team</a><a className="active" href={`/family/${elderId}`}>Family view</a></nav><span className="demo-label">DEMO · synthetic data</span></header>
    <main className="family-layout">
      <section className="family-main">
        <div className="family-title"><div className="avatar large">{data?.elder?.name_th?.slice(0, 1) || "♡"}</div><div><p className="eyebrow">A LITTLE CHECK-IN, EVERY DAY</p><h1>{data?.elder?.name_th || "Family dashboard"}</h1><p className="muted">Updates are shared only with each sibling’s permission.</p></div></div>
        {data?.status && <div className={`status-card ${statusClass}`}><span className="status-dot"/><div><strong>{statusLabels[data.status.state] || "Updates shared with you"}</strong><p>{data.status.reasons?.slice(0,2).join(" · ") || "No new concerns in the latest shared updates."}</p></div><button className="outline" onClick={() => setMessage("Call Mum using your usual phone.")}>Call Mum</button></div>}
        {loading && <p className="muted">Loading shared updates…</p>}
        {message && <p className="toast">{message}</p>}
        {!loading && !data && <section className="card locked-card"><div className="lock-icon">⌑</div><h2>These updates aren’t shared with this sibling</h2><p className="muted">Mum can change the sharing choices here. A sibling cannot open private sections by changing the page or API request.</p></section>}
        {data && <div className="content-grid family-grid">
          {data.summary && <section className="card family-summary"><div className="section-head"><div><p className="eyebrow">LATEST CALL</p><h2>How Mum is today</h2></div><div className="head-actions"><button className="outline" aria-pressed={english} onClick={() => setEnglish((v) => !v)}>{english ? "ภาษาไทย" : "English"}</button><span className="soft-tag">{data.summary.started_at?.slice(0,10)}</span></div></div><p className="summary-text">{english ? data.summary.summary_en : data.summary.summary_th}</p><p className="warm-detail">“{data.summary.warm_detail}”</p>{data.transcript && <details><summary>View transcript (consented)</summary><pre>{data.transcript}</pre></details>}</section>}
          {data.medications && <section className="card"><p className="eyebrow">MEDICINES</p><h3>This week</h3>{data.medications.map((m) => <div key={m.name} className="med-row"><span className="med-dot">✚</span><div><strong>{m.name}</strong><small>{m.adherence_7d}% / 7d · {m.adherence_30d}% / 30d · {m.dose_text}</small></div><b>{m.refill_days_remaining <= 5 ? `Refill ${m.refill_days_remaining}d` : `${m.pills_remaining} left`}</b></div>)}</section>}
          {data.mood_points && <section className="card"><p className="eyebrow">HOW SHE HAS BEEN</p><h3>Recent mood trend</h3><MoodChart points={data.mood_points} /></section>}
          {data.flags && <section className="card"><p className="eyebrow">FAMILY CHECK-IN</p><h3>Things to know</h3>{data.flags.length ? data.flags.map((flag, i) => <div className={`alert-row ${flag.severity}`} key={`${flag.kind}-${i}`}><span>!</span><div><strong>{flag.reason}</strong><small>{flag.created_at.slice(0,10)}</small></div></div>) : <p className="muted">No flags to share today.</p>}</section>}
          {data.digest && <section className="card"><p className="eyebrow">WEEKLY NOTE</p><h3>A small update for the family</h3><p className="muted">{data.digest.message}</p><span className="soft-tag">Preview only</span></section>}
        </div>}
      </section>
      <aside className="consent-side card"><p className="eyebrow">ELDER’S CHOICE · DEMO CONTROL</p><h2>What should family see?</h2><p className="muted">Set each sibling’s access separately. Every family API response is filtered on the server.</p>
        <label className="select-label">Sibling in this preview<select value={contactId} onChange={(e) => { setContactId(e.target.value); setChoices(null); void load(e.target.value); }}>
          {contacts.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.relation}</option>)}
        </select></label>
        <div className="consent-list">{fields.map((item) => <label className="consent-choice" key={item.key}><input type="checkbox" disabled={!permissions || (item.key !== "dashboard_access" && !permissions.dashboard_access)} checked={Boolean(permissions?.[item.key])} onChange={(e) => setChoices((p) => p ? { ...p, [item.key]: e.target.checked } : p)} /><span><strong>{item.label}</strong><small>{item.help}</small></span></label>)}</div>
        <button className="solid full-width" disabled={!selected || !permissions} onClick={saveConsent}>Save sharing choices</button>
        <p className="tiny muted">A sibling without permission receives no data for that section, even if they request its API route directly.</p>
      </aside>
    </main>
  </div>;
}
