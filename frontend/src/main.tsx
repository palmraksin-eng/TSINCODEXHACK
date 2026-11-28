import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CareDashboard } from "./CareDashboard";
import { FamilyDashboard } from "./FamilyDashboard";
import { LanguageProvider, useLanguage } from "./i18n";
import "./styles.css";

function Landing() {
  const { language, toggle } = useLanguage();
  const th = language === "th";
  return <main className="landing">
    <div className="landing-brand">DOO <span>{th ? "ดูแล" : "Care"}</span></div>
    <button className="outline language-switch" onClick={toggle}>{th ? "English" : "ภาษาไทย"}</button>
    <p className="eyebrow">{th ? "ดูแลร่วมกัน อุ่นใจทุกวัน" : "A LITTLE CARE, SHARED"}</p>
    <h1>{th ? <>ครอบครัวเดียวกัน<br/><em>ช่วยกันดูแล ไม่ให้ใครแบกภาระคนเดียว</em></> : <>One family.<br/><em>One less person carrying it all.</em></>}</h1>
    <p className="landing-copy">{th ? "Doo ช่วยให้พี่น้องแบ่งปันการดูแลในแต่ละวัน ทั้งการโทรถามไถ่ ข้อมูลที่เข้าใจง่าย และผู้ดูแลในพื้นที่เมื่อมีเรื่องที่ต้องช่วยกัน" : "Doo helps siblings share the small daily work of caring for a parent who lives alone: check-ins, clear updates, and a local caregiver when someone needs help."}</p>
    <div className="landing-actions"><a className="solid large-button" href="/family/somsri">{th ? "ฉันเป็นสมาชิกครอบครัว" : "I’m family"} <span>→</span><small>{th ? "ดูข้อมูลที่แชร์ให้ครอบครัว" : "See Mum’s shared updates"}</small></a><a className="outline large-button" href="/care">{th ? "ฉันเป็นผู้ดูแล" : "I’m a caregiver"} <span>→</span><small>{th ? "เปิดคิวติดตามวันนี้" : "Open today’s check-in queue"}</small></a></div>
    <a className="phone-demo" href="/phone/somsri">{th ? "เปิดหน้าจอโทรตัวอย่าง ↗" : "Open Mum’s phone (demo) ↗"}</a>
    <p className="landing-footnote">{th ? "ข้อมูลตัวอย่าง · ครอบครัวจำลอง · ไม่มีการโทรจริง" : "Demo only · Seeded synthetic family · No real calls are placed"}</p>
  </main>;
}

function PhoneDemo() {
  const { language, toggle, t } = useLanguage();
  return <main className="landing"><div className="landing-brand">DOO <span>{language === "th" ? "ดูแล" : "Care"}</span></div><button className="outline language-switch" onClick={toggle}>{t("language")}</button><h1>{t("phoneTitle")}</h1><p>{t("phoneDescription")}</p><a className="outline large-button" href="/care">{t("phoneBack")}</a></main>;
}

function App() {
  const path = window.location.pathname.split("/").filter(Boolean);
  if (path[0] === "care") return <CareDashboard/>;
  if (path[0] === "family") return <FamilyDashboard elderId={path[1] || "somsri"}/>;
  if (path[0] === "phone") return <PhoneDemo/>;
  return <Landing/>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><LanguageProvider><App/></LanguageProvider></StrictMode>);
