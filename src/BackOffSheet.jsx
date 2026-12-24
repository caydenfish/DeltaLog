import { useState } from "react";
import { T, tc } from "./lib/theme";
import { BTN_TEXT, BTN_RADIUS, BTN_HERO } from "./lib/buttons";
import { DELOAD_REASONS, PAIN_START_FACTOR, startDeload, deloadTarget, deloadSets } from "./lib/deload";
import { roundToStep } from "./lib/weight";

// "Back off this exercise": asks why, shows exactly what changes, then
// confirms. All weights here are in the display unit; the caller converts
// when saving. Rendered inside the logger's frame, over the workout.
export default function BackOffSheet({ exerciseName, target, planned, range, unit, step, current, onConfirm, onClose }) {
  const [reason, setReason] = useState("worn");
  const [painWeight, setPainWeight] = useState(() => Math.max(step, Math.min(target.weight - step, roundToStep(target.weight * PAIN_START_FACTOR, step))));
  const picked = DELOAD_REASONS.find((r) => r.key === reason);
  const draft = startDeload({ reason, target, current, painWeight, range, step, toLb: (w) => w });
  const next = deloadTarget(draft, range, step);
  const sets = deloadSets(planned, draft);
  const plural = (n) => `${n} set${n === 1 ? "" : "s"}`;
  const stepper = { width: 44, height: 44, border: `1px solid ${tc("#4A4F57")}`, borderRadius: BTN_RADIUS, background: T.surface, color: T.text, fontSize: 20, padding: 0 };

  return (
    <div role="dialog" aria-label="Back off this exercise" style={{ position: "absolute", inset: 0, zIndex: 12, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "rgba(10,11,13,0.72)", animation: "fadeIn 0.18s ease" }} />
      <div style={{ position: "relative", maxHeight: "94%", overflowY: "auto", boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 12, background: T.surface, borderTop: `1px solid ${T.line}`, borderRadius: "18px 18px 0 0", padding: "18px 16px calc(12px + env(safe-area-inset-bottom, 0px))", animation: "sheetUp 0.22s ease" }}>
        <div>
          <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 21, fontWeight: 700, lineHeight: 1.2, color: T.text }}>Why back off?</div>
          <div style={{ marginTop: 3, fontSize: 13, lineHeight: 1.4, color: T.dim }}>{exerciseName} only. Everything else stays the same.</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {DELOAD_REASONS.map((r) => {
            const on = r.key === reason;
            return (
              <button key={r.key} onClick={() => setReason(r.key)} aria-pressed={on} style={{ width: "100%", minHeight: 54, display: "flex", alignItems: "center", gap: 12, padding: "7px 12px", border: `1px solid ${on ? T.accent : T.line}`, borderRadius: 10, background: on ? "rgba(196,163,90,0.12)" : "none", color: T.text, textAlign: "left" }}>
                <span aria-hidden="true" style={{ flexShrink: 0, width: 18, height: 18, boxSizing: "border-box", borderRadius: 999, border: on ? `6px solid ${T.accent}` : `2px solid ${T.dim}` }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15, fontWeight: 600, lineHeight: 1.25 }}>{r.title}</span>
                  <span style={{ display: "block", marginTop: 1, fontSize: 12.5, lineHeight: 1.3, color: T.dim }}>{r.sub}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "8px 12px 10px", border: `1px solid ${T.line}`, borderRadius: 10, background: T.surface2 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44 }}>
            <span style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 19, fontWeight: 700, color: T.text, whiteSpace: "nowrap" }}>{next.weight} {unit} × {next.reps}, {plural(sets)}</span>
            {reason === "pain" ? (
              <span style={{ display: "flex", gap: 8, flexShrink: 0 }}>
                <button onClick={() => setPainWeight((w) => Math.max(step, roundToStep(w - step, step)))} aria-label="Lower weight" style={stepper}>−</button>
                <button onClick={() => setPainWeight((w) => Math.min(target.weight, roundToStep(w + step, step)))} aria-label="Raise weight" style={stepper}>+</button>
              </span>
            ) : (
              <span style={{ fontSize: 12.5, color: T.dim, whiteSpace: "nowrap" }}>was {target.weight} × {target.reps}</span>
            )}
          </div>
          {/* Tall enough for the longest reason, so the sheet doesn't resize between taps. */}
          <div style={{ minHeight: 54, fontSize: 12.5, lineHeight: 1.45, color: T.dim }}>{picked.effort} {picked.why}</div>
        </div>

        <button onClick={() => onConfirm(reason, painWeight)} style={{ width: "100%", minHeight: 50, border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_HERO }}>Back off</button>
        <button onClick={onClose} style={{ width: "100%", minHeight: 40, marginTop: -6, border: "none", background: "none", color: T.dim, fontSize: 15, ...BTN_TEXT }}>Cancel</button>
      </div>
    </div>
  );
}
