import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { BTN_RADIUS, BTN_TEXT } from "../lib/buttons";
import { T, TINT, input } from "../program/ui";

// The in-app number pad for running, same keys as the lift logger's. It
// docks under the form instead of covering it, so a run can be typed
// straight through: full two-digit fields move on by themselves, Next
// goes to the following field, and the phone's own keyboard never opens.
const Ctx = createContext(null);
const clean = (v, decimals) => (decimals ? v.replace(",", ".").replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").replace(/(\.\d\d).+/, "$1") : v.replace(/\D/g, ""));

// Wraps a scrolling form. `footer` shows whenever the pad is closed.
export function KeypadForm({ children, footer = null, style, onChange }) {
  const [active, setActive] = useState(null);
  const [fresh, setFresh] = useState(false); // first key replaces the old value
  const fields = useRef(new Map());
  const box = useRef(null);
  const field = active && fields.current.get(active);

  function close() { setActive(null); if (document.activeElement?.dataset?.numfield) document.activeElement.blur(); }
  function next(from = active) {
    const list = [...box.current.querySelectorAll("[data-numfield]")];
    const el = list[list.findIndex((x) => x.dataset.numfield === from) + 1];
    if (el) el.focus(); else close();
  }
  function write(id, value) {
    const f = fields.current.get(id);
    if (!f) return;
    const v = clean(value, f.decimals).slice(0, f.max);
    f.onChange(v); onChange?.();
    if (f.auto && v.length >= f.max) next(id);
  }
  function press(k) {
    const f = fields.current.get(active); // read now; the one from render can be a keystroke old
    const old = fresh ? "" : f.value;
    setFresh(false);
    if (k === "back") return write(active, old.slice(0, -1));
    if (k === "." && old.includes(".")) return;
    write(active, k === "." && !old ? "0." : (old === "0" && k !== "." && f.decimals ? "" : old) + k);
  }

  const key = { height: 48, border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 20, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS };
  // Keep focus on the field while tapping keys.
  const hold = (e) => e.preventDefault();
  return (
    <Ctx.Provider value={{ active, fresh, fields: fields.current, write, open: (id) => { setActive(id); setFresh(true); } }}>
      <div ref={box} onClickCapture={(e) => { if (active && !e.target.closest("[data-numfield]") && !e.target.closest("label")?.querySelector("[data-numfield]")) close(); }} style={{ flex: 1, minHeight: 0, overflowY: "auto", ...style }}>{children}</div>
      {field ? (
        <div role="group" aria-label={`Number pad, ${field.label}`} onPointerDown={hold} onMouseDown={hold} style={{ flexShrink: 0, padding: "10px 12px calc(12px + env(safe-area-inset-bottom, 0px))", borderTop: `1px solid ${T.accentDeep}`, background: T.bg }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr) 1.15fr", gap: 6 }}>
            {["1", "2", "3", "back", "4", "5", "6", "next", "7", "8", "9", "done", ".", "0", ""].map((k) => {
              if (k === "back") return <button key={k} type="button" tabIndex={-1} aria-label="Delete" onClick={() => press("back")} style={key}>⌫</button>;
              if (k === "next") return <button key={k} type="button" tabIndex={-1} onClick={() => next()} style={{ ...key, fontSize: 17 }}>Next</button>;
              if (k === "done") return <button key={k} type="button" tabIndex={-1} onClick={close} style={{ ...key, gridRow: "3 / span 2", gridColumn: 4, height: "auto", border: "none", background: T.accent, color: T.bg, fontSize: 17 }}>Done</button>;
              if (k === "" || (k === "." && !field.decimals)) return <span key={k || "gap"} />;
              return <button key={k} type="button" tabIndex={-1} onClick={() => press(k)} style={key}>{k}</button>;
            })}
          </div>
        </div>
      ) : footer}
    </Ctx.Provider>
  );
}

// A number box that opens the pad. `auto` moves on once `max` digits are
// in. Typing on a computer keyboard works too.
export function NumField({ value, onChange, label, max = 5, decimals = false, auto = false, placeholder = "–", style }) {
  const id = useId();
  const pad = useContext(Ctx);
  const ref = useRef(null);
  const on = pad.active === id;
  useLayoutEffect(() => { pad.fields.set(id, { value, onChange, label, max, decimals, auto }); });
  useEffect(() => () => { pad.fields.delete(id); }, [id, pad.fields]);
  useEffect(() => { if (on) ref.current?.scrollIntoView({ block: "nearest" }); }, [on]);
  return (
    <input
      ref={ref}
      data-numfield={id}
      aria-label={label}
      inputMode="none"
      autoComplete="off"
      value={value}
      placeholder={placeholder}
      onFocus={(e) => { pad.open(id); e.target.select(); }}
      onChange={(e) => pad.write(id, e.target.value)}
      style={{ ...input, ...style, ...(on ? { borderColor: T.accent, outline: "none", ...(pad.fresh && value ? { background: TINT } : null) } : null) }}
    />
  );
}
