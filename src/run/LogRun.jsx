import { useEffect, useState } from "react";
import { IconShare } from "../Icons";
import { deleteRun, saveRun } from "../program/api";
import { SURFACES, dayLabel, defaultShoe, exactMiles, formatPace, heartTarget, isRace, isRaceSession, runLabel, runVsLift, sessionDetail, sessionLabel, settingsOn, shoeFullName, suggestShoe, zoneOf } from "../program/plan";
import { KeypadForm, NumField } from "./Keypad";
import { DISTANCES, distanceOf } from "../program/raceReport";
import PhotoPick from "./PhotoPick";
import { deleteRunPhotos, loadRunPhoto, saveRunPhoto } from "./photo";
import { offeredRunTypes, typeCols } from "./runTypes";
import TimeFields, { toFields, toSeconds } from "./TimeFields";
import { T, Header, Field, Choices, ErrorNote, input, hero, outline, quiet, display } from "../program/ui";

const EFFORT = [{ key: "all_out", label: "All out" }, { key: "held_back", label: "Held back" }];
const COURSE = [{ key: "flat", label: "Flat" }, { key: "hilly", label: "Hilly" }, { key: "downhill", label: "Downhill" }];
const WEATHER = [{ key: "cool", label: "Cool" }, { key: "warm", label: "Warm" }, { key: "hot", label: "Hot" }];
const pad = (n) => String(n).padStart(2, "0");
const clock = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const big = { height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 };

// One run, planned or not. Which side of a lift it fell on is worked out
// from the times, never asked. onDone gets { id, race, share } once it's
// saved, or nothing when it was deleted.
export default function LogRun({ user, draft, data, onCancel, onDone }) {
  const { session, run } = draft;
  // Pairs in rotation, plus whatever a saved run was already logged with.
  const shoes = data.shoes.filter((s) => (!s.retired_at && s.in_rotation !== false) || s.id === run?.shoe_id);
  const [date, setDate] = useState(run?.date || draft.date);
  const [type, setType] = useState(() => ((run && isRace(run)) || (!run && session && isRaceSession(session)) ? "race" : null) || run?.run_type || session?.run_type || draft.type || offeredRunTypes()[0].key);
  const [distance, setDistance] = useState(String(run?.distance_mi ?? session?.distance_mi ?? ""));
  const [time, setTime] = useState(() => toFields(run?.duration_sec));
  const racing = type === "race";
  // A goal set for this day in a program goes along with the race.
  const goalFor = data.programs?.find((p) => p.goal_date === date);
  const [race, setRace] = useState(run?.race_name || (session && isRaceSession(session) && goalFor?.name) || "");
  const [info, setInfo] = useState(run?.race_info || {});
  const [halfway, setHalfway] = useState(() => toFields(run?.race_info?.half_sec));
  const tag = (k) => (v) => setInfo((x) => ({ ...x, [k]: x[k] === v ? undefined : v })); // tap again to clear
  const [hr, setHr] = useState(run?.avg_hr ? String(run.avg_hr) : "");
  const [surface, setSurface] = useState(run?.surface || "pavement");
  // Shoes follow the run type until a pair is picked by hand. A saved run
  // keeps what it was saved with.
  const [pickedShoe, setPickedShoe] = useState(run ? run.shoe_id || "" : null);
  const shoe = pickedShoe ?? (suggestShoe(data.shoes, data.me.runs, type)?.id || "");
  const isDefault = !!shoe && defaultShoe(data.shoes, type)?.id === shoe;
  const [notes, setNotes] = useState(run?.notes || "");
  // Start time: null means "work it out". A run logged today is assumed to
  // have just finished; for an earlier day it stays blank until typed.
  const [openedAt] = useState(() => new Date());
  const [start, setStart] = useState(run ? (run.started_at ? clock(new Date(run.started_at)) : "") : null);
  const [photo, setPhoto] = useState({ url: null, blob: null, had: false }); // `blob` is one not uploaded yet
  useEffect(() => {
    let left = false;
    if (run) loadRunPhoto(user.id, run.id).then((url) => { if (!left && url) setPhoto((x) => (x.blob ? { ...x, had: true } : { url, blob: null, had: true })); }).catch(() => {});
    return () => { left = true; };
  }, [run, user.id]);
  const [savedId, setSavedId] = useState(run?.id || null); // set once the run is in, even if its photo isn't
  const [saving, setSaving] = useState(null); // null | "save" | "share"
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);

  const types = offeredRunTypes([type, run?.run_type, session?.run_type]);
  const mi = Number(distance);
  const total = toSeconds(time);
  const pace = mi > 0 && total > 0 ? total / mi : 0;

  const guess = new Date(openedAt.getTime() - total * 1000);
  const startValue = start ?? (date === data.today && total > 0 && guess.toDateString() === openedAt.toDateString() ? clock(guess) : "");
  const startedAt = startValue && date ? new Date(`${date}T${startValue}:00`).toISOString() : null;
  const vsLift = runVsLift({ date, started_at: startedAt, duration_sec: total }, data.me.lifts);
  const zones = settingsOn(data.me, date); // the zones you had that day
  const zone = zoneOf(Number(hr), zones.hr_zones);
  const aim = session && heartTarget(session, zones);

  async function save(then) {
    if (!date || date > data.today) return setError("Pick today or an earlier day.");
    if (!(mi > 0 && mi < 200)) return setError("Add the distance in miles.");
    if (!(total > 0) || Number(time.s || 0) > 59) return setError("Add your time. Seconds go up to 59.");
    if (hr && (hr < 40 || hr > 240)) return setError("Average heart rate should be between 40 and 240.");
    const half = toSeconds(halfway);
    if (racing && half && (half >= total || Number(halfway.s || 0) > 59)) return setError("The halfway time should be less than your finish.");
    const goal = info.goal_sec || goalFor?.people[0].goal?.goal_sec;
    const about = Object.fromEntries(Object.entries({ ...info, half_sec: half || undefined, goal_sec: goal || undefined }).filter(([, v]) => v));
    setSaving(then); setError(null);
    const num = (v) => (v === "" ? null : Number(v));
    try {
      const id = await saveRun(user.id, {
        ...(savedId ? { id: savedId } : {}), date, run_type: type, surface, distance_mi: Math.round(mi * 100) / 100, duration_sec: total,
        avg_hr: num(hr), shoe_id: shoe || null, started_at: startedAt, notes: notes.trim(), race_name: racing ? race.trim() || null : null,
        ...(racing || run?.race_info ? { race_info: racing && Object.keys(about).length ? about : null } : {}),
      });
      setSavedId(id);
      try {
        if (photo.blob) await saveRunPhoto(user.id, id, photo.blob);
        else if (photo.had && !photo.url) await deleteRunPhotos(user.id, [id]);
      } catch {
        setError(photo.blob ? "Your run is saved, but the photo didn't upload. Try again, or remove the photo." : "Your run is saved, but the photo couldn't be removed. Try again.");
        return setSaving(null);
      }
      onDone({ id, race: racing, share: then === "share" });
    } catch (e) { setError(e.message); setSaving(null); }
  }
  async function remove() {
    setSaving("save");
    try { await deleteRun(user.id, run.id); onDone(null); } catch (e) { setError(e.message); setSaving(null); }
  }

  return (
    <>
      <Header title={run ? "EDIT RUN" : "LOG RUN"}><button onClick={() => (savedId && !run ? onDone(null) : onCancel())} style={quiet}>Cancel</button></Header>
      <KeypadForm
        onChange={() => setError(null)}
        style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14 }}
        footer={(
          <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
            <ErrorNote>{error}</ErrorNote>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => save("share")} disabled={!!saving} style={{ ...outline, flexShrink: 0, height: 52, display: "flex", alignItems: "center", gap: 7, opacity: saving ? 0.5 : 1 }}><IconShare size={16} />{saving === "share" ? "Saving…" : "Save and share"}</button>
              <button onClick={() => save("save")} disabled={!!saving} style={{ ...hero, opacity: saving ? 0.5 : 1 }}>{saving === "save" ? "Saving…" : "Save run"}</button>
            </div>
          </div>
        )}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 14, color: T.label }}>
          <span>{session ? <>Planned: <b style={{ color: T.text }}>{sessionLabel({ ...session, run: null })}</b>{sessionDetail(session, zones) && <span style={{ display: "block", fontSize: 13, color: T.soft }}>{sessionDetail(session, zones)}</span>}</> : dayLabel(date, { weekday: "long", month: "short", day: "numeric" })}</span>
          <input type="date" aria-label="Date" value={date} max={data.today} onChange={(e) => setDate(e.target.value)} style={{ ...input, width: 148, flexShrink: 0, padding: "0 8px" }} />
        </div>
        <Choices label="Run type" options={types} cols={typeCols(types)} value={type} onChange={(t) => { setType(t); setError(null); }} />
        {racing && (
          <>
            <Field label="Race name"><input value={race} maxLength={60} onChange={(e) => { setRace(e.target.value); setError(null); }} placeholder="Colorado Half" style={input} /></Field>
            <Choices label="Race distance" options={DISTANCES} value={distanceOf(Number(distance))?.key} onChange={(v) => setDistance(String(v))} />
          </>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.7fr)", gap: 10 }}>
          <Labeled text="Distance (mi)"><NumField label="Distance in miles" value={distance} onChange={setDistance} decimals max={6} placeholder="0" style={big} /></Labeled>
          <Labeled text="Time (h : min : sec)">
            <TimeFields value={time} onChange={setTime} />
          </Labeled>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "10px 12px", borderRadius: 4, background: T.surface2 }}>
          <span style={{ fontSize: 14, color: T.label }}>Pace</span>
          <span aria-live="polite" style={{ fontFamily: display, fontSize: 20, fontWeight: 700, color: T.accent }}>{formatPace(pace)}{pace > 0 && " /mi"}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <Labeled text={zone ? `Avg heart rate (zone ${zone})` : "Avg heart rate"}><NumField label="Average heart rate" value={hr} onChange={setHr} max={3} auto />{aim?.limit && Number(hr) > aim.limit && <div style={{ marginTop: 4, fontSize: 12.5, color: T.amber }}>Over the {aim.limit} you planned</div>}</Labeled>
          <Field label="Started at (optional)"><input type="time" value={startValue} onChange={(e) => setStart(e.target.value)} style={{ ...input, minWidth: 0, WebkitAppearance: "none", appearance: "none" }} /></Field>
        </div>
        {vsLift && <div style={{ marginTop: -4, fontSize: 13.5, lineHeight: 1.35, color: T.label }}>{vsLift.text}</div>}
        <Labeled text="Surface"><Choices label="Surface" options={SURFACES} value={surface} onChange={setSurface} /></Labeled>
        <Field label={shoes.length ? "Shoes" : data.shoes.some((s) => !s.retired_at) ? "Shoes (none in rotation)" : "Shoes (add a pair on the Run screen)"}>
          <select value={shoe} onChange={(e) => setPickedShoe(e.target.value)} disabled={!shoes.length} style={input}>
            <option value="">None</option>
            {shoes.map((s) => <option key={s.id} value={s.id}>{shoeFullName(s)}, {exactMiles(s.total_mi)} mi</option>)}
          </select>
          {isDefault && <span style={{ display: "block", marginTop: 4 }}>Your default for {racing ? "races" : `${runLabel(type).toLowerCase()} runs`}</span>}
        </Field>
        {racing && (
          <>
            <Labeled text="Time at halfway (optional)"><div style={{ maxWidth: 230 }}><TimeFields name="Halfway" value={halfway} onChange={setHalfway} /></div></Labeled>
            <Labeled text="Effort"><Choices label="Effort" options={EFFORT} value={info.effort} onChange={tag("effort")} /></Labeled>
            <Labeled text="Course"><Choices label="Course" options={COURSE} value={info.course} onChange={tag("course")} /></Labeled>
            <Labeled text="Weather"><Choices label="Weather" options={WEATHER} value={info.weather} onChange={tag("weather")} /></Labeled>
          </>
        )}
        <Field label="Notes"><input value={notes} maxLength={500} onChange={(e) => { setNotes(e.target.value); setError(null); }} placeholder="How did it feel?" style={input} /></Field>
        <Labeled text="Photo (only you can see it)"><PhotoPick url={photo.url} busy={!!saving} onPick={(blob) => { setPhoto((x) => ({ ...x, url: URL.createObjectURL(blob), blob })); }} onRemove={() => { setPhoto((x) => ({ ...x, url: null, blob: null })); setError(null); }} onError={setError} /></Labeled>
        {run && (confirming
          ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirming(false)} style={{ ...outline, flex: 1 }}>Keep it</button><button onClick={remove} disabled={!!saving} style={{ ...outline, flex: 1, color: T.danger }}>Delete run</button></div>
          : <button onClick={() => setConfirming(true)} style={{ ...quiet, alignSelf: "flex-start", padding: 0, fontSize: 14 }}>Delete run</button>)}
      </KeypadForm>
    </>
  );
}

const Labeled = ({ text, children }) => <div style={{ minWidth: 0 }}><div style={{ marginBottom: 4, fontSize: 12.5, color: T.soft }}>{text}</div>{children}</div>;
