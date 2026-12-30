import { useRef, useState } from "react";
import { BTN_RADIUS, BTN_TEXT } from "../lib/buttons";
import { KeypadForm, NumField } from "../run/Keypad";
import { offeredRunTypes, typeCols } from "../run/runTypes";
import { templateMuscles } from "./api";
import { DAYS, RUN_TYPES, defaultShoe, focusOf, heartTarget, isRaceSession, shoeName } from "./plan";
import { T, TINT, Header, Choices, input, hero, outline, quiet, display } from "./ui";

const KINDS = [["lift", "Lift"], ["run", "Run"], ["other", "Other"]];
const PLAIN_LIFTS = ["Push", "Pull", "Legs", "Upper", "Lower", "Full body", "Core"];
const OTHERS = ["Yoga", "Mobility", "Core", "Walk"];
const DAY_CHOICES = DAYS.map((label, i) => ({ key: i + 1, label }));
const big = { height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 };
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// Adds one session to a day, or changes one: `session` is null when adding.
export default function SessionForm({ dow, session, tracks, templates, shoes, settings, onSave, onRemove, onCancel }) {
  const kinds = KINDS.filter(([k]) => tracks[k] !== false || session?.kind === k);
  const [kind, setKind] = useState(session?.kind || kinds[0][0]);
  const [day, setDay] = useState(dow);
  const [type, setType] = useState(() => (session?.kind === "run" && isRaceSession(session) ? "race" : session?.run_type) || offeredRunTypes()[0].key);
  const [distance, setDistance] = useState(session?.distance_mi ? String(session.distance_mi) : "");
  const [picked, setPicked] = useState(session && session.kind !== "run" ? { name: session.name, template_id: session.template_id, focus: session.focus } : null);
  const [byTime, setByTime] = useState(!!session?.minutes);
  const [minutes, setMinutes] = useState(session?.minutes ? String(session.minutes) : "");
  const [minutesMax, setMinutesMax] = useState(session?.minutes_max ? String(session.minutes_max) : "");
  // undefined: go by the run type. 0: any heart rate.
  const [picks, setPicks] = useState(session?.kind === "run" ? session.zone || 0 : undefined);
  const [oldLimit, setOldLimit] = useState(session?.zone ? null : session?.hr_max || null); // a fixed bpm from before zones
  const zoneCount = settings?.hr_zones?.length > 1 ? settings.hr_zones.length : 5;
  const zone = picks ?? Math.min(zoneCount, { easy: settings?.easy_zone || 2, recovery: settings?.easy_zone || 2, long: settings?.easy_zone || 2, tempo: 4, interval: 5 }[type] || 0);
  const aim = heartTarget({ zone, hr_max: oldLimit }, settings);
  const [optional, setOptional] = useState(!!session?.optional);
  const [note, setNote] = useState(session?.note || "");
  const [custom, setCustom] = useState("");
  const [error, setError] = useState(null);
  const types = offeredRunTypes([type, session?.run_type]);
  const shoe = defaultShoe(shoes, type);

  const muscles = useRef(null); // the picked template's muscles, while they load
  function pickTemplate(t) {
    muscles.current = templateMuscles(t.id).catch(() => []);
    setPicked({ name: t.name, template_id: t.id, focus: null }); setError(null);
  }
  const pickNamed = (name) => { setPicked({ name, focus: focusOf(name) }); setError(null); };
  async function save() {
    // Left out rather than null, so carrying a change to later weeks stays simple.
    const extras = { ...(optional ? { optional: true } : {}), ...(note.trim() ? { note: note.trim() } : {}), ...(session?.lead ? { lead: true } : {}) };
    const done = (fields) => onSave(JSON.parse(JSON.stringify({ id: session?.id || newId(), dow: day, kind, ...fields, ...extras })));
    if (kind !== "run") return picked ? done(picked.focus ? picked : { ...picked, focus: focusOf(picked.name, (await muscles.current) || []) }) : setError(custom.trim() ? "Tap Use to pick that name." : "Pick one first.");
    const run = { name: RUN_TYPES.find((t) => t.key === type).label, run_type: type };
    if (zone) run.zone = zone; else if (oldLimit) run.hr_max = oldLimit;
    if (type === "race") run.race = true;
    if (session?.test && type === "tempo") Object.assign(run, { test: true, name: session.name });
    if (byTime) {
      const lo = Number(minutes), hi = Number(minutesMax);
      if (!(lo > 0 && lo <= 600)) return setError("Add how many minutes.");
      if (hi && hi < lo) return setError("The second time should be the longer one.");
      return done({ ...run, minutes: lo, ...(hi > lo ? { minutes_max: hi } : {}) });
    }
    const mi = Math.round(Number(distance) * 100) / 100;
    if (!(mi > 0 && mi <= 200)) return setError("Add the distance in miles.");
    done({ ...run, distance_mi: mi });
  }

  const chip = (on) => ({ minHeight: 44, padding: "6px 14px", border: `1px solid ${on ? T.accent : T.control}`, borderRadius: BTN_RADIUS, background: on ? TINT : T.surface2, color: T.text, fontFamily: "inherit", fontSize: 14, maxWidth: "100%", overflowWrap: "anywhere" });
  const chips = (list, key, label, onPick, isOn) => <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{list.map((x) => <button key={key(x)} aria-pressed={isOn(x)} onClick={() => onPick(x)} style={chip(isOn(x))}>{label(x)}</button>)}</div>;
  const named = (list) => chips(list, (n) => n, (n) => n, pickNamed, (n) => picked?.name === n && !picked.template_id);

  return (
    <>
      <Header title={session ? "EDIT SESSION" : `ADD TO ${DAYS[dow - 1].toUpperCase()}`}><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <KeypadForm
        onChange={() => setError(null)}
        style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 16 }}
        footer={(
          <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
            {error && <div role="alert" style={{ fontSize: 13.5, color: T.danger }}>{error}</div>}
            <button onClick={save} style={hero}>{session ? "Save session" : "Add"}</button>
          </div>
        )}
      >
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${kinds.length}, 1fr)`, gap: 6 }}>
          {kinds.map(([k, label]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); if (k !== session?.kind) setPicked(null); setError(null); }} style={{ height: 44, border: `1px solid ${kind === k ? T.accent : T.control}`, background: kind === k ? TINT : T.surface2, color: T.text, fontSize: 16, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{label}</button>)}
        </div>
        {session && <Row label="Day"><Choices label="Day" options={DAY_CHOICES} value={day} onChange={setDay} /></Row>}
        {kind === "run" ? (
          <>
            <Row label="Type"><Choices label="Run type" options={types} cols={typeCols(types)} value={type} onChange={setType} /></Row>
            <Row label="Plan it by"><Choices label="Plan it by" options={[{ key: false, label: "Distance" }, { key: true, label: "Time" }]} value={byTime} onChange={(v) => { setByTime(v); setError(null); }} /></Row>
            <div style={{ display: "flex", gap: 12 }}>
              {byTime ? (
                <Row label="Minutes">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}><NumField label="Minutes planned" value={minutes} onChange={setMinutes} max={3} placeholder="0" style={{ ...big, width: 76 }} /><span style={{ fontSize: 14, color: T.soft }}>to</span><NumField label="Up to minutes" value={minutesMax} onChange={setMinutesMax} max={3} style={{ ...big, width: 76 }} /></div>
                </Row>
              ) : <Row label="Distance (mi)"><NumField label="Distance in miles" value={distance} onChange={setDistance} decimals max={6} placeholder="0" style={{ ...big, width: 130 }} /></Row>}
            </div>
            <Row label="Heart rate zone">
              <Choices label="Heart rate zone" options={[{ key: 0, label: "Any" }, ...Array.from({ length: zoneCount }, (_, i) => ({ key: i + 1, label: `Zone ${i + 1}` }))]} value={zone || (oldLimit ? null : 0)} onChange={(z) => { setPicks(z); setOldLimit(null); }} />
              {aim && <div style={{ marginTop: 6, fontSize: 13, lineHeight: 1.4, color: T.soft }}>{aim.text}{oldLimit && !zone ? ". Pick a zone and it keeps up when your zones change." : settings?.hr_zones?.length ? ", from your zones today" : ". Set your zones in Settings to see beats."}</div>}
            </Row>
            {shoe && <div style={{ fontSize: 13.5, color: T.soft }}>Suggests your {shoeName(shoe)}</div>}
          </>
        ) : kind === "lift" ? (
          <>
            {templates === null ? <Row label="Loading your templates…" /> : byGroup(templates).map(([label, list]) => <Row key={label} label={label}>{chips(list, (t) => t.id, (t) => t.name, pickTemplate, (t) => picked?.template_id === t.id)}</Row>)}
            <Row label={templates?.length ? "Or just a label" : "Pick a label. Save a template and you can start it from here."}>{named(PLAIN_LIFTS)}</Row>
          </>
        ) : (
          <>
            <Row label="Pick one">{named(OTHERS)}</Row>
          </>
        )}
        {kind !== "run" && (
          <>
            <Row label="Or name it yourself">
              <form onSubmit={(e) => { e.preventDefault(); if (custom.trim()) { pickNamed(custom.trim()); setCustom(""); } }} style={{ display: "flex", gap: 8 }}>
                <input aria-label="Something else" value={custom} maxLength={30} onChange={(e) => setCustom(e.target.value)} placeholder={kind === "lift" ? "Legs, smart volume" : "Yoga and light core"} style={input} /><button disabled={!custom.trim()} style={{ ...outline, opacity: custom.trim() ? 1 : 0.5 }}>Use</button>
              </form>
            </Row>
            {picked && <div aria-live="polite" style={{ fontSize: 14, color: T.soft }}>Picked: <b style={{ color: T.text }}>{picked.name}</b></div>}
          </>
        )}
        <Row label="Does it count as missed if you skip it?"><Choices label="Optional" options={[{ key: false, label: "Yes, it's planned" }, { key: true, label: "No, it's optional" }]} value={optional} onChange={setOptional} /></Row>
        <Row label="Note (optional)"><input aria-label="Note" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder={kind === "run" ? "VO2 max repeats, track or treadmill" : "Main lift heavy, trim accessories 20%"} style={input} /></Row>
        {session && <button onClick={onRemove} style={{ ...quiet, alignSelf: "flex-start", padding: 0, fontSize: 14, color: T.danger }}>Remove session</button>}
      </KeypadForm>
    </>
  );
}

// Templates under their group names, the ungrouped ones last.
function byGroup(templates) {
  const out = new Map();
  for (const t of templates) { const k = t.groupName || ""; out.set(k, [...(out.get(k) || []), t]); }
  return [...out].sort((a, b) => !a[0] - !b[0]).map(([k, list]) => [k || (out.size > 1 ? "Other templates" : "Your templates"), list]);
}

const Row = ({ label, children }) => <div><div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft }}>{label}</div>{children}</div>;
