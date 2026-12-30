import { useMemo } from "react";
import { autoTitle } from "./lib/exportStats";
import { IconBarbell, IconList, IconUsers } from "./Icons";
import { SettingsTile, TileGrid } from "./SettingsUI";
import { DAYS, dayLabel, dowOf } from "./program/plan";
import { toLocalDateStr } from "./lib/time";
import { T, Header, hero, outline, section } from "./program/ui";

const RECENT = 5;

// Everything about lifting in one place: start, templates, the exercise
// library, group workouts and past workouts.
export default function LiftTab({ history, resumeLabel, onStart, onOpenWorkout, onHistory, onTemplates, onLibrary, onGroup }) {
  const recent = useMemo(() => [...(history || [])].slice(-RECENT).reverse().map((w) => {
    const exercises = w.workout_exercises || [];
    return {
      id: w.id,
      date: toLocalDateStr(w.completed_at),
      title: autoTitle(exercises.map((we) => ({ muscleGroup: we.exercises?.muscle_group, sets: (we.sets || []).map((s) => ({ isWarmup: s.is_warmup, reps: s.reps })) }))),
      sets: exercises.reduce((n, we) => n + (we.sets || []).filter((s) => !s.is_warmup).length, 0),
    };
  }), [history]);

  return (
    <>
      <Header title="LIFT" />
      <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "16px 16px 24px", display: "flex", flexDirection: "column", gap: 22 }}>
        <button onClick={onStart} style={{ ...hero, flexShrink: 0 }}>{resumeLabel || "Start workout"}</button>
        <TileGrid style={{ flexShrink: 0 }}>
          <SettingsTile icon={<IconList size={20} />} onClick={onTemplates} title="Templates" subtitle="Reusable workouts" />
          <SettingsTile icon={<IconBarbell size={20} />} onClick={onLibrary} title="Exercise library" subtitle="Every exercise, plus yours" />
          <SettingsTile icon={<IconUsers size={20} />} onClick={onGroup} title="Group workout" subtitle="Lift with friends, live" />
        </TileGrid>
        <section>
          <h2 style={section}>Recent workouts</h2>
          {recent.length === 0 && <div style={{ marginTop: 4, fontSize: 13.5, color: T.soft }}>{history === null ? "Loading…" : "None yet."}</div>}
          {recent.map((w) => (
            <button key={w.id} onClick={() => onOpenWorkout(w.id)} style={{ width: "100%", minHeight: 56, padding: "6px 0", display: "flex", alignItems: "center", gap: 10, border: "none", borderBottom: `1px solid ${T.surface2}`, background: "none", color: T.text, fontFamily: "inherit", textAlign: "left" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 15, fontWeight: 600 }}>{w.title}</span>
                <span style={{ display: "block", fontSize: 13, color: T.soft }}>{DAYS[dowOf(w.date) - 1]}, {dayLabel(w.date)}</span>
              </span>
              <span style={{ fontSize: 14, color: T.soft }}>{w.sets} {w.sets === 1 ? "set" : "sets"}</span>
            </button>
          ))}
          {recent.length > 0 && <button onClick={onHistory} style={{ ...outline, width: "100%", marginTop: 10 }}>All workouts</button>}
        </section>
      </div>
    </>
  );
}
