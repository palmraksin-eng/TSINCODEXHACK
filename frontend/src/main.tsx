import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

function App() {
  return (
    <main className="min-h-screen bg-stone-50 p-8 text-slate-900">
      <section className="mx-auto max-w-3xl rounded-3xl bg-white p-10 shadow-sm ring-1 ring-slate-200">
        <p className="text-sm font-semibold tracking-wide text-teal-700">DOO · ดูแล</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">Caregiver copilot</h1>
        <p className="mt-4 max-w-xl text-lg leading-8 text-slate-600">
          A calm place to see who needs a human check-in first.
        </p>
        <div className="mt-8 rounded-2xl bg-teal-50 p-5 text-teal-950">
          Triage, call history, and referrals will appear here in Phase 2.
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
