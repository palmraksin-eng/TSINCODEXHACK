import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { CareDashboard } from "./CareDashboard";
import { FamilyDashboard } from "./FamilyDashboard";
import "./styles.css";

function Landing() {
  return <main className="landing">
    <div className="landing-brand">DOO <span>ดูแล</span></div>
    <p className="eyebrow">A LITTLE CARE, SHARED</p>
    <h1>One family.<br/><em>One less person carrying it all.</em></h1>
    <p className="landing-copy">Doo helps siblings share the small daily work of caring for a parent who lives alone: check-ins, clear updates, and a local care team when someone needs help.</p>
    <div className="landing-actions"><a className="solid large-button" href="/family/somsri">I’m family <span>→</span><small>See Mum’s shared updates</small></a><a className="outline large-button" href="/care">I’m on the care team <span>→</span><small>Open today’s check-in queue</small></a></div>
    <a className="phone-demo" href="/phone/somsri">Open Mum’s phone (demo) ↗</a>
    <p className="landing-footnote">Demo only · Seeded synthetic family · No real calls are placed</p>
  </main>;
}

function App() {
  const path = window.location.pathname.split("/").filter(Boolean);
  if (path[0] === "care") return <CareDashboard/>;
  if (path[0] === "family") return <FamilyDashboard elderId={path[1] || "somsri"}/>;
  if (path[0] === "phone") return <main className="landing"><div className="landing-brand">DOO <span>ดูแล</span></div><h1>Demo phone page</h1><p>This screen belongs to Palm’s call-agent component. The dashboard and seed data are ready for it.</p><a className="outline large-button" href="/care">Back to care dashboard</a></main>;
  return <Landing/>;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App/></StrictMode>);
