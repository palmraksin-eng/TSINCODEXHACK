type Point = { ts: string; concern_score: number | null; status: string };

export function MoodChart({ points }: { points: Point[] }) {
  const ordered = [...points].sort((a, b) => a.ts.localeCompare(b.ts));
  const values = ordered.filter((p) => p.concern_score !== null);
  if (values.length < 2) return <p className="muted">Building baseline ({values.length}/3)</p>;
  const scores = values.map((p) => p.concern_score as number);
  const low = Math.min(-1, ...scores);
  const high = Math.max(1, ...scores);
  const sorted = [...scores].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const x = (i: number) => 20 + i * (260 / Math.max(values.length - 1, 1));
  const y = (value: number) => 90 - ((value - low) / (high - low)) * 68;
  const bandTop = y(median + 0.35);
  const bandBottom = y(median - 0.35);
  const path = values.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.concern_score as number)}`).join(" ");
  return <div className="chart-wrap">
    <svg viewBox="0 0 300 112" role="img" aria-label="Mood trend, not a diagnosis">
      <rect x="16" y={bandTop} width="268" height={Math.max(8, bandBottom - bandTop)} rx="8" fill="#20342b" />
      <line x1="16" y1="52" x2="284" y2="52" stroke="#b9d6ca" strokeDasharray="4 4" />
      <path d={path} fill="none" stroke="#1d7764" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {values.map((p, i) => <circle key={p.ts} cx={x(i)} cy={y(p.concern_score as number)} r="4.5"
        fill={p.status === "alert" ? "#bd3f38" : p.status === "watch" ? "#d59336" : "#1d7764"} />)}
      <text x="18" y="107">{values[0].ts.slice(5)}</text>
      <text x="248" y="107">{values[values.length - 1].ts.slice(5)}</text>
    </svg>
    <p className="chart-caption">Trend, not diagnosis · compared with this person's usual calls</p>
  </div>;
}
