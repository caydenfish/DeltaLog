import { NumField } from "./Keypad";
import { display } from "../program/ui";

const box = { height: 56, padding: 0, fontFamily: display, fontSize: 24, fontWeight: 700, textAlign: "center" };
const Colon = () => <span aria-hidden="true" style={{ fontFamily: display, fontSize: 20, fontWeight: 700 }}>:</span>;
const pad = (n) => String(n).padStart(2, "0");

// Hours, minutes and seconds as three boxes. `value` is { h, m, s } text.
export default function TimeFields({ value, onChange, name = "" }) {
  const say = (part) => (name ? `${name} ${part.toLowerCase()}` : part);
  const set = (k) => (v) => onChange((t) => ({ ...t, [k]: v }));
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
      <NumField label={say("Hours")} value={value.h} onChange={set("h")} max={2} placeholder="0" style={box} />
      <Colon />
      <NumField label={say("Minutes")} value={value.m} onChange={set("m")} max={2} auto placeholder="00" style={box} />
      <Colon />
      <NumField label={say("Seconds")} value={value.s} onChange={set("s")} max={2} auto placeholder="00" style={box} />
    </div>
  );
}
export const toFields = (sec) => (sec ? { h: sec >= 3600 ? String(Math.floor(sec / 3600)) : "", m: pad(Math.floor(sec / 60) % 60), s: pad(sec % 60) } : { h: "", m: "", s: "" });
export const toSeconds = (t) => Number(t.h || 0) * 3600 + Number(t.m || 0) * 60 + Number(t.s || 0);
export const clockText = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; return h ? `${h}:${pad(m)}:${pad(sec % 60)}` : `${m}:${pad(sec % 60)}`; };
