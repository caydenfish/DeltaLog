// Shared look for the Program screens.
import { IS_LIGHT, themed } from "../lib/theme";
import { BTN_TEXT, BTN_RADIUS, BTN_HERO } from "../lib/buttons";

export const T = themed({
  bg: "#121418",
  surface: "#1B1E23",
  surface2: "#24282E",
  line: "#2F343B",
  control: "#4A4F57",
  text: "#E6E3D9",
  soft: "#A5A6A3",
  label: "#BEBDB6",
  accent: "#C4A35A",
  accentDeep: "#8A6F33",
  green: "#3F6E55",
  greenText: "#82AD93",
  amber: "#D9894A",
  danger: "#E08A78",
});
export const TINT = "rgba(196,163,90,0.16)";
export const condensed = "'Saira Condensed', sans-serif";
export const display = "'Chakra Petch', sans-serif";
export const section = { margin: 0, fontFamily: condensed, fontSize: 17, fontWeight: 700, color: T.text };
// 16px text: anything smaller makes iPhone zoom in on tap.
export const input = { width: "100%", height: 44, boxSizing: "border-box", padding: "0 12px", border: `1px solid ${T.control}`, borderRadius: BTN_RADIUS, background: T.surface, color: T.text, colorScheme: IS_LIGHT ? "light" : "dark", fontFamily: "inherit", fontSize: 16 };
export const hero = { width: "100%", height: 52, border: "none", background: T.accent, color: T.bg, fontSize: 17, fontWeight: 700, ...BTN_HERO };
export const outline = { height: 44, padding: "0 14px", border: `1px solid ${T.control}`, background: T.surface, color: T.text, fontSize: 16, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS };
export const quiet = { height: 44, padding: "0 8px", border: "none", background: "none", color: T.soft, fontSize: 16, fontWeight: 600, ...BTN_TEXT };

export function Header({ title, children }) {
  return (
    <div style={{ flexShrink: 0, minHeight: 60, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 8px 0 16px", borderBottom: `1px solid ${T.line}` }}>
      <h1 style={{ margin: 0, fontFamily: display, fontSize: 24, fontWeight: 700, color: T.text }}>{title}</h1>
      <div style={{ display: "flex" }}>{children}</div>
    </div>
  );
}

export function Field({ label, children, style }) {
  return <label style={{ display: "block", minWidth: 0, fontSize: 12.5, color: T.soft, ...style }}><span style={{ display: "block", marginBottom: 4 }}>{label}</span>{children}</label>;
}

export function Choices({ options, value, onChange, label, cols }) {
  return (
    <div role="group" aria-label={label} style={{ display: "grid", gridTemplateColumns: `repeat(${cols || (options.length === 6 ? 3 : options.length)}, minmax(0, 1fr))`, gap: 6 }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => onChange(o.key)} style={{ height: 44, padding: 0, border: `1px solid ${on ? T.accent : T.control}`, borderRadius: BTN_RADIUS, background: on ? TINT : T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, whiteSpace: "nowrap" }}>{o.short || o.label}</button>
        );
      })}
    </div>
  );
}

export function ErrorNote({ children }) {
  return children ? <div role="alert" style={{ padding: "10px 12px", border: `1px solid ${T.danger}`, borderRadius: 8, color: T.danger, fontSize: 13.5, lineHeight: 1.4 }}>{children}</div> : null;
}

export function StatusDot({ status, size = 18 }) {
  const label = status === "done" ? "Done" : status === "missed" ? "Missed" : status === "skipped" ? "Skipped" : "Planned";
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox="0 0 18 18" style={{ flexShrink: 0 }}>
      {status === "done" ? (
        <><circle cx="9" cy="9" r="9" fill={T.green} /><path d="M5 9.3l2.7 2.7L13 6.6" fill="none" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></>
      ) : status === "missed" ? (
        <><circle cx="9" cy="9" r="8" fill="none" stroke={T.amber} strokeWidth="1.6" /><path d="M5.5 9h7" stroke={T.amber} strokeWidth="1.8" strokeLinecap="round" /></>
      ) : <circle cx="9" cy="9" r="8" fill="none" stroke={T.soft} strokeWidth="1.4" strokeDasharray={status === "skipped" ? "2.5 2.5" : undefined} opacity={status === "skipped" ? 0.6 : 1} />}
    </svg>
  );
}

// Full-screen layer for forms, above the bottom menu.
export function Overlay({ children }) {
  return (
    <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 2000, display: "flex", justifyContent: "center", background: T.bg, color: T.text }}>
      <div style={{ width: "100%", maxWidth: 400, height: "100%", minHeight: 0, display: "flex", flexDirection: "column" }}>{children}</div>
    </div>
  );
}
