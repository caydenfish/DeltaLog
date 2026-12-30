import { useEffect, useState } from "react";
import { fetchTemplates } from "../lib/queries";
import { displayName, fetchFriends } from "../lib/social";
import { BTN_RADIUS, BTN_TEXT } from "../lib/buttons";
import { endPartner, endProgram, invitePartner, saveWeek, templateMuscles } from "./api";
import { DAYS, RUN_TYPES, focusOf, mondayOf, sessionLabel, sessionsForWeek } from "./plan";
import { T, TINT, Header, Field, ErrorNote, input, hero, outline, quiet, section } from "./ui";

const KINDS = [["lift", "Lift"], ["run", "Run"], ["other", "Other"]];
const PLAIN_LIFTS = ["Push", "Pull", "Legs", "Upper", "Lower", "Full body", "Core"];
const OTHERS = ["Yoga", "Mobility", "Core", "Walk"];
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const chip = { minHeight: 44, padding: "6px 14px", border: `1px solid ${T.control}`, borderRadius: BTN_RADIUS, background: T.surface2, color: T.text, fontFamily: "inherit", fontSize: 14, maxWidth: "100%", overflowWrap: "anywhere" };

export default function EditWeek({ user, data, tracks, onCancel, onDone, onPartnerChange }) {
  const program = data.me.program;
  const [name, setName] = useState(program?.name || "");
  const [goalDate, setGoalDate] = useState(program?.goal_date || "");
  const [sessions, setSessions] = useState(() => sessionsForWeek(data.rawWeeks, mondayOf(data.today)));
  const [adding, setAdding] = useState(null); // dow
  const kinds = KINDS.filter(([k]) => tracks[k] !== false);
  const [kind, setKind] = useState(kinds[0][0]);
  const [distance, setDistance] = useState(3);
  const [custom, setCustom] = useState("");
  const [templates, setTemplates] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => { fetchTemplates(user.id).then(setTemplates).catch(() => setTemplates([])); }, [user.id]);

  function add(session) {
    setSessions((list) => [...list, { id: newId(), dow: adding, kind, ...session }]);
    setAdding(null); setCustom("");
  }
  async function addTemplate(t) {
    const groups = await templateMuscles(t.id).catch(() => []);
    add({ kind: "lift", name: t.name, template_id: t.id, focus: focusOf(t.name, groups) });
  }
  const addNamed = (n) => add({ name: n, focus: focusOf(n) });

  async function save() {
    setSaving(true); setError(null);
    try {
      await saveWeek(user.id, program, { name: name.trim() || null, goalDate: goalDate || null, sessions });
      onDone();
    } catch (e) { setError(e.message); setSaving(false); }
  }
  async function end() {
    setSaving(true); setError(null);
    try { await endProgram(program.id); onDone(); } catch (e) { setError(e.message); setSaving(false); }
  }

  return (
    <>
      <Header title={program ? "EDIT WEEK" : "MY WEEK"}><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <div onChange={() => setError(null)} style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "12px 16px 20px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)", gap: 10 }}>
          <Field label="Goal (optional)"><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Half marathon" style={input} /></Field>
          <Field label="Date (optional)"><input type="date" value={goalDate} onChange={(e) => setGoalDate(e.target.value)} style={{ ...input, padding: "0 8px", minWidth: 0, WebkitAppearance: "none", appearance: "none" }} /></Field>
        </div>
        <div style={{ padding: "10px 0 4px", fontSize: 13, color: T.soft }}>This week repeats until you change it.</div>
        {DAYS.map((day, i) => {
          const items = sessions.filter((s) => s.dow === i + 1 && tracks[s.kind] !== false); // hidden ones are kept, just not shown
          return (
            <div key={day} style={{ minHeight: 56, boxSizing: "border-box", padding: "6px 0", display: "grid", gridTemplateColumns: "44px minmax(0, 1fr) 44px", alignItems: "center", borderBottom: `1px solid ${T.surface2}`, background: adding === i + 1 ? T.surface : "none" }}>
              <span style={section}>{day}</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {items.map((s) => (
                  <button key={s.id} aria-label={`Remove ${sessionLabel(s)}`} onClick={() => setSessions((list) => list.filter((x) => x.id !== s.id))} style={{ ...chip, padding: "6px 10px 6px 12px", display: "flex", alignItems: "center", gap: 8, border: `1px solid ${T.line}`, textAlign: "left" }}>
                    <span style={{ minWidth: 0 }}>{sessionLabel(s)}</span><span aria-hidden="true" style={{ color: T.soft, fontSize: 15 }}>×</span>
                  </button>
                ))}
                {items.length === 0 && <span style={{ fontSize: 14, color: T.soft }}>Rest</span>}
              </div>
              <button onClick={() => { setAdding(i + 1); setError(null); }} aria-label={`Add to ${day}`} style={{ width: 44, height: 44, padding: 0, border: "none", background: "none", color: T.accent, fontSize: 26, lineHeight: 1 }}>+</button>
            </div>
          );
        })}
        {program && <Partner data={data} onChange={onPartnerChange} />}
        {program && (confirmEnd ? (
          <div style={{ marginTop: 20, padding: 12, border: `1px solid ${T.line}`, borderRadius: 8 }}>
            <div style={{ marginBottom: 10, fontSize: 13.5, lineHeight: 1.4, color: T.label }}>End this program? Your runs and workouts stay. The weekly plan goes away.</div>
            <div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirmEnd(false)} style={{ ...outline, flex: 1 }}>Keep it</button><button onClick={end} disabled={saving} style={{ ...outline, flex: 1, color: T.danger }}>End program</button></div>
          </div>
        ) : <button onClick={() => setConfirmEnd(true)} style={{ ...quiet, marginTop: 12, padding: 0, fontSize: 14 }}>End program</button>)}
      </div>

      {adding == null ? (
        <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 10 }}>
          <ErrorNote>{error}</ErrorNote>
          <button onClick={save} disabled={saving || sessions.length === 0} style={{ ...hero, opacity: saving || sessions.length === 0 ? 0.5 : 1 }}>{saving ? "Saving…" : "Save week"}</button>
        </div>
      ) : (
        <div style={{ flexShrink: 0, maxHeight: "60%", overflowY: "auto", padding: "8px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.accentDeep}`, borderRadius: "18px 18px 0 0", background: T.surface }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><h2 style={section}>Add to {DAYS[adding - 1]}</h2><button onClick={() => setAdding(null)} style={quiet}>Close</button></div>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${kinds.length}, 1fr)`, gap: 6, margin: "4px 0 12px" }}>
            {kinds.map(([k, label]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} style={{ height: 44, border: `1px solid ${kind === k ? T.accent : T.control}`, background: kind === k ? TINT : T.surface2, color: T.text, fontSize: 16, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{label}</button>)}
          </div>
          {kind === "run" ? (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, fontSize: 14 }}>
                <span>Distance</span>
                <span style={{ display: "flex", alignItems: "center" }}>
                  <button aria-label="Less" onClick={() => setDistance((d) => Math.max(0.5, d - 0.5))} style={{ ...chip, width: 44, padding: 0, fontSize: 20 }}>−</button>
                  <b style={{ width: 76, textAlign: "center", fontSize: 18 }}>{distance} mi</b>
                  <button aria-label="More" onClick={() => setDistance((d) => Math.min(50, d + 0.5))} style={{ ...chip, width: 44, padding: 0, fontSize: 20 }}>+</button>
                </span>
              </div>
              <Hint>Tap a type to add it</Hint>
              <Wrap>{RUN_TYPES.map((t) => <button key={t.key} onClick={() => add({ name: t.label, run_type: t.key, distance_mi: distance })} style={chip}>{t.label}</button>)}</Wrap>
            </>
          ) : kind === "lift" ? (
            <>
              {templates === null ? <Hint>Loading your templates…</Hint> : templates.length > 0 && <><Hint>Your templates</Hint><Wrap>{templates.map((t) => <button key={t.id} onClick={() => addTemplate(t)} style={chip}>{t.name}</button>)}</Wrap></>}
              <Hint style={{ marginTop: 12 }}>{templates?.length ? "Or just a label" : "Pick a label. Save a template and you can start it from here."}</Hint>
              <Wrap>{PLAIN_LIFTS.map((n) => <button key={n} onClick={() => addNamed(n)} style={chip}>{n}</button>)}</Wrap>
            </>
          ) : (
            <>
              <Hint>Tap to add</Hint>
              <Wrap>{OTHERS.map((n) => <button key={n} onClick={() => addNamed(n)} style={chip}>{n}</button>)}</Wrap>
              <form onSubmit={(e) => { e.preventDefault(); if (custom.trim()) addNamed(custom.trim()); }} style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input aria-label="Something else" value={custom} maxLength={30} onChange={(e) => setCustom(e.target.value)} placeholder="Something else" style={input} /><button disabled={!custom.trim()} style={{ ...outline, opacity: custom.trim() ? 1 : 0.5 }}>Add</button>
              </form>
            </>
          )}
        </div>
      )}
    </>
  );
}

const Hint = ({ children, style }) => <div style={{ marginBottom: 6, fontSize: 12.5, color: T.soft, ...style }}>{children}</div>;
const Wrap = ({ children }) => <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{children}</div>;

// One optional training partner, picked from friends. Takes effect at
// once, separately from Save week.
function Partner({ data, onChange }) {
  const [friends, setFriends] = useState(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const active = data.links.find((l) => l.status === "active");
  const sent = data.links.find((l) => l.status === "pending" && l.direction === "outgoing");
  const other = active || sent;

  async function act(fn) {
    setBusy(true); setError(null);
    try { await fn(); await onChange(); setOpen(false); setConfirming(false); } catch (e) { setError(e.message); }
    setBusy(false);
  }
  function openList() {
    setOpen(true);
    fetchFriends().then((r) => setFriends(r.friends)).catch((e) => setError(e.message));
  }

  return (
    <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <h2 style={section}>Training partner</h2>
      {other ? (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 14 }}>
            <span style={{ minWidth: 0 }}>{active ? "Shared with " : "Waiting for "}<b>{displayName(other)}</b>{active ? "" : " to accept in Program"}</span>
            {!confirming && <button disabled={busy} onClick={() => (active ? setConfirming(true) : act(() => endPartner(other.user_id)))} style={{ ...quiet, flexShrink: 0 }}>{active ? "Stop" : "Cancel"}</button>}
          </div>
          {confirming && <div style={{ display: "flex", gap: 8 }}><button onClick={() => setConfirming(false)} style={{ ...outline, flex: 1 }}>Keep sharing</button><button disabled={busy} onClick={() => act(() => endPartner(other.user_id))} style={{ ...outline, flex: 1, color: T.danger }}>Stop sharing</button></div>}
        </>
      ) : !open ? (
        <button onClick={openList} style={outline}>Add a friend</button>
      ) : (
        <>
          <Hint style={{ margin: 0, lineHeight: 1.4 }}>You'll see each other's plan, runs (with heart rate and notes) and finished lifts.</Hint>
          {friends === null && !error && <Hint>Loading…</Hint>}
          {friends?.length === 0 && <Hint>No friends yet. Add them in Friends first.</Hint>}
          {friends?.length > 0 && <Wrap>{friends.map((f) => <button key={f.user_id} disabled={busy} onClick={() => act(() => invitePartner(f.user_id))} style={chip}>Invite {displayName(f)}</button>)}</Wrap>}
        </>
      )}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
