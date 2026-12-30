import { IconBarbell, IconChevronRight, IconShoe, IconX } from "./Icons";
import { isWorkedExercise } from "./lib/volume";
import { toDisplay } from "./lib/weight";
import { dayLabel, exactMiles, formatPace, runLabel, surfaceLabel } from "./program/plan";
import { T } from "./program/ui";

const minutes = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = String(Math.round(sec) % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`; };

function liftSummary(w, units) {
  const done = (w.workout_exercises || []).filter(isWorkedExercise);
  const sets = done.flatMap((we) => (we.sets || []).filter((s) => !s.is_warmup));
  const load = Math.round(toDisplay(sets.reduce((n, s) => n + (s.weight || 0) * (s.reps || 0), 0), units));
  const groups = new Map();
  for (const we of done) { const g = we.exercises?.muscle_group; if (g) groups.set(g, (groups.get(g) || 0) + (we.sets || []).filter((s) => !s.is_warmup).length); }
  const mins = w.started_at ? Math.max(1, Math.round((new Date(w.completed_at) - new Date(w.started_at)) / 60000)) : null;
  return {
    title: [...groups].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g).join(", ") || "Lift",
    lines: [`${done.length} exercise${done.length === 1 ? "" : "s"}, ${sets.length} sets`, [load > 0 && `${load.toLocaleString()} ${units}`, mins && `${mins} min`].filter(Boolean).join(" · ")],
  };
}

// Everything trained on one calendar day, at a glance. Tapping a row opens it.
export default function DaySheet({ date, workouts, runs, units, onOpenWorkout, onOpenRun, onClose }) {
  const rows = [
    ...workouts.map((w) => ({ id: w.id, at: w.started_at || w.completed_at, kind: "Lift", Icon: IconBarbell, ...liftSummary(w, units), open: () => onOpenWorkout(w.id) })),
    ...runs.map((r) => ({
      id: r.id, at: r.started_at || r.created_at, kind: "Run", Icon: IconShoe,
      title: `${exactMiles(r.distance_mi)} mi ${r.race_name || runLabel(r.run_type).toLowerCase()}`,
      lines: [`${formatPace(r.duration_sec / r.distance_mi)} /mi · ${minutes(r.duration_sec)}`, [r.avg_hr && `${r.avg_hr} bpm`, surfaceLabel(r.surface)].filter(Boolean).join(" · ")],
      open: () => onOpenRun(r),
    })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 29, display: "flex", alignItems: "flex-end", justifyContent: "center", background: "rgba(10,11,13,0.8)" }}>
      <div role="dialog" aria-modal="true" aria-label={dayLabel(date)} onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, maxHeight: "85dvh", overflowY: "auto", boxSizing: "border-box", padding: "12px 16px calc(20px + env(safe-area-inset-bottom, 0px))", borderTop: `1px solid ${T.line}`, borderRadius: "20px 20px 0 0", background: T.bg, color: T.text }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontFamily: "'Chakra Petch', sans-serif", fontSize: 20, fontWeight: 700 }}>{dayLabel(date, { weekday: "long", month: "short", day: "numeric" })}</h2>
          <button onClick={onClose} aria-label="Close" style={{ width: 44, height: 44, marginRight: -12, border: "none", background: "none", color: T.soft }}><IconX size={16} /></button>
        </div>
        {rows.map(({ id, kind, Icon, title, lines, open }) => (
          <button key={id} onClick={open} style={{ width: "100%", marginBottom: 8, padding: "12px 14px", display: "flex", alignItems: "center", gap: 14, border: `1px solid ${T.line}`, borderRadius: 12, background: T.surface, color: T.text, fontFamily: "inherit", textAlign: "left" }}>
            <Icon size={22} style={{ flexShrink: 0, color: T.accent }} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", fontSize: 12.5, color: T.soft }}>{kind}</span>
              <span style={{ display: "block", fontSize: 16, fontWeight: 600 }}>{title}</span>
              {lines.filter(Boolean).map((l) => <span key={l} style={{ display: "block", marginTop: 2, fontSize: 13.5, color: T.label }}>{l}</span>)}
            </span>
            <IconChevronRight size={16} style={{ color: T.soft }} />
          </button>
        ))}
      </div>
    </div>
  );
}
