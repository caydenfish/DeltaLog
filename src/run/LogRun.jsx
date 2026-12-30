import { useState } from "react";
import { deleteRun, saveRun } from "../program/api";
import { RUN_TYPES, SURFACES, dayLabel, formatPace, runVsLift, sessionLabel, zoneOf } from "../program/plan";
import { T, Header, Field, Choices, ErrorNote, input, hero, outline, quiet, display } from "../program/ui";

const LAST_SHOE = "dl_last_shoe";
const lastShoe = () => { try { return localStorage.getItem(LAST_SHOE); } catch { return null; } };
const rememberShoe = (id) => { try { localStorage.setItem(LAST_SHOE, id); } catch { /* private mode */ } };
const pad = (n) => String(n).padStart(2, "0");
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const digits = (v) => v.replace(/\D/g, "");
const big = { ...input, height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 };

// One run, planned or not. Which side of a lift it fell on is worked out
// from the times, never asked.
export default function LogRun({ user, draft, data, onCancel, onDone }) {
  const { session, run } = draft;
  const shoes = data.shoes.filter((s) => !s.retired_at || s.id === run?.shoe_id);
  const [date, setDate] = useState(run?.date || draft.date);
  const [type, setType] = useState(run?.run_type || session?.run_type || "easy");
  const [distance, setDistance] = useState(String(run?.distance_mi ?? session?.distance_mi ?? ""));
  const [min, setMin] = useState(run ? String(Math.floor(run.duration_sec / 60)) : "");
  const [sec, setSec] = useState(run ? String(run.duration_sec % 60).padStart(2, "0") : "");
  const [hr, setHr] = useState(run?.avg_hr ? String(run.avg_hr) : "");
  const [climb, setClimb] = useState(run?.elevation_ft != null ? String(run.elevation_ft) : "");
  const [effort, setEffort] = useState(run?.relative_effort != null ? String(run.relative_effort) : "");
  const [surface, setSurface] = useState(run?.surface || "pavement");
  const [shoe, setShoe] = useState(run ? run.shoe_id || "" : shoes.some((s) => s.id === lastShoe()) ? lastShoe() : "");
  const [notes, setNotes] = useState(run?.notes || "");
  // Start time: null means "work it out". A run logged today is assumed to
  // have just finished; for an earlier day it stays blank until typed.
  const [openedAt] = useState(() => new Date());
  const [start, setStart] = useState(run ? (run.started_at ? clock(new Date(run.started_at)) : "") : null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);

  const mi = Number(distance);
  const total = Number(min || 0) * 60 + Number(sec || 0);
  const pace = mi > 0 && total > 0 ? total / mi : 0;

  const guess = new Date(openedAt.getTime() - total * 1000);
  const startValue = start ?? (date === data.today && total > 0 && guess.toDateString() === openedAt.toDateString() ? clock(guess) : "");
  const startedAt = startValue && date ? new Date(`${date}T${startValue}:00`).toISOString() : null;
  const vsLift = runVsLift({ date, started_at: startedAt, duration_sec: total }, data.me.lifts);
  const zone = zoneOf(Number(hr), data.me.settings.hr_zones);

  async function save() {
    if (!date || date > data.today) return setError("Pick today or an earlier day.");
    if (!(mi > 0 && mi < 200)) return setError("Add the distance in miles.");
    if (!(total > 0) || Number(sec || 0) > 59) return setError("Add your time in minutes and seconds.");
    if (hr && (hr < 40 || hr > 240)) return setError("Average heart rate should be between 40 and 240.");
    setSaving(true); setError(null);
    const num = (v) => (v === "" ? null : Number(v));
    try {
      await saveRun(user.id, {
        ...(run ? { id: run.id } : {}), date, run_type: type, surface, distance_mi: Math.round(mi * 100) / 100, duration_sec: total,
        avg_hr: num(hr), elevation_ft: num(climb), relative_effort: num(effort), shoe_id: shoe || null, started_at: startedAt, notes: notes.trim(),
      });
      if (shoe) rememberShoe(shoe);
      onDone();
    } catch (e) { setError(e.message); setSaving(false); }
  }
  async function remove() {
    setSaving(true);
    try { await deleteRun(run.id); onDone(); } catch (e) { setError(e.message); setSaving(false); }
  }

  const small = (label, value, set) => <Field label={label}><input value={value} onChange={(e) => set(digits(e.target.value))} inputMode="numeric" maxLength={5} placeholder="–" style={input} /></Field>;
  return (
    <>
      <Header title={run ? "EDIT RUN" : "LOG RUN"}><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <div onChange={() => setError(null)} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 14, color: T.label }}>
          <span>{session ? <>Planned: <b style={{ color: T.text }}>{sessionLabel({ ...session, run: null })}</b></> : dayLabel(date, { weekday: "long", month: "short", day: "numeric" })}</span>
          <input type="date" aria-label="Date" value={date} max={data.today} onChange={(e) => setDate(e.target.value)} style={{ ...input, width: 148, flexShrink: 0, padding: "0 8px" }} />
        </div>
        <Choices label="Run type" options={RUN_TYPES} value={type} onChange={setType} />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <Field label="Distance (mi)"><input value={distance} onChange={(e) => setDistance(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} inputMode="decimal" placeholder="0" style={big} /></Field>
          <div>
            <div style={{ marginBottom: 4, fontSize: 12.5, color: T.soft }}>Time (min : sec)</div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <input aria-label="Minutes" value={min} onChange={(e) => setMin(digits(e.target.value))} inputMode="numeric" maxLength={3} placeholder="0" style={{ ...big, padding: 0, textAlign: "center" }} />
              <span style={{ fontFamily: display, fontSize: 24, fontWeight: 700 }}>:</span>
              <input aria-label="Seconds" value={sec} onChange={(e) => setSec(digits(e.target.value))} inputMode="numeric" maxLength={2} placeholder="00" style={{ ...big, padding: 0, textAlign: "center" }} />
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "10px 12px", borderRadius: 4, background: T.surface2 }}>
          <span style={{ fontSize: 14, color: T.label }}>Pace</span>
          <span aria-live="polite" style={{ fontFamily: display, fontSize: 20, fontWeight: 700, color: T.accent }}>{formatPace(pace)}{pace > 0 && " /mi"}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
          {small(zone ? `Avg HR (zone ${zone})` : "Avg HR", hr, setHr)}{small("Climb (ft)", climb, setClimb)}{small("Strava effort", effort, setEffort)}
        </div>
        <Labeled text="Surface"><Choices label="Surface" options={SURFACES} value={surface} onChange={setSurface} /></Labeled>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, alignItems: "end" }}>
          <Field label="Started at (optional)"><input type="time" value={startValue} onChange={(e) => setStart(e.target.value)} style={{ ...input, minWidth: 0, WebkitAppearance: "none", appearance: "none" }} /></Field>
          {vsLift && <div style={{ minHeight: 44, display: "flex", alignItems: "center", fontSize: 13.5, lineHeight: 1.35, color: T.label }}>{vsLift.text}</div>}
        </div>
        <Field label={shoes.length ? "Shoes" : "Shoes (add a pair on the Run screen)"}>
          <select value={shoe} onChange={(e) => setShoe(e.target.value)} disabled={!shoes.length} style={input}>
            <option value="">None</option>
            {shoes.map((s) => <option key={s.id} value={s.id}>{s.name}{s.color ? ` (${s.color})` : ""}, {Math.round(s.total_mi)} mi</option>)}
          </select>
        </Field>
        <Field label="Notes"><input value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} placeholder="How did it feel?" style={input} /></Field>
        {run && (confirming
          ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirming(false)} style={{ ...outline, flex: 1 }}>Keep it</button><button onClick={remove} disabled={saving} style={{ ...outline, flex: 1, color: T.danger }}>Delete run</button></div>
          : <button onClick={() => setConfirming(true)} style={{ ...quiet, alignSelf: "flex-start", padding: 0, fontSize: 14 }}>Delete run</button>)}
      </div>
      <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
        <ErrorNote>{error}</ErrorNote>
        <button onClick={save} disabled={saving} style={{ ...hero, opacity: saving ? 0.5 : 1 }}>{saving ? "Saving…" : "Save run"}</button>
      </div>
    </>
  );
}

const Labeled = ({ text, children }) => <div><div style={{ marginBottom: 4, fontSize: 12.5, color: T.soft }}>{text}</div>{children}</div>;
