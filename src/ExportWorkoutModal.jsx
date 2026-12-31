import { useState, useEffect, useMemo } from "react";
import ExportSheet from "./ExportSheet";
import { fetchRunDates, fetchWorkoutHistory } from "./lib/queries";
import { buildExportStats, autoTitle } from "./lib/exportStats";
import { getPrefs } from "./lib/prefs";
import { LAYOUTS, photoBoxFor } from "./exportLayouts";

const INCLUDE = [
  { key: "prs", pref: "showPRs", label: "Highlight PRs" },
  { key: "date", pref: "showDate", label: "Date" },
  { key: "volume", pref: "showVolume", label: "Volume" },
  { key: "duration", pref: "showDuration", label: "Duration" },
  { key: "bodyweight", pref: "showBodyweight", label: "Bodyweight" },
  { key: "warmups", pref: "showWarmups", label: "Warmups" },
];
const DEFAULT_OPTS = { showPRs: true, showDate: true, showVolume: true, showDuration: true, showBodyweight: false, showWarmups: false };

// Reusable "save workout as image" sheet, used from the post-workout
// summary and from a workout's History detail view. `data`:
// { workoutId, completedAt, dateLabel, unit, totalSets, totalVolume,
//   durationMin, bodyWeight?, photoUrl?, muscleMap?: {primary, secondary, nameMode},
//   exercises: [{ exerciseId, name, muscleGroup, sets: [{label, weight, reps, rir, isWarmup}] }] }
// Weights are display units. `history` (raw fetchWorkoutHistory rows) is
// optional; when absent it's fetched once so PRs, last-session deltas,
// month and streak stats can be computed (see lib/exportStats.js).
export default function ExportWorkoutModal({ data, onClose, userId, history: historyProp }) {
  const defaultTitle = useMemo(() => autoTitle(data.exercises), [data.exercises]);
  const [history, setHistory] = useState(historyProp || null);
  const [runDates, setRunDates] = useState([]); // runs count toward the streak
  useEffect(() => { if (userId) fetchRunDates(userId).then(setRunDates).catch(() => {}); }, [userId]);

  // History for PR/progress context. Fetched once if the caller didn't
  // pass it; the image renders immediately and PR highlights fill in
  // when this lands.
  useEffect(() => {
    if (historyProp || !userId) return;
    let cancelled = false;
    fetchWorkoutHistory(userId, null).then((h) => { if (!cancelled) setHistory(h || []); }).catch(() => { if (!cancelled) setHistory([]); });
    return () => { cancelled = true; };
  }, [historyProp, userId]);

  const stats = useMemo(() => (history ? buildExportStats({ data, history, runDates }) : null), [data, history, runDates]);

  // Layout keys from before 1.15 map to their closest new layout.
  const past = getPrefs().exportImagePrefs?.layout;
  const LEGACY = { card: "scoreboard", detailed: "log", story: data.photoUrl ? "overlay" : "poster" };
  return (
    <ExportSheet
      onClose={onClose}
      prefKey="exportImagePrefs"
      layouts={LAYOUTS}
      startLayout={LEGACY[past] || past || "scoreboard"}
      include={INCLUDE.filter((t) => t.key !== "bodyweight" || data.bodyWeight != null)}
      defaults={DEFAULT_OPTS}
      build={() => ({ d: data, st: stats })}
      titleFor={() => defaultTitle}
      dateLabel={data.dateLabel}
      photoUrl={data.photoUrl}
      photoBoxFor={photoBoxFor}
      lockedNote="Add a progress photo to unlock the photo layouts."
      note={(opts) => (opts.showPRs && history && stats && !stats.hasHistory ? "PRs show up once you have earlier workouts to beat." : null)}
    />
  );
}
