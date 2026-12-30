import { useState } from "react";
import { saveZones } from "../program/api";
import { T, Choices, ErrorNote, Header, hero, input, quiet, display } from "../program/ui";

const EMPTY = { low: "", high: "" };
const MAX = 7;

// Zones are typed in, never estimated from age.
export default function HrZones({ user, settings, onCancel, onDone }) {
  const saved = settings.hr_zones || [];
  const [zones, setZones] = useState(() => (saved.length ? saved.map((z) => ({ low: String(z.low), high: String(z.high) })) : Array(5).fill(EMPTY)));
  const [easy, setEasy] = useState(settings.easy_zone || 2);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (i, k, v) => { setError(null); setZones((z) => z.map((x, j) => (j === i ? { ...x, [k]: v.replace(/\D/g, "") } : x))); };

  async function save() {
    // Blank rows at the end are simply not used.
    const last = zones.reduce((n, z, i) => (z.low || z.high ? i + 1 : n), 0);
    const list = zones.slice(0, last).map((z) => ({ low: Number(z.low), high: Number(z.high) }));
    for (let i = 0; i < list.length; i++) {
      const { low, high } = list[i];
      if (!(low >= 30 && high <= 250 && low > 0)) return setError(`Zone ${i + 1} needs a low and a high, between 30 and 250.`);
      if (low >= high) return setError(`Zone ${i + 1}: the low should be under the high.`);
      if (i && low < list[i - 1].high) return setError(`Zone ${i + 1} should start at or above the top of zone ${i}.`);
    }
    setSaving(true); setError(null);
    try { await saveZones(user.id, list, Math.min(easy, Math.max(1, list.length))); onDone(); } catch (e) { setError(e.message); setSaving(false); }
  }

  const num = (i, k, label) => <input aria-label={`Zone ${i + 1} ${label}`} value={zones[i][k]} onChange={(e) => set(i, k, e.target.value)} inputMode="numeric" maxLength={3} placeholder="–" style={{ ...input, height: 48, textAlign: "center", fontFamily: display, fontSize: 19, fontWeight: 600 }} />;
  return (
    <>
      <Header title="HEART RATE ZONES"><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "14px 16px 20px" }}>
        <div style={{ marginBottom: 14, fontSize: 14, lineHeight: 1.45, color: T.soft }}>Copy them from your watch or a lab test, in beats per minute. Leave any you don't use blank.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {zones.map((_, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "64px minmax(0, 1fr) 20px minmax(0, 1fr)", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Zone {i + 1}</span>
              {num(i, "low", "low")}<span style={{ textAlign: "center", fontSize: 14, color: T.soft }}>to</span>{num(i, "high", "high")}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <button disabled={zones.length >= MAX} onClick={() => setZones((z) => [...z, EMPTY])} style={{ ...quiet, padding: 0, opacity: zones.length >= MAX ? 0.4 : 1 }}>+ Add zone</button>
          <button disabled={zones.length <= 1} onClick={() => { setZones((z) => z.slice(0, -1)); setEasy((e) => Math.min(e, zones.length - 1)); }} style={{ ...quiet, padding: 0, opacity: zones.length <= 1 ? 0.4 : 1 }}>Remove last</button>
        </div>
        <div style={{ margin: "14px 0 6px", fontSize: 14, color: T.label }}>Easy runs should stay at or under</div>
        <Choices label="Highest easy zone" options={zones.map((_, i) => ({ key: i + 1, label: `Z${i + 1}` }))} value={easy} onChange={setEasy} />
      </div>
      <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
        <ErrorNote>{error}</ErrorNote>
        <button onClick={save} disabled={saving} style={{ ...hero, opacity: saving ? 0.5 : 1 }}>{saving ? "Saving…" : "Save zones"}</button>
      </div>
    </>
  );
}
