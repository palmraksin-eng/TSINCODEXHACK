import { useEffect, useMemo, useState } from "react";
import { request } from "./api";
import { MoodChart } from "./MoodChart";
import { FamilyMedicationCalendar } from "./FamilyMedicationCalendar";
import { elderName, localizeContactName, localizeDoseText, localizeWarmDetail, medicationDisplayName, translateSignal, useLanguage, type CopyKey } from "./i18n";

type Permissions = { dashboard_access: boolean; summary_access: boolean; medication_access: boolean; mood_access: boolean; flags_access: boolean; transcript_access: boolean; digest_consent: boolean; daily_digest_consent: boolean };
type Contact = { id: string; name: string; relation: string } & Permissions;
type FamilyData = { elder: any; contact: any; permissions: Permissions; status?: any; summary?: any; medications?: any[]; mood_points?: any[]; flags?: any[]; digest?: any; daily_digest?: any; transcript?: string };
const fields: { key: keyof Permissions; label: CopyKey; help: CopyKey }[] = [
  { key: "dashboard_access", label: "openFamily", help: "openFamilyHelp" },
  { key: "summary_access", label: "callSummaries", help: "callSummariesHelp" },
  { key: "medication_access", label: "medicationUpdates", help: "medicationUpdatesHelp" },
  { key: "mood_access", label: "moodTrend", help: "moodTrendHelp" },
  { key: "flags_access", label: "flagsAlerts", help: "flagsAlertsHelp" },
  { key: "transcript_access", label: "transcript", help: "transcriptHelp" },
  { key: "digest_consent", label: "weeklyConsent", help: "weeklyConsentHelp" },
  { key: "daily_digest_consent", label: "dailyConsent", help: "dailyConsentHelp" },
];

export function FamilyDashboard({ elderId }: { elderId: string }) {
  const { language, toggle, t } = useLanguage();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactId, setContactId] = useState("");
  const [data, setData] = useState<FamilyData | null>(null);
  const [choices, setChoices] = useState<Permissions | null>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [familyTab, setFamilyTab] = useState<"overview" | "medications">("overview");
  const load = async (id: string) => {
    setLoading(true); setMessage(""); setData(null);
    try { setData(await request<FamilyData>(`/family/${elderId}?contact_id=${encodeURIComponent(id)}`)); }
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
    digest_consent: Boolean(selected.digest_consent), daily_digest_consent: Boolean(selected.daily_digest_consent),
  } : null);
  const saveConsent = async () => {
    if (!selected || !permissions) return;
    try {
      const result = await request<{ permissions: Permissions }>("/demo/consent", {
        method: "PATCH", body: JSON.stringify({ elder_id: elderId, contact_id: selected.id, ...permissions }),
      });
      setChoices(result.permissions);
      setContacts((rows) => rows.map((c) => c.id === selected.id ? { ...c, ...result.permissions } : c));
      setMessage(t("sharingSaved")); await load(selected.id);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save sharing choices."); }
  };
  const parentPronoun = data?.elder?.sex === "M"
    ? (language === "th" ? "คุณพ่อ" : "your father")
    : (language === "th" ? "คุณแม่" : "your mother");
  const parentText = (key: Parameters<typeof t>[0]) => t(key).replaceAll("{parent}", parentPronoun);
  const signalText = (value: string) => language === "th"
    ? translateSignal(value, language).replaceAll("คุณแม่", parentPronoun)
    : translateSignal(value, language);
  const statusKey = data?.status?.state === "needs_attention" ? "urgentAttention" : data?.status?.state === "worth_a_call" ? "worthCall" : "doingWell";
  const statusLabel = statusKey === "worthCall" && language === "th"
    ? `วันนี้ควรโทรไปคุยกับ${parentPronoun}นะ`
    : parentText(statusKey);
  const statusClass = data?.status?.state === "needs_attention" ? "urgent" : data?.status?.state === "worth_a_call" ? "watch" : "good";
  const relationLabel = (relation: string) => language === "th"
    ? ({ daughter: "ลูกสาว", son: "ลูกชาย", sister: "พี่สาว/น้องสาว", brother: "พี่ชาย/น้องชาย", sibling: "พี่น้อง", relative: "ญาติ", wife: "ภรรยา", husband: "สามี", mother: "มารดา", father: "บิดา", caregiver: "ผู้ดูแล" }[relation] || "สมาชิกครอบครัว")
    : ({ daughter: "Daughter", son: "Son", sister: "Sister", brother: "Brother", sibling: "Sibling", relative: "Relative", wife: "Wife", husband: "Husband", mother: "Mother", father: "Father", caregiver: "Caregiver" }[relation] || "Family member");
  const insights = useMemo(() => {
    if (!data) return [] as string[];
    const suggestions: string[] = [];
    const recentMood = data.mood_points?.slice(0, 4).some((p: any) => p.status === "watch" || p.status === "alert" || (p.concern_score ?? 0) > 0.4);
    const missedDose = data.medications?.some((m: any) => m.events?.some((event: any) => event.status === "missed"));
    const refillSoon = data.medications?.some((m: any) => m.refill_days_remaining <= 5);
    if (recentMood) suggestions.push("mood");
    if (missedDose) suggestions.push("medicine");
    if (refillSoon) suggestions.push("refill");
    if (!suggestions.length) suggestions.push("positive");
    return suggestions;
  }, [data]);
  const digest = data?.daily_digest;
  const digestHasDetails = Boolean(digest && (digest.call_summary_th || digest.call_summary_en || digest.medication?.scheduled || digest.mood || digest.flags?.length));
  return <div className="app-shell family-shell">
    <header className="topbar"><a className="brand" href="/">DOO <span>{language === "th" ? "ดูแล" : "Care"}</span></a><nav><a href="/care">{t("care")}</a><a className="active" href={`/family/${elderId}`}>{t("family")}</a></nav><button className="outline language-switch" onClick={toggle}>{t("language")}</button><span className="demo-label">{language === "th" ? "ตัวอย่าง · ข้อมูลจำลอง" : "DEMO · synthetic data"}</span></header>
    <main className="family-layout">
      <section className="family-main">
        <div className="family-title"><div className="avatar large">{data?.elder?.name_th ? elderName(elderId,data.elder.name_th,language).slice(0, 1) : "♡"}</div><div><p className="eyebrow">{t("familyIntro")}</p><h1>{data?.elder?.name_th ? elderName(elderId,data.elder.name_th,language) : (language === "th" ? "หน้าครอบครัว" : "Family dashboard")}</h1></div></div>
        {data?.status && <div className={`status-card ${statusClass}`}><span className="status-dot"/><div><strong>{statusLabel}</strong><p>{data.status.reasons?.slice(0,2).map(signalText).join(" · ") || (language === "th" ? "ไม่มีเรื่องใหม่ที่ต้องติดตาม" : "No new concerns in the latest shared updates.")}</p></div><button className="outline" onClick={() => setMessage(language === "th" ? `โทรหา${parentPronoun}ด้วยโทรศัพท์ตามปกติ` : `Call ${parentPronoun} using your usual phone.`)}>{parentText("callMum")}</button></div>}
        {loading && <p className="muted">{language === "th" ? "กำลังโหลดข้อมูลที่แชร์…" : "Loading shared updates…"}</p>}
        {message && <p className="toast">{message}</p>}
        {!loading && !data && <section className="card locked-card"><div className="lock-icon">⌑</div><h2>{t("lockedTitle")}</h2><p className="muted">{t("lockedHelp")}</p></section>}
        {data && <div className="family-tabs" role="tablist" aria-label={language === "th" ? "หน้าครอบครัว" : "Family views"}>
          <button role="tab" aria-selected={familyTab === "overview"} className={familyTab === "overview" ? "active" : ""} onClick={() => setFamilyTab("overview")}>{t("familyOverviewTab")}</button>
          <button role="tab" aria-selected={familyTab === "medications"} className={familyTab === "medications" ? "active" : ""} onClick={() => setFamilyTab("medications")}>{t("familyMedicationTab")}</button>
        </div>}
        {data && familyTab === "medications" && (data.medications?.length
          ? <FamilyMedicationCalendar medications={data.medications} />
          : <section className="card locked-card"><h2>{data.medications ? t("calendarEmptyMedication") : t("calendarNoMedicationAccess")}</h2></section>)}
        {data && familyTab === "overview" && <div className="content-grid family-grid">
          {data.summary && <section className="card family-summary"><div className="section-head"><div><p className="eyebrow">{t("latestCallSection")}</p><h2>{parentText("howToday")}</h2></div><span className="soft-tag">{data.summary.started_at?.slice(0,10)}</span></div><p className="summary-text">{language === "th" ? data.summary.summary_th : data.summary.summary_en}</p><p className="warm-detail">“{language === "th" ? data.summary.warm_detail : localizeWarmDetail(data.summary.warm_detail,language)}”</p>{data.transcript && <details><summary>{language === "th" ? "ดูบทถอดเสียง (ได้รับอนุญาต)" : "View transcript (consented)"}</summary><pre>{language === "th" ? data.transcript : "A translated transcript is not available for this call."}</pre></details>}</section>}
          {data.daily_digest && <section className="card daily-digest"><div className="section-head"><div><p className="eyebrow">{t("digestTitle")}</p><h3>{parentText("dailyDigestTitle")}</h3></div><span className="soft-tag">{t("digestDate")} · {data.daily_digest.day}</span></div>
            {!digestHasDetails && <p className="muted">{t("digestNoSections")}</p>}
            {digestHasDetails && <div className="digest-sections">
              {(digest.call_summary_th || digest.call_summary_en) && <article><strong>{parentText("digestCall")}</strong><p>{language === "th" ? digest.call_summary_th : digest.call_summary_en}</p></article>}
              {digest.medication && <article><strong>{t("digestMeds")}</strong><p>{language === "th" ? `รับประทานแล้ว ${digest.medication.taken}/${digest.medication.scheduled} ครั้ง · พลาด ${digest.medication.missed} ครั้ง` : `${digest.medication.taken} of ${digest.medication.scheduled} doses taken · ${digest.medication.missed} missed`}</p></article>}
              {digest.mood && <article><strong>{t("digestMood")}</strong><p>{language === "th" ? (digest.mood.status === "stable" ? `แนวโน้มอารมณ์ของ${parentPronoun}วันนี้ใกล้เคียงปกติ` : `วันนี้ลองโทรถามไถ่${parentPronoun}ด้วยความห่วงใย`) : (digest.mood.status === "stable" ? "Today’s trend is close to usual." : "A kind check-in may be helpful today.")}</p></article>}
              {digest.flags?.length > 0 && <article><strong>{t("digestFlags")}</strong>{digest.flags.map((flag: any, i: number) => <p key={`${flag.kind}-${i}`}>{signalText(flag.reason)}</p>)}</article>}
            </div>}
          </section>}
          <section className="card insights-card"><div className="section-head"><div><p className="eyebrow">{t("insights")}</p><h3>{t("insightsTitle")}</h3></div><span className="insights-spark">✦</span></div>
            <div className="insight-list">{insights.map((key) => <article className="insight-item" key={key}><span className={`insight-icon insight-${key}`}>{key === "positive" ? "♡" : key === "refill" ? "＋" : key === "medicine" ? "✚" : "↗"}</span><div><strong>{t(key === "mood" ? "insightMoodTitle" : key === "medicine" ? "insightMedicineTitle" : key === "refill" ? "insightRefillTitle" : "insightPositiveTitle")}</strong><p>{key === "mood" && language === "th" ? `ช่วงนี้แนวโน้มอารมณ์ต่ำกว่าปกติ ลองโทรถาม${parentPronoun}ว่าวันนี้รู้สึกอย่างไร` : t(key === "mood" ? "insightMood" : key === "medicine" ? "insightMedicine" : key === "refill" ? "insightRefill" : "insightPositive")}</p></div></article>)}</div>
            <p className="tiny muted">{language === "th" ? "ข้อแนะนำจากข้อมูลที่แชร์ ไม่ใช่คำแนะนำทางการแพทย์" : "Suggestions use shared updates only; they are not medical advice."}</p>
          </section>
          {data.medications && <section className="card"><p className="eyebrow">{t("medicines")}</p><h3>{t("thisWeek")}</h3>{data.medications.map((m) => <div key={m.name} className="med-row"><span className="med-dot">✚</span><div><strong>{medicationDisplayName(m.name, language)}</strong><small>{m.adherence_7d}% / 7d · {m.adherence_30d}% / 30d · {localizeDoseText(m.dose_text,language)}</small></div><b>{m.refill_days_remaining <= 5 ? `${language === "th" ? "เติมยาใน" : "Refill in "}${m.refill_days_remaining}${language === "th" ? " วัน" : " days"}` : `${m.pills_remaining} ${language === "th" ? "เม็ด" : "tablets left"}`}</b></div>)}</section>}
          {data.mood_points && <section className="card"><p className="eyebrow">{t("howBeen")}</p><h3>{t("recentMood")}</h3><MoodChart points={data.mood_points} language={language} /></section>}
          {data.flags && <section className="card"><p className="eyebrow">{t("familyCheckin")}</p><h3>{t("thingsKnow")}</h3>{data.flags.length ? data.flags.map((flag, i) => <div className={`alert-row ${flag.severity}`} key={`${flag.kind}-${i}`}><span>!</span><div><strong>{signalText(flag.reason)}</strong><small>{flag.created_at.slice(0,10)}</small></div></div>) : <p className="muted">{t("noFlagsShared")}</p>}</section>}
          {data.digest && <section className="card"><p className="eyebrow">{t("weeklyNote")}</p><h3>{t("weeklyDigest")}</h3><p className="muted">{language === "th" ? "ตัวอย่างสรุปรายสัปดาห์จากบทสนทนาล่าสุด" : data.digest.message}</p><span className="soft-tag">{t("previewOnly")}</span></section>}
        </div>}
      </section>
      <aside id="sharing" className="consent-side card"><p className="eyebrow">{t("elderChoice")}</p><h2>{t("familySharing")}</h2><p className="muted">{t("sharingIntro")}</p>
        <label className="select-label">{t("siblingPreview")}<select value={contactId} onChange={(e) => { setContactId(e.target.value); setChoices(null); void load(e.target.value); }}>
          {contacts.map((c) => <option key={c.id} value={c.id}>{localizeContactName(c.id,c.name,language)} · {relationLabel(c.relation)}</option>)}
        </select></label>
        <div className="consent-list">{fields.map((item) => <label className="consent-choice" key={item.key}><input type="checkbox" disabled={!permissions || (item.key !== "dashboard_access" && !permissions.dashboard_access)} checked={Boolean(permissions?.[item.key])} onChange={(e) => setChoices((p) => p ? { ...p, [item.key]: e.target.checked } : p)} /><span><strong>{t(item.label)}</strong><small>{t(item.help)}</small></span></label>)}</div>
        <button className="solid full-width" disabled={!selected || !permissions} onClick={saveConsent}>{t("saveSharing")}</button>
        <p className="tiny muted">{t("accessEnforced")}</p>
      </aside>
    </main>
  </div>;
}
