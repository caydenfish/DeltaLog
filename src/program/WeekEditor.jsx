import { useState } from "react";
import { useBackLayer } from "../lib/backNav";
import { BTN_RADIUS } from "../lib/buttons";
import { DAYS, addDays, dayLabel, miles, plannedMiles, sessionDetail, sessionLabel } from "./plan";
import SessionForm from "./SessionForm";
import { T, Header, hero, outline, quiet, section } from "./ui";

// One week of a plan. `more` means there are later weeks an edit could
// also apply to; `first` means this week is about to fill all of them.
export default function WeekEditor({ title, week, goalDate, goalName, more, first, tracks, templates, shoes, settings, onCancel, onDone }) {
  const [sessions, setSessions] = useState(week.sessions);
  const [form, setForm] = useState(null); // { dow, session }
  const changed = JSON.stringify(sessions) !== JSON.stringify(week.sessions);
  useBackLayer(1, () => (form ? setForm(null) : onCancel()), 40);

  if (form) {
    return (
      <SessionForm
        dow={form.dow} session={form.session} settings={settings} tracks={tracks} templates={templates} shoes={shoes}
        onCancel={() => setForm(null)}
        onRemove={() => { setSessions((l) => l.filter((x) => x.id !== form.session.id)); setForm(null); }}
        onSave={(s) => { setSessions((l) => (form.session ? l.map((x) => (x.id === s.id ? s : x)) : [...l, s])); setForm(null); }}
      />
    );
  }
  const total = plannedMiles(sessions);
  return (
    <>
      <Header title={title}><button onClick={onCancel} style={quiet}>Cancel</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "8px 16px 20px" }}>
        {DAYS.map((day, i) => {
          const date = addDays(week.starts_on, i);
          const over = goalDate && date > goalDate;
          const items = over ? [] : sessions.filter((s) => s.dow === i + 1 && tracks[s.kind] !== false); // hidden kinds are kept, just not shown
          return (
            <div key={day} style={{ minHeight: 60, boxSizing: "border-box", padding: "6px 0", display: "grid", gridTemplateColumns: "48px minmax(0, 1fr) 44px", alignItems: "center", borderBottom: `1px solid ${T.surface2}`, opacity: over ? 0.45 : 1 }}>
              <div><div style={section}>{day}</div>{!first && <div style={{ fontSize: 12, color: T.soft }}>{dayLabel(date, { day: "numeric" })}</div>}</div>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                {date === goalDate && <span style={{ width: "100%", fontSize: 14, fontWeight: 700, color: T.accent }}>{goalName}</span>}
                {items.map((s) => <button key={s.id} aria-label={`Change ${sessionLabel(s)}`} onClick={() => setForm({ dow: s.dow, session: s })} style={{ minHeight: 44, padding: "6px 12px", border: `1px solid ${T.control}`, borderRadius: BTN_RADIUS, background: T.surface2, color: T.text, fontFamily: "inherit", fontSize: 14, textAlign: "left", maxWidth: "100%", overflowWrap: "anywhere" }}>{sessionLabel(s)}{sessionDetail(s, settings) && <span style={{ display: "block", fontSize: 12, color: T.soft }}>{sessionDetail(s, settings)}</span>}</button>)}
                {items.length === 0 && date !== goalDate && <span style={{ fontSize: 14, color: T.soft }}>{over ? "After your date" : "Rest"}</span>}
              </div>
              {over ? <span /> : <button onClick={() => setForm({ dow: i + 1, session: null })} aria-label={`Add to ${day}`} style={{ width: 44, height: 44, padding: 0, border: "none", background: "none", color: T.accent, fontSize: 26, lineHeight: 1 }}>+</button>}
            </div>
          );
        })}
        {total > 0 && <div style={{ marginTop: 12, fontSize: 14, color: T.soft }}><b style={{ color: T.text }}>{miles(total)} mi</b> of running</div>}
      </div>
      <div style={{ flexShrink: 0, padding: "12px 16px calc(16px + env(safe-area-inset-bottom))", borderTop: `1px solid ${T.line}` }}>
        {more && !first && changed ? (
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => onDone(sessions, false)} style={{ ...outline, flex: 1, height: 52, padding: 0 }}>Just this week</button>
            <button onClick={() => onDone(sessions, true)} style={{ ...outline, flex: 1.3, height: 52, padding: 0, border: "none", background: T.accent, color: T.bg }}>This and later weeks</button>
          </div>
        ) : <button onClick={() => (changed ? onDone(sessions, first) : onCancel())} disabled={first && !sessions.length} style={{ ...hero, opacity: first && !sessions.length ? 0.5 : 1 }}>{first && more ? "Use for every week" : "Done"}</button>}
      </div>
    </>
  );
}
