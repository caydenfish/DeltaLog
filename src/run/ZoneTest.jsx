import { useState } from "react";
import { saveZones } from "../program/api";
import { raceEstimate, zonesFromTest } from "../program/writePlan";
import { ZONE_SCIENCE } from "../program/sources";
import Science from "../program/Science";
import { KeypadForm, NumField } from "./Keypad";
import { useBackLayer } from "../lib/backNav";
import { T, ErrorNote, Header, hero, quiet, display, section } from "../program/ui";

const FEEL = ["Very easy", "Easy. You can talk in full sentences", "Steady. You can talk, but don't want to", "Threshold. A few words at a time", "Hard. Too hard to talk"];
const clock = (sec) => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : `${m} min`; };
const big = { height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 };

// Heart rate zones from a 30-minute run test. Shows the new zones next to
// the old ones; nothing changes until they're saved.
export default function ZoneTest({ user, settings, onCancel, onDone }) {
  const [hr, setHr] = useState("");
  const [mi, setMi] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  useBackLayer(1, onCancel, 40);
  const good = Number(hr) >= 100 && Number(hr) <= 215;
  const zones = good ? zonesFromTest(Number(hr)) : null;
  const old = settings.hr_zones?.length === 5 ? settings.hr_zones : null;
  const miles = Number(mi) > 1 && Number(mi) < 8 ? Number(mi) : null;
  const range = (z, i) => (i === 0 ? `under ${z.high + 1}` : i === 4 ? `over ${z.low - 1}` : `${z.low} to ${z.high}`);

  async function save() {
    if (!good) return setError("Enter your average heart rate from the last 20 minutes, between 100 and 215.");
    if (mi && !miles) return setError("Check the distance. It's how far you got in 30 minutes.");
    setSaving(true); setError(null);
    try { await saveZones(user.id, zones, 2, { hr: Number(hr), miles }); onDone(); } catch (e) { setError(e.message); setSaving(false); }
  }

  return (
    <>
      <Header title="ZONE TEST"><button onClick={onCancel} style={quiet}>Back</button></Header>
      <KeypadForm
        onChange={() => setError(null)}
        style={{ padding: "14px 16px 20px", display: "flex", flexDirection: "column", gap: 18 }}
        footer={(
          <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
            <ErrorNote>{error}</ErrorNote>
            <button onClick={save} disabled={saving} style={{ ...hero, opacity: saving || !good ? 0.5 : 1 }}>{saving ? "Saving…" : "Use these zones"}</button>
          </div>
        )}
      >
        <ol style={{ margin: 0, paddingLeft: 20, fontSize: 14.5, lineHeight: 1.5, color: T.label }}>
          <li>Run easy for 10 to 15 minutes.</li>
          <li>Run 30 minutes alone, as hard as you can hold evenly. A track or flat road is best.</li>
          <li>Press lap 10 minutes in, so your watch averages the last 20.</li>
        </ol>
        <div style={{ fontSize: 13, lineHeight: 1.45, color: T.soft }}>Go in rested, two days clear of legs. A chest strap reads better than a wrist. Skip it if you're sick or hurt, and ask your doctor first if you have a heart condition or are new to hard exercise.</div>
        <div style={{ display: "flex", gap: 12 }}>
          <div><Label>Avg bpm, last 20 min</Label><NumField label="Average heart rate, last 20 minutes" value={hr} onChange={setHr} max={3} auto style={{ ...big, width: 130 }} /></div>
          <div><Label>Miles in the 30 min</Label><NumField label="Miles in 30 minutes" value={mi} onChange={setMi} decimals max={4} style={{ ...big, width: 130 }} /></div>
        </div>
        {zones && (
          <section aria-label="New zones">
            <h2 style={{ ...section, marginBottom: 4 }}>Your new zones</h2>
            {zones.map((z, i) => (
              <div key={i} style={{ minHeight: 46, display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", alignItems: "center", gap: 10, borderBottom: `1px solid ${T.surface2}`, fontSize: 14.5 }}>
                <span>Zone {i + 1}<span style={{ display: "block", fontSize: 12.5, color: T.soft }}>{FEEL[i]}</span></span>
                <span style={{ textAlign: "right", whiteSpace: "nowrap", fontWeight: 600 }}>{range(z, i)}{old && <span style={{ display: "block", fontSize: 12.5, fontWeight: 400, color: T.soft }}>was {range(old[i], i)}</span>}</span>
              </div>
            ))}
            <div style={{ marginTop: 8, fontSize: 13, lineHeight: 1.45, color: T.soft }}>Easy runs stay under {zones[1].high + 1}. Runs you've already logged keep the zones they had.</div>
            {miles && <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.45, color: T.soft }}>That pace points to about {clock(raceEstimate(miles, 6.2))} for a 10K and {clock(raceEstimate(miles, 13.1))} for a half, if you train for them.</div>}
          </section>
        )}
        <Science title="Where this comes from" items={ZONE_SCIENCE} />
      </KeypadForm>
    </>
  );
}
const Label = ({ children }) => <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{children}</div>;
