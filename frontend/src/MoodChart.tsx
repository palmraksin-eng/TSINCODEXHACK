import type { Language } from "./i18n";

type Point = { ts: string; concern_score: number | null; status: string };

export function MoodChart({ points, language = "th" }: { points: Point[]; language?: Language }) {
  const ordered = [...points].sort((a, b) => a.ts.localeCompare(b.ts));
  const values = ordered.filter((p) => p.concern_score !== null);
  if (values.length < 2) return <p className="muted">{language === "th" ? `กำลังรวบรวมข้อมูลพื้นฐาน (${values.length}/3)` : `Building baseline (${values.length}/3)`}</p>;
  const scores = values.map((p) => p.concern_score as number);
  const low = Math.min(-1, ...scores);
  const high = Math.max(1, ...scores);
  const sorted = [...scores].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const moodColor = (point: Point) => {
    const concern = point.concern_score ?? 0;
    if (point.status === "alert" || concern > 0.65) return "#bd3f38";
    if (point.status === "watch" || concern > 0.25) return "#d59336";
    return "#bfe768";
  };
  const x = (i: number) => 20 + i * (260 / Math.max(values.length - 1, 1));
  const y = (value: number) => 90 - ((value - low) / (high - low)) * 68;
  const bandTop = y(median + 0.35);
  const bandBottom = y(median - 0.35);
  const path = values.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.concern_score as number)}`).join(" ");
  return <div className="chart-wrap">
    <svg viewBox="0 0 300 112" role="img" aria-label={language === "th" ? "แนวโน้มอารมณ์ วิเคราะห์โดย AI อาจมีข้อผิดพลาด" : "AI analyzed mood trend; it may be inaccurate or make mistakes"}>
      <rect x="16" y={bandTop} width="268" height={Math.max(8, bandBottom - bandTop)} rx="8" fill="#20342b" />
      <line x1="16" y1="52" x2="284" y2="52" stroke="#b9d6ca" strokeDasharray="4 4" />
      <path d={path} fill="none" stroke="#84948b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {values.map((p, i) => <circle key={p.ts} cx={x(i)} cy={y(p.concern_score as number)} r="4.5"
        fill={moodColor(p)}><title>{p.ts.slice(0, 10)} · concern {Math.round((p.concern_score ?? 0) * 100)}%</title></circle>)}
      <text x="18" y="107">{values[0].ts.slice(5)}</text>
      <text x="248" y="107">{values[values.length - 1].ts.slice(5)}</text>
    </svg>
    <div className="mood-legend" aria-label="Mood trend legend">
      <span><i className="mood-key mood-positive"/>{language === "th" ? "อารมณ์สดใสขึ้น" : "More happy"}</span>
      <span><i className="mood-key mood-usual"/>{language === "th" ? "ใกล้เคียงปกติ" : "Around usual"}</span>
      <span><i className="mood-key mood-concern"/>{language === "th" ? "อารมณ์ไม่สดใส" : "Less happy"}</span>
    </div>
    <p className="chart-caption">{language === "th" ? "แนวโน้มอารมณ์ถูกวิเคราะห์จาก AI อาจจะมีข้อผิดพลาด · เป็นเพียงแนวโน้ม ไม่ใช่การวินิจฉัย" : "AI analyzed mood trend; it may be inaccurate or make mistakes. This is not a diagnosis."}</p>
  </div>;
}
