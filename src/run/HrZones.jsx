import { useState } from "react";
import { dayLabel } from "../program/plan";
import ZoneTest from "./ZoneTest";
import { saveZones } from "../program/api";
import { KeypadForm, NumField } from "./Keypad";
import { T, Choices, ErrorNote, Header, hero, outline, quiet, display } from "../program/ui";

const EMPTY = { low: "", high: "" };
const MAX = 7;
const TOP = 250; // stored top of the last zone, which has no upper limit

// Zones come from a 30-minute test or are typed in, never from age. The first zone is "under"
// a number and the last is "over" one, so only the middle ones need both.
// Stored in whole beats: under 136 is up to 135, over 165 is from 166.
export default function HrZones({ user, settings, onCancel, onDone }) {
  const saved = settings.hr_zones || [];
  const [zones, setZones] = useState(() => (saved.length > 1
    ? saved.map((z, i) => ({ low: String(i === saved.length - 1 ? z.low - 1 : z.low), high: String(i === 0 ? z.high + 1 : z.high) }))
    : Array(5).fill(EMPTY)));
  const [easy, setEasy] = useState(settings.easy_zone || 2);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [testing, setTesting] = useState(false);
  const last = zones.length - 1;
  const set = (i, k, v) => { setError(null); setZones((z) => z.map((x, j) => (j === i ? { ...x, [k]: v } : x))); };

  async function save() {
    const blank = zones.every((z, i) => (i === 0 || !z.low) && (i === last || !z.high));
    const list = blank ? [] : zones.map((z, i) => ({ low: i === 0 ? 0 : Number(z.low) + (i === last ? 1 : 0), high: i === last ? TOP : Number(z.high) - (i === 0 ? 1 : 0) }));
    for (let i = 0; i < list.length; i++) {
      const z = zones[i];
      if ((i > 0 && !z.low) || (i < last && !z.high)) return setError(`Fill in zone ${i + 1}, or remove it.`);
      if (Number(z.low) > TOP || Number(z.high) > TOP || list[i].low >= list[i].high) return setError(`Check zone ${i + 1}: the numbers should go up and stay under ${TOP}.`);
      if (i && list[i].low <= list[i - 1].high) {
        // "Zone 2 to 148, zone 3 from 148" is how most watches show it.
        if (list[i].low === list[i - 1].high && list[i - 1].high > list[i - 1].low + 1) list[i - 1].high -= 1;
        else return setError(`Zone ${i + 1} should start above zone ${i}.`);
      }
    }
    setSaving(true); setError(null);
    try { await saveZones(user.id, list, Math.min(easy, Math.max(1, list.length - 1))); onDone(); } catch (e) { setError(e.message); setSaving(false); }
  }

  if (testing) return <ZoneTest user={user} settings={settings} onCancel={() => setTesting(false)} onDone={onDone} />;

  const num = (i, k, label) => <NumField label={`Zone ${i + 1} ${label}`} value={zones[i][k]} onChange={(v) => set(i, k, v)} max={3} auto style={{ height: 48, textAlign: "center", fontFamily: display, fontSize: 19, fontWeight: 600 }} />;
  const sign = (t) => <span style={{ textAlign: "right", paddingRight: 6, fontFamily: display, fontSize: 22, color: T.soft }}>{t}</span>;
  return (
    <>
      <Header title="HEART RATE ZONES"><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <KeypadForm
        style={{ padding: "14px 16px 20px" }}
        footer={(
          <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
            <ErrorNote>{error}</ErrorNote>
            <button onClick={save} disabled={saving} style={{ ...hero, opacity: saving ? 0.5 : 1 }}>{saving ? "Saving…" : "Save zones"}</button>
          </div>
        )}
      >
        <button onClick={() => setTesting(true)} style={{ ...outline, width: "100%" }}>{settings.threshold_hr ? "Test again" : "Set them with a 30-minute test"}</button>
        <div style={{ margin: "8px 0 14px", fontSize: 13.5, lineHeight: 1.45, color: T.soft }}>{saved.length > 1 && settings.zones_set_on ? `Set ${dayLabel(settings.zones_set_on)}${settings.threshold_hr ? ` from a test, threshold ${settings.threshold_hr} bpm` : ""}. ` : ""}Or type them from your watch or a lab test. Plans follow your newest zones, and past runs keep the ones they had.</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {zones.map((_, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "64px minmax(0, 1fr) 20px minmax(0, 1fr)", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 15, fontWeight: 600 }}>Zone {i + 1}</span>
              {i === 0 ? sign("<") : i === last ? sign(">") : num(i, "low", "low")}
              {i === 0 || i === last ? <span /> : <span style={{ textAlign: "center", fontSize: 14, color: T.soft }}>to</span>}
              {i === last ? num(i, "low", "over") : num(i, "high", i === 0 ? "under" : "high")}
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <button disabled={zones.length >= MAX} onClick={() => setZones((z) => [...z.slice(0, -1), { low: "", high: "" }, z[z.length - 1]])} style={{ ...quiet, padding: 0, opacity: zones.length >= MAX ? 0.4 : 1 }}>+ Add zone</button>
          <button disabled={zones.length <= 2} onClick={() => { setZones((z) => [...z.slice(0, -2), z[z.length - 1]]); setEasy((e) => Math.min(e, zones.length - 2)); }} style={{ ...quiet, padding: 0, opacity: zones.length <= 2 ? 0.4 : 1 }}>Remove zone</button>
        </div>
        <div style={{ margin: "14px 0 6px", fontSize: 14, color: T.label }}>Easy runs should stay at or under</div>
        <Choices label="Highest easy zone" options={zones.slice(0, -1).map((_, i) => ({ key: i + 1, label: `Z${i + 1}` }))} value={easy} onChange={setEasy} />
      </KeypadForm>
    </>
  );
}
