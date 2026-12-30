import { useState } from "react";
import { RUN_TYPES } from "../program/plan";
import { T, Header, quiet } from "../program/ui";
import { hiddenRunTypes, setHiddenRunTypes } from "./runTypes";

const ABOUT = {
  easy: "Comfortable, you could talk the whole way",
  recovery: "Short and very easy, the day after something hard",
  long: "The longest run of the week",
  tempo: "Steady and hard, around threshold",
  interval: "Fast repeats with rest between",
  strides: "Short, quick pickups",
  race: "Races and hard time trials, with a report after",
};

// Turns run types on or off. Saves as you tap; at least one stays on.
export default function RunTypes({ onClose }) {
  const [off, setOff] = useState(hiddenRunTypes);
  const left = RUN_TYPES.filter((t) => !off.includes(t.key));
  function toggle(key) {
    const next = off.includes(key) ? off.filter((k) => k !== key) : [...off, key];
    setOff(next); setHiddenRunTypes(next);
  }
  return (
    <>
      <Header title="RUN TYPES"><button onClick={onClose} style={quiet}>Done</button></Header>
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 16 }}>
        <div style={{ border: `1px solid ${T.line}`, borderRadius: 16, background: T.surface, overflow: "hidden" }}>
          {RUN_TYPES.map((t, i) => {
            const on = !off.includes(t.key), only = on && left.length === 1;
            return (
              <button key={t.key} role="switch" aria-checked={on} aria-label={t.label} disabled={only} onClick={() => toggle(t.key)} style={{ width: "100%", minHeight: 58, padding: "8px 14px", display: "flex", alignItems: "center", gap: 12, border: "none", borderTop: i ? `1px solid ${T.line}` : "none", background: "none", color: T.text, fontFamily: "inherit", textAlign: "left" }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600 }}>{t.label}<span style={{ display: "block", fontSize: 12.5, fontWeight: 400, color: T.soft }}>{only ? "One type stays on" : ABOUT[t.key]}</span></span>
                <span aria-hidden="true" style={{ flexShrink: 0, width: 44, height: 26, padding: 3, boxSizing: "border-box", borderRadius: 13, background: on ? T.accent : T.line, opacity: only ? 0.5 : 1 }}><span style={{ display: "block", width: 20, height: 20, marginLeft: on ? 18 : 0, borderRadius: 10, background: on ? T.bg : T.soft }} /></span>
              </button>
            );
          })}
        </div>
        <div style={{ marginTop: 12, fontSize: 13, lineHeight: 1.5, color: T.soft }}>A type you turn off isn't offered when you log a run, plan one or set up shoes. Runs you've logged and sessions already in your program keep theirs. This only changes it for you, not for anyone you share a program with.</div>
      </div>
    </>
  );
}
