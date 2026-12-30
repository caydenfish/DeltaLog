import { useState } from "react";
import { BTN_RADIUS, BTN_TEXT } from "../lib/buttons";
import { KeypadForm, NumField } from "../run/Keypad";
import { templateMuscles } from "./api";
import { DAYS, RUN_TYPES, defaultShoe, focusOf } from "./plan";
import { T, TINT, Header, Choices, input, hero, outline, quiet, display } from "./ui";

const KINDS = [["lift", "Lift"], ["run", "Run"], ["other", "Other"]];
const PLAIN_LIFTS = ["Push", "Pull", "Legs", "Upper", "Lower", "Full body", "Core"];
const OTHERS = ["Yoga", "Mobility", "Core", "Walk"];
const DAY_CHOICES = DAYS.map((label, i) => ({ key: i + 1, label }));
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// Adds one session to a day, or changes one: `session` is null when adding.
export default function SessionForm({ dow, session, tracks, templates, shoes, onSave, onRemove, onCancel }) {
  const kinds = KINDS.filter(([k]) => tracks[k] !== false || session?.kind === k);
  const [kind, setKind] = useState(session?.kind || kinds[0][0]);
  const [day, setDay] = useState(dow);
  const [type, setType] = useState(session?.run_type || "easy");
  const [distance, setDistance] = useState(session?.distance_mi ? String(session.distance_mi) : "");
  const [picked, setPicked] = useState(session && session.kind !== "run" ? { name: session.name, template_id: session.template_id, focus: session.focus } : null);
  const [custom, setCustom] = useState("");
  const [error, setError] = useState(null);
  const shoe = defaultShoe(shoes, type);

  const finish = (fields) => onSave({ id: session?.id || newId(), dow: day, kind, ...fields });
  // Adding takes one tap. When changing a session, picking and saving are separate.
  function pick(fields) { if (session) setPicked(fields); else finish(fields); }
  async function pickTemplate(t) {
    const groups = await templateMuscles(t.id).catch(() => []);
    pick({ name: t.name, template_id: t.id, focus: focusOf(t.name, groups) });
  }
  const pickNamed = (name) => pick({ name, focus: focusOf(name) });
  function save() {
    if (kind !== "run") return picked ? finish(JSON.parse(JSON.stringify(picked))) : setError("Pick one first.");
    const mi = Math.round(Number(distance) * 100) / 100;
    if (!(mi > 0 && mi <= 200)) return setError("Add the distance in miles.");
    finish({ name: RUN_TYPES.find((t) => t.key === type).label, run_type: type, distance_mi: mi });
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
        footer={(session || kind === "run") && (
          <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
            {error && <div role="alert" style={{ fontSize: 13.5, color: T.danger }}>{error}</div>}
            <button onClick={save} style={hero}>{session ? "Save session" : "Add run"}</button>
          </div>
        )}
      >
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${kinds.length}, 1fr)`, gap: 6 }}>
          {kinds.map(([k, label]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); if (k !== session?.kind) setPicked(null); setError(null); }} style={{ height: 44, border: `1px solid ${kind === k ? T.accent : T.control}`, background: kind === k ? TINT : T.surface2, color: T.text, fontSize: 16, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{label}</button>)}
        </div>
        {session && <Row label="Day"><Choices label="Day" options={DAY_CHOICES} value={day} onChange={setDay} /></Row>}
        {kind === "run" ? (
          <>
            <Row label="Type"><Choices label="Run type" options={RUN_TYPES} value={type} onChange={setType} /></Row>
            <Row label="Distance (mi)"><NumField label="Distance in miles" value={distance} onChange={setDistance} decimals max={6} placeholder="0" style={{ width: 140, height: 56, fontFamily: display, fontSize: 24, fontWeight: 700 }} /></Row>
            {shoe && <div style={{ fontSize: 13.5, color: T.soft }}>Suggests your {shoe.name}</div>}
          </>
        ) : kind === "lift" ? (
          <>
            {templates === null ? <Row label="Loading your templates…" /> : byGroup(templates).map(([label, list]) => <Row key={label} label={label}>{chips(list, (t) => t.id, (t) => t.name, pickTemplate, (t) => picked?.template_id === t.id)}</Row>)}
            {session && picked && !PLAIN_LIFTS.includes(picked.name) && !templates?.some((t) => t.id === picked.template_id) && <div style={{ fontSize: 14 }}>Now: <b>{picked.name}</b></div>}
            <Row label={templates?.length ? "Or just a label" : "Pick a label. Save a template and you can start it from here."}>{named(PLAIN_LIFTS)}</Row>
          </>
        ) : (
          <>
            {named(OTHERS)}
            <form onSubmit={(e) => { e.preventDefault(); if (custom.trim()) pickNamed(custom.trim()); }} style={{ display: "flex", gap: 8 }}>
              <input aria-label="Something else" value={custom} maxLength={30} onChange={(e) => setCustom(e.target.value)} placeholder="Something else" style={input} /><button disabled={!custom.trim()} style={{ ...outline, opacity: custom.trim() ? 1 : 0.5 }}>{session ? "Use" : "Add"}</button>
            </form>
            {session && picked && !OTHERS.includes(picked.name) && <div style={{ fontSize: 14 }}>Now: <b>{picked.name}</b></div>}
          </>
        )}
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
