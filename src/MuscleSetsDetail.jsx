import { useState } from "react";
import { muscleLabel, isRealMuscle, isFullBody } from "./lib/muscleTaxonomy";
import { formatWeight } from "./lib/weight";
import { themed } from "./lib/theme";

import { BTN_TEXT, BTN_RADIUS } from "./lib/buttons";
function isWarmupSet(s) {
  return !!(s.is_warmup ?? s.isWarmup);
}

const T = themed({
  bg: "#121418",
  surface: "#1B1E23",
  surface2: "#24282E",
  line: "#2F343B",
  text: "#E6E3D9",
  dim: "#8F949C",
  accent: "#C4A35A",
  danger: "#D0614C",
  accentDeep: "#8A6F33",
  spruce: "#3F6E55",
});

const chevron = (open) => ({ display: "inline-block", transition: "transform 0.15s", transform: open ? "rotate(90deg)" : "rotate(0deg)", color: T.dim, fontSize: 14, flexShrink: 0 });

function formatDate(dateStr) {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function roleTag(role) {
  const isPrimary = role === "primary";
  return {
    fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5,
    color: isPrimary ? T.accent : T.dim,
    background: isPrimary ? "rgba(196,163,90,0.14)" : T.surface2,
    border: `1px solid ${isPrimary ? T.accent : T.line}`,
    borderRadius: 999, padding: "2px 7px", flexShrink: 0,
  };
}

// Drill-down sheet behind a muscle's set count on Home (via the Coverage
// breakdown list) -- lists every exercise entry that contributed to that
// muscle's count, each expandable to the individual set's weight and
// reps. Shows BOTH primary-mover and secondary/assisting entries
// together (previously this only showed whichever role had more sets,
// which buried the other role's contribution entirely) -- each row is
// tagged with its role so it's clear which is which, and the header
// breaks the total down into "X primary, Y secondary" instead of one
// combined number. Reuses the same `entries` shape volume.js already
// builds for the heatmap, so no extra fetch is needed. `muscle` is the
// already-labeled name at the caller's selected naming mode (as produced
// by computeMuscleSetCounts), so matching re-derives each entry's label
// at that same mode rather than comparing raw muscle values directly.
export default function MuscleSetsDetail({ muscle, entries, nameMode, units, onClose, setsFilter = "working" }) {
  const [openIdx, setOpenIdx] = useState(null);

  // entries[].sets now carries every logged set, working and warmup both
  // (see volume.js summarizeHistory) -- filter to whichever the heatmap
  // this was opened from is currently showing, so the drill-in's set
  // list and totals always match what's colored on the body map.
  function filteredSetsOf(e) {
    const raw = e.sets || [];
    if (setsFilter === "both") return raw;
    if (setsFilter === "warmup") return raw.filter(isWarmupSet);
    return raw.filter((s) => !isWarmupSet(s));
  }

  function buildRows(role) {
    return (entries || [])
      .filter((e) => !isFullBody(e.muscle))
      .filter((e) => {
        if (role === "primary") {
          const rawPrimary = e.primaryMuscles && e.primaryMuscles.length > 0 ? e.primaryMuscles : [e.muscle];
          return rawPrimary.some((p) => isRealMuscle(p) && muscleLabel(p, nameMode) === muscle);
        }
        return (e.secondaryMuscles || []).some((sec) => isRealMuscle(sec) && !isFullBody(sec) && muscleLabel(sec, nameMode) === muscle);
      })
      .map((e) => ({ exerciseName: e.exerciseName, date: e.date, sets: filteredSetsOf(e), role }))
      .filter((r) => r.sets.length > 0);
  }

  const rows = [...buildRows("primary"), ...buildRows("secondary")]
    .sort((a, b) => b.date.localeCompare(a.date) || (a.role === "primary" ? -1 : 1));

  const totalPrimary = rows.filter((r) => r.role === "primary").reduce((sum, r) => sum + r.sets.length, 0);
  const totalSecondary = rows.filter((r) => r.role === "secondary").reduce((sum, r) => sum + r.sets.length, 0);
  const totalSets = totalPrimary + totalSecondary;

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(10,11,13,0.8)", zIndex: 60, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 420, maxHeight: "85dvh", overflowY: "auto", background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: "20px 20px 0 0", padding: "20px 20px calc(20px + env(safe-area-inset-bottom, 0px))", boxSizing: "border-box" }}>
        <div style={{ marginBottom: 4 }}>
          <div style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 19, fontWeight: 700, color: T.text }}>{muscle}</div>
          <div style={{ fontSize: 12, color: T.dim, textTransform: "uppercase", letterSpacing: 1 }}>
            {totalSets} set{totalSets === 1 ? "" : "s"} &middot; {totalPrimary} primary, {totalSecondary} secondary
          </div>
        </div>

        <div style={{ marginTop: 14 }}>
          {rows.length === 0 && <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "20px 0" }}>Nothing logged in this range.</div>}
          {rows.map((r, i) => {
            const open = openIdx === i;
            return (
              <div key={i} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, marginBottom: 8, overflow: "hidden" }}>
                <button
                  onClick={() => setOpenIdx(open ? null : i)}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: 12, background: "none", border: "none", textAlign: "left" }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
                      <span style={{ color: T.text, fontSize: 14, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.exerciseName}</span>
                      <span style={roleTag(r.role)}>{r.role === "primary" ? "Primary" : "Secondary"}</span>
                    </div>
                    <div style={{ color: T.dim, fontSize: 11 }}>{formatDate(r.date)} &middot; {r.sets.length} set{r.sets.length === 1 ? "" : "s"}</div>
                  </div>
                  <span style={chevron(open)}>&rsaquo;</span>
                </button>
                {open && (
                  <div style={{ padding: "0 12px 12px", display: "flex", flexDirection: "column", gap: 4 }}>
                    {r.sets.map((s, j) => (
                      <div key={j} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, padding: "4px 0", borderTop: `1px solid ${T.surface2}` }}>
                        <span style={{ color: T.dim }}>Set {j + 1}</span>
                        <span style={{ color: T.text, fontWeight: 600 }}>{formatWeight(s.weight, units)} {units} &times; {s.reps}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <button onClick={onClose} style={{ width: "100%", marginTop: 12, padding: "12px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 15, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Close</button>
      </div>
    </div>
  );
}
