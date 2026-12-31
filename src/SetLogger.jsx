import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { muscleLabel, subscribeTaxonomy, getTaxonomyVersion, muscleOptionsForMode, optionForKey, expandSplit, isSplitActive, NON_TARGET_CATEGORIES } from "./lib/muscleTaxonomy";
import { flushSync } from "react-dom";
import { playRestTimerSound, triggerRestTimerVibration } from "./lib/restTimerCues";
import { useBackLayer } from "./lib/backNav";
import { scheduleRestPush, cancelRestPush, showRestingNotification, showRestDoneNotification, clearRestNotifications } from "./lib/restPush";
import BodyHeatmap from "./BodyHeatmap";
import BodyMap from "./BodyMap";
import Preferences from "./Preferences";
import { computeMuscleSetCounts, isWorkedExercise } from "./lib/volume";
import { computeDOTS, dotsBand } from "./lib/dots";
import { getPrefs, setPref, defaultWorkingSets } from "./lib/prefs";
import { saveSessionState, loadSessionState, clearSessionState } from "./lib/sessionState";
import { queueSetWrite, dropQueuedSet, shiftQueuedSets, flushPendingSets } from "./lib/setOutbox";
import { IDEOLOGIES } from "./lib/ideologies";
import { smoothedE1RM } from "./lib/programEngine";
import { bodyShare, nextSetTarget, pickLoad, repsAt } from "./lib/nextSet";
import { activeDeload, deloadReason, deloadSets, deloadTarget, endDeload, isDeloadSession, sessionsForTarget, startDeload } from "./lib/deload";
import { rangeForSet, isRangeChange, sanitizeScheme, resizeScheme, formatRange } from "./lib/repScheme";
import RepSchemeEditor from "./RepSchemeEditor";
import { GroupLiftRow, GroupLiftView } from "./GroupLift";
import { useGroupSession, joinGroupSession, leaveGroupSession, fetchGroupSessionForWorkout, fetchGroupSession, publishGroupLift, setGroupHostExercises, displayName } from "./lib/social";
import ExerciseThumb from "./ExerciseThumb";
import EditWorkoutCard from "./EditWorkoutCard";
import BackOffSheet from "./BackOffSheet";
import CustomExerciseModal from "./CustomExerciseModal";
import ExportWorkoutModal from "./ExportWorkoutModal";
import LoadingScreen, { InlineLoading } from "./LoadingSpinner";
import { IconX, IconCheck, IconStar, IconMenu, IconGear, IconBolt, IconSuperset, IconPencil, IconCamera, IconImage, IconTrash, IconBarbell, IconHome, IconDragHandle, IconChevronLeft, IconPlus } from "./Icons";
import { getSplits } from "./lib/splits";
import { triggerStravaCheck } from "./lib/strava";
import { subscribeBodyMapRegions, getBodyMapRegionVersion } from "./lib/bodyMapRegions";
import { toLocalDateStr } from "./lib/time";
import { toDisplay, toCanonical, roundDisplay, formatWeight, platesFor, plateByValue, BAR_PRESETS, BIG_PLATE, bigPlateAllowed, weightStepFor, isFineStep, FINE_WEIGHT_STEP, roundToStep, defaultPlateSides, defaultStartingWeight } from "./lib/weight";
import { warmupWeightFor, getWarmupPercents } from "./lib/warmup";
import {
  fetchExercises,
  normalizeExercise,
  createCustomExercise,
  uploadExerciseMedia,
  setWorkoutExerciseSuperset,
  fetchPerformedExerciseIds,
  fetchExerciseUsage,
  withPickerUsage,
  fetchFavoriteExerciseIds,
  setFavoriteExercise,
  fetchExercisePRBaselines,
  fetchDotsPercentile,
  fetchProfile,
  saveProfile,
  fetchStreak,
  hydrateExercise,
  startWorkout,
  addWorkoutExercise,
  removeWorkoutExercise,
  reorderWorkoutExercises,
  updateWorkoutExercisePlanned,
  updateWorkoutExerciseWarmupPlanned,
  setSetWarmup,
  logSet,
  deleteSet,
  updateSet,
  completeWorkout,
  discardWorkout,
  pauseWorkout,
  resumeWorkoutFromPause,
  saveExerciseDefaults,
  saveExerciseDeload,
  fetchAllMachineNames,
  saveWorkoutSummary,
  saveWorkoutAsTemplate,
  fetchTemplates,
  fetchTemplateExercises,
  ownsTemplate,
  setWorkoutExerciseRepScheme,
  uploadProgressPhoto,
} from "./lib/queries";

// ---------- Design tokens ----------
const T = themed({
  bg: "#121418",
  surface: "#1B1E23",
  surface2: "#24282E",
  line: "#2F343B",
  text: "#E6E3D9",
  dim: "#8F949C",
  accent: "#C4A35A",
  green: "#6A9E80",
  danger: "#D0614C",
  accentDeep: "#8A6F33",
  spruce: "#3F6E55",
});

// EQUIPMENT_LIST now lives in ./ExercisePicker (imported above), shared
// with the template builder's picker.

// Plate/bar constants now live in lib/weight.js so both lb and kg sets
// are available; availablePlates(unit, muscleGroup) below picks the
// right set and applies the big-plate (55 lb / 25 kg) scope preference.
const availablePlates = (unit, muscleGroup) => {
  const scope = getPrefs().plate55Scope;
  const big = BIG_PLATE[unit];
  return platesFor(unit).filter((p) => p.value !== big || bigPlateAllowed(scope, muscleGroup));
};


// Quick-select splits for the generator's target-muscle picker. Picking one
// sets the muscle selection to exactly that group; picking it again clears
// back to none.

function e1RM(weight, reps, rir) {
  const eff = reps + rir;
  if (eff <= 0 || weight <= 0) return 0;
  if (eff === 1) return weight;
  if (eff <= 6) return weight / (1.0278 - 0.0278 * eff);
  return weight * (1 + eff / 30);
}

// Always produces an ideology-adjusted target, with or without history.
// Falls back to treating the library's default weight as a Hypertrophy-effort
// performance at RIR 2, so every exercise responds to ideology switching.
//
// When `ex` came from an active Program (see newItem/resumeWorkout above),
// prescribedWeight/prescribedReps are already computed by the program
// engine and returned directly here, with the plain-language reason
// carried along for display -- the ideology math below never runs for
// that exercise. Every other exercise (no active program, or a program
// slot without a prescription for some reason) behaves exactly as before.
// todaysWorkingSets lets the target react to what's actually been logged
// THIS session (e.g. 140x10 @ RIR4 implies more in the tank than the
// target assumed) instead of only ever looking at last week's numbers
// until the next session. Once at least one working set is in, it takes
// priority over history — today's real performance is a better signal
// for what's next than a week-old data point.
// `range` is the rep range for the set about to be logged: the exercise's
// custom rep scheme entry for this set if it has one (lib/repScheme.js),
// otherwise the training-focus range. `setIdx` is that set's 0-based
// working-set index.
function targetFor(ex, setRange, unit, todaysWorkingSets = [], method = "rir_autoregulation", setIdx = 0, bodyWeight = 0) {
  if (ex.prescribedWeight != null && ex.prescribedReps != null) {
    return { weight: ex.prescribedWeight, reps: ex.prescribedReps, anchored: true, baseE1RM: null, source: null, reasonText: ex.progressionReason, fromProgram: true };
  }
  const step = exerciseStep(ex, unit, todaysWorkingSets);
  const body = bodyLoadOf(ex, todaysWorkingSets, bodyWeight);
  // The half step is only worth trying when it isn't already the step.
  const range = isFineStep(step, unit) ? setRange : { ...setRange, finer: FINE_WEIGHT_STEP[unit] };
  const backed = currentDeload(ex);
  if (backed) {
    const t = deloadTarget({ reason: backed.reason, e1rm: toDisplay(backed.e1rm, unit), weight: roundDisplay(toDisplay(backed.weight || 0, unit), unit) }, range, step);
    const base = { ...t, anchored: true, baseE1RM: null, source: null, fromToday: false, deload: backed.reason };
    // "Too heavy" is a normal hard session at a lower weight, so a missed
    // set still brings the next one down. The others hold steady.
    const out = backed.reason === "heavy" ? applyBackoffAdjustment(base, { ...ex, repScheme: null }, range, unit, todaysWorkingSets.filter((x) => x.weight <= t.weight), setIdx, step, body) : base;
    return { ...out, step };
  }
  const base = targetFromHistory(ex, range, unit, todaysWorkingSets, method, setIdx, step, body);
  const out = applyBackoffAdjustment(base, ex, range, unit, todaysWorkingSets, setIdx, step, body);
  return out ? { ...out, step, body } : out;
}

// Body weight this exercise moves on top of what's logged, in the display
// unit (lib/nextSet.js bodyShare). Someone who only ever does the lift with
// nothing added keeps it that way: no weight gets suggested out of nowhere.
function bodyLoadOf(ex, todaysWorkingSets, bodyWeight) {
  const share = bodyWeight > 0 ? bodyShare(ex.name) : 0;
  if (!share) return 0;
  const added = [...todaysWorkingSets, ...(ex.lastWeek || []), ...(ex.recentSets || [])].some((s) => Number(s.weight) > 0);
  return added || /weighted/i.test(ex.name) ? bodyWeight * share : 0;
}

// The back-off in force on this exercise right now, if any (lib/deload.js).
function currentDeload(ex) {
  return ex ? activeDeload(ex.deload, ex.lastWeek?.[0]?.completedAt) : null;
}

// Working sets to do today. Always use this instead of ex.planned when
// asking "is this exercise done": ex.planned stays at the full number so
// it's intact when the back-off ends.
function plannedOf(ex) {
  return ex ? deloadSets(ex.planned, currentDeload(ex)) : 0;
}

// Loading increment for this exercise: 5 lb / 2.5 kg by default, half
// that once any working weight logged for it today, last session, or in
// the trailing 30 days sits on the half-step grid (see weightStepFor).
function exerciseStep(ex, unit, todaysWorkingSets = []) {
  const weights = [
    ...todaysWorkingSets,
    ...(ex.lastWeek || []).filter((s) => !s.isWarmup),
    ...(ex.recentSets || []).filter((s) => !s.isWarmup),
  ].map((s) => Number(s.weight));
  return weightStepFor(unit, weights);
}

// Back-off / range-change sets (e.g. set 3 drops from 8-12 to 15-18):
// whatever the normal method suggests is capped by what today's most
// recent working set implies at the new rep target. That set already
// carries today's fatigue and form, so if you usually hit 80x10 but only
// got 80x6 today, the 15-18 set comes down to match instead of repeating
// last session's back-off weight. Only ever lowers the target, never
// raises it -- a strong day doesn't make a back-off set heavier than your
// normal progression would.
//
// Also fires when today's most recent working set fell short of the
// bottom of the range (e.g. 60x6 against 8-12): fatigue has caught up,
// so repeating the weight just repeats the miss. The cap brings the
// weight down to what that set says you can do for the target reps,
// putting the next set back inside the range. Applies under every
// target method, since double progression otherwise holds weight flat.
// Since v1.33.2 it also fires before a miss: when the last set was close
// to failure and normal fatigue would push this one under the range
// (lib/nextSet.js).
function applyBackoffAdjustment(base, ex, range, unit, todaysWorkingSets, setIdx, step, body = 0) {
  if (!base || todaysWorkingSets.length === 0) return base;
  const latest = todaysWorkingSets[todaysWorkingSets.length - 1];
  const rangeChange = isRangeChange(ex.repScheme, setIdx, range);
  const next = nextSetTarget(todaysWorkingSets, range, step, restSecondsOf(ex), body);
  if (!next) return base;
  const missedRange = latest.reps < range.low;
  const willMiss = repsAt(next.oneRM, base.weight + body) < range.low;
  if (!rangeChange && !missedRange && !willMiss) return base;
  if (next.weight >= base.weight) return { ...base, backoffChecked: true };
  return { ...base, weight: next.weight, reps: next.reps, light: next.light, half: next.half, next, backoff: { from: base.weight, source: latest, e1rm: Math.round(next.lastE1RM), reason: rangeChange ? "range" : missedRange ? "missed" : "fatigue" } };
}

function restSecondsOf(ex) {
  return ex.restSeconds || getPrefs().restSeconds;
}

// Groups ex.recentSets (trailing 30 days) back into sessions, newest
// first, in the shape smoothedE1RM() takes. Sessions with nothing to
// score (bodyweight-only sets, 0 reps) are dropped, not averaged in as
// zeros, which would halve the target for lifts sometimes done unloaded.
function recentSessionsOf(ex, body = 0) {
  const byDate = new Map();
  for (const s of ex.recentSets || []) {
    if (s.isWarmup || !s.completedAt || !(e1RM(s.weight + body, s.reps, s.rir) > 0)) continue;
    if (!byDate.has(s.completedAt)) byDate.set(s.completedAt, { completedAt: s.completedAt, sets: [] });
    byDate.get(s.completedAt).sets.push(s);
  }
  return [...byDate.values()].sort((a, b) => new Date(b.completedAt) - new Date(a.completedAt));
}

function targetFromHistory(ex, range, unit, todaysWorkingSets, method, setIdx, step, body = 0) {
  const max = (s) => e1RM(s.weight + body, s.reps, s.rir);
  const { low, high } = range;
  const hasScheme = Array.isArray(ex.repScheme) && ex.repScheme.length > 0;
  // Weighted average of the best set from each of the last 3 sessions
  // (50/30/20, newest first) within the trailing 30 days. Replaced "best
  // set in the last 30 days" in v1.32.0: a max only ever moves up, so a
  // lift that was slipping kept being prescribed at its peak, and a
  // deliberate drop in weight was undone the very next session. Averaging
  // still keeps one rough day from dragging the target down. Falls back
  // to lastWorkingSets when the window is empty.
  // Sessions done while deliberately backed off don't count.
  const recentSessions = sessionsForTarget(recentSessionsOf(ex, body), ex.deload);
  const lastWasBackedOff = isDeloadSession(ex.lastWeek[0]?.completedAt, ex.deload);
  const lastWorkingSets = lastWasBackedOff && recentSessions.length > 0
    ? [...recentSessions[0].sets].sort((a, b) => a.set_number - b.set_number)
    : ex.lastWeek.filter((s) => !s.isWarmup);

  // Last session's best set ended under the range with nothing left: the
  // same weight would just miss again, whatever the average or the usual
  // progression says. Start from what that set showed instead. One rough
  // day costs one lighter session, then the average takes over again.
  const missed = (s) => s && s.reps > 0 && s.reps + (s.rir ?? 0) < low && max(s) > 0;
  const fromMiss = (s, extra) => {
    const { weight, reps, light, half } = pickLoad(max(s), range, step, body);
    return { weight, reps, light, half, anchored: true, baseE1RM: Math.round(max(s)), source: s, fromToday: false, sessionsAveraged: 1, method, missedLast: true, ...extra };
  };
  const newest = recentSessions.length > 0 ? recentSessions[0].sets : lastWorkingSets;
  const newestBest = newest.reduce((b, s) => (!b || max(s) > max(b) ? s : b), null);
  const fresh = todaysWorkingSets.length === 0;

  // Double Progression: same weight session to session until the top of
  // the range is hit, then add one step and restart at the bottom. With a
  // rep scheme, each set is compared against the SAME set last session
  // (set 3 vs last session's set 3), since a 15-18 back-off and an 8-12
  // working set progress independently.
  if (method === "double_progression" && lastWorkingSets.length > 0) {
    const ref = hasScheme ? lastWorkingSets[setIdx] : null;
    if (hasScheme && missed(ref)) return fromMiss(ref);
    if (!hasScheme && missed(newestBest)) {
      if (fresh) return fromMiss(newestBest);
      // Already lifting today: hold today's weight, not last session's.
      const now = todaysWorkingSets[todaysWorkingSets.length - 1];
      if (max(now) > 0) return { weight: now.weight, reps: high, anchored: true, baseE1RM: Math.round(max(now)), source: now, fromToday: true, sessionsAveraged: 0, method, heldToday: true };
    }
    if (hasScheme && ref) {
      const hitTop = ref.reps >= high;
      const weight = hitTop ? roundToStep(ref.weight + step, step) : ref.weight;
      const reps = hitTop ? low : high;
      return { weight, reps, anchored: true, baseE1RM: Math.round(e1RM(weight + body, reps, ref.rir ?? 2)), source: ref, fromToday: false, method, perSet: true };
    }
    if (!hasScheme) {
      const lastSet = lastWorkingSets[lastWorkingSets.length - 1];
      const hitTop = lastWorkingSets.every((s) => s.reps >= high);
      const weight = hitTop ? roundToStep(lastSet.weight + step, step) : lastSet.weight;
      const reps = hitTop ? low : high;
      const baseE1RM = e1RM(weight + body, reps, lastSet.rir ?? 2);
      return { weight, reps, anchored: true, baseE1RM: Math.round(baseE1RM), source: lastSet, fromToday: false, method };
    }
    // Scheme set with no matching set last session: fall through to the
    // e1RM path below.
  }

  if (method === "rir_autoregulation") {
    const next = nextSetTarget(todaysWorkingSets, range, step, restSecondsOf(ex), body);
    if (next) return { weight: next.weight, reps: next.reps, light: next.light, half: next.half, anchored: true, baseE1RM: Math.round(next.oneRM), source: next.last, fromToday: true, sessionsAveraged: 0, method, next };
  }

  // Within today's session, RIR autoregulation follows the MOST RECENT
  // working set, not the best one: fatigue accumulates set to set, so
  // the last set is the best predictor of the next. Taking the best let
  // a strong first set (60x10 @ 0) keep the target pinned there even
  // after a 60x6 @ 0. Across sessions, the recent average is the anchor
  // and `source` is the newest session's best set, for the explanation.
  const useToday = method === "rir_autoregulation" && todaysWorkingSets.length > 0;
  const useRecent = !useToday && recentSessions.length > 0;
  const candidateSets = useToday
    ? [todaysWorkingSets[todaysWorkingSets.length - 1]]
    : useRecent ? recentSessions[0].sets : lastWorkingSets;
  const bestFromCandidates = candidateSets.reduce((m, s) => Math.max(m, max(s)), 0);
  let baseE1RM, anchored, source;
  if (bestFromCandidates > 0) {
    const bestSet = candidateSets.reduce((best, s) => (max(s) > max(best) ? s : best));
    baseE1RM = useRecent ? smoothedE1RM(recentSessions.map((x) => ({ ...x, sets: x.sets.map((s) => ({ ...s, weight: s.weight + body })) }))) : bestFromCandidates;
    anchored = true;
    source = bestSet;
  } else {
    const hypReps = Math.round((IDEOLOGIES.Hypertrophy.low + IDEOLOGIES.Hypertrophy.high) / 2);
    baseE1RM = e1RM(ex.targetWeight + body, hypReps, 2);
    anchored = false;
    source = { weight: ex.targetWeight, reps: hypReps, rir: 2 };
  }
  if (!(baseE1RM > 0)) return { weight: 0, reps: Math.round((low + high) / 2), anchored, baseE1RM: 0, source, fromToday: useToday, sessionsAveraged: 0, method };
  const { weight, reps, light, half } = pickLoad(baseE1RM, range, step, body);
  // Only when the average would send them back to the weight they missed.
  // It never raises a target, and changing focus isn't a miss: five hard
  // reps from strength work don't count against an 8-12 day.
  if (fresh && missed(newestBest) && weight >= newestBest.weight) {
    const lower = fromMiss(newestBest);
    if (lower.weight < weight) return lower;
  }
  return { weight, reps, light, half, anchored, baseE1RM: Math.round(baseE1RM), source, fromToday: useToday, sessionsAveraged: useRecent ? Math.min(3, recentSessions.length) : 0, method };
}

// `sides`: 2 when plates go on both ends, 1 for a T-bar, landmine or belt.
function greedyPerSide(total, bar, unit, muscleGroup, sides = 2) {
  let rem = (total - bar) / sides;
  if (rem < 0) return { stack: [], leftover: 0 };
  const stack = [];
  for (const p of availablePlates(unit, muscleGroup)) {
    while (rem >= p.value - 0.001) { stack.push(p.value); rem -= p.value; }
  }
  return { stack, leftover: rem };
}

// Machine details used to have their own notes box next to the exercise
// note (v1.33.0 made it one). Folds any machine notes already saved into
// the exercise note, labelled by machine, and drops the old field. Saving
// either one afterwards writes both, so nothing is lost or doubled.
function mergeNotes(savedSetup, savedNotes) {
  const setup = savedSetup ? { ...savedSetup } : {};
  let notes = savedNotes || "";
  const add = (text, label) => {
    const clean = (text || "").trim();
    if (!clean || notes.includes(clean)) return;
    notes = [notes, label ? `${label}: ${clean}` : clean].filter(Boolean).join("\n");
  };
  add(setup._machineNotes);
  delete setup._machineNotes;
  if (setup._machines) {
    setup._machines = Object.fromEntries(Object.entries(setup._machines).map(([name, fields]) => {
      const { _machineNotes, ...rest } = fields || {};
      add(_machineNotes, name);
      return [name, rest];
    }));
  }
  return { setup, notes };
}

// newItem builds a workout slot from a hydrated library exercise (already
// carrying lastWeek/sessions/savedNotes/savedSetup from hydrateExercise)
// plus the id of the workout_exercises row that was just created for it.
const newItem = (hydrated, dbId, planned = defaultWorkingSets(), plannedWarmup = 0) => ({
  ...hydrated,
  dbId,
  planned,
  plannedWarmup,
  ...mergeNotes(hydrated.savedSetup, hydrated.savedNotes),
  deload: hydrated.savedDeload || null,
  restSeconds: hydrated.savedRestSeconds || null, // null = use the global default
  warmupRestSeconds: hydrated.savedWarmupRestSeconds || null, // null = use the global warmup default
  // Sticky per-exercise focus override (exercise_defaults.ideology); null =
  // follow the global focus. Ignored if the saved name no longer exists.
  ideology: hydrated.savedIdeology && IDEOLOGIES[hydrated.savedIdeology] ? hydrated.savedIdeology : null,
  supersetGroup: null,
  // Per-set rep targets (lib/repScheme.js), or null to follow the
  // training focus range for every set.
  repScheme: null,
  // Set (from resumeWorkout's exerciseRows) only when this slot was
  // generated from an active Program -- prescribedWeight/prescribedReps
  // are the program engine's precomputed target, already unit-adjusted,
  // and progressionReason is the plain-language "why" shown next to it.
  // targetFor() below returns these directly when present, bypassing the
  // ideology-based math entirely for that exercise.
  prescribedWeight: null,
  prescribedReps: null,
  progressionReason: null,
});

// ---------- Reusable pieces (module scope so identity stays stable across renders) ----------

import ExercisePicker, { ExerciseRow, EQUIPMENT_LIST, exerciseMatchesOption, filterLibrary } from "./ExercisePicker";
import { themed, tc } from "./lib/theme";

import { BTN_TEXT, BTN_RADIUS, BTN_HERO } from "./lib/buttons";
// A left/right arrow selector standing in for a <select>, used anywhere
// someone steps through a short, ordered list of options.
function ArrowSelect({ options, value, onChange, renderLabel }) {
  const idx = options.indexOf(value);
  const go = (d) => {
    const n = idx + d;
    if (n >= 0 && n < options.length) onChange(options[n]);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 4, flex: 1, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 8, padding: "2px 4px" }}>
      <button type="button" onClick={() => go(-1)} disabled={idx <= 0} aria-label="Previous option" style={{ background: "none", border: "none", color: idx <= 0 ? tc("#3B4049") : T.dim, fontSize: 13, padding: "4px 4px", flexShrink: 0 }}>‹</button>
      <span style={{ color: T.text, fontSize: 12, textAlign: "center", flex: 1 }}>{renderLabel ? renderLabel(value) : value}</span>
      <button type="button" onClick={() => go(1)} disabled={idx >= options.length - 1} aria-label="Next option" style={{ background: "none", border: "none", color: idx >= options.length - 1 ? tc("#3B4049") : T.dim, fontSize: 13, padding: "4px 4px", flexShrink: 0 }}>›</button>
    </div>
  );
}

// Labels a sets array for display: warmup sets count independently as
// W1, W2… and the first working set restarts the count at 1 — based on
// each set's isWarmup flag, not physical position, so toggling a set's
// warmup status anywhere in the list renumbers everything correctly.
function setLabels(sets) {
  let working = 0;
  let warmup = 0;
  return (sets || []).map((s) => (s.isWarmup ? `W${++warmup}` : `${++working}`));
}



// Gap between set rows in the workout view's paired list.
const ROW_GAP = 6;
// Rows are sized so this many fill the screen exactly, whatever phone it
// is: 2 warmups + 4 working sets. More than that scrolls.
const ROWS_ON_SCREEN = 6;
const ROW_MIN = 44;
const ROW_MAX = 92;
// Rest timer / next exercise / finish all share one slot of this height,
// so the rows above never move.
const FOOTER_H = 40;


// Small colored (+/-) badge for the aggregate Volume/e1RM comparison at
// the bottom of the Today tile -- green for up, accent red for down,
// nothing at exactly even. Separate from the old per-row e1RM PR/volume
// badges (dropped in this round in favor of one aggregate comparison
// per stat rather than one on every row).
function diffLabel(diff) {
  const rounded = Math.round(diff);
  if (rounded === 0) return null;
  return (
    <span style={{ color: rounded > 0 ? T.green : T.accent, fontWeight: 700 }}>
      ({rounded > 0 ? "+" : ""}{rounded.toLocaleString()})
    </span>
  );
}

// Aggregate stats for a set list (Last Session's history, or Today's
// sets so far): total working volume and the best e1RM -- warmups
// excluded from both, same convention the rest of the app (bestE1RM,
// workoutDone, etc.) already uses for "real" session numbers.
// Lines today up against last session by kind: warmup 1 with warmup 1,
// working set 1 with working set 1. Never by position, or one extra warmup
// today pushes every working set onto the wrong partner. Rows are today's
// logged sets, then what's left of the plan (always at least the next
// one), then any further working sets done last time. `cutShort` leaves
// those last ones off.
function pairRows(sets, lastWeek, plannedWarmup, planned, cutShort) {
  const lastWarm = lastWeek.filter((s) => s.isWarmup);
  const lastWork = lastWeek.filter((s) => !s.isWarmup);
  const worked = sets.filter((s) => !s.isWarmup).length;
  // Same rule logSet uses to tag a new set as a warmup.
  const warmLeft = Math.max(0, plannedWarmup - sets.length);
  const workLeft = Math.max(warmLeft > 0 ? 0 : 1, planned - worked, cutShort ? 0 : lastWork.length - worked);
  const rows = [
    ...sets.map((s) => ({ today: s, isWarmup: !!s.isWarmup })),
    ...Array.from({ length: warmLeft }, () => ({ today: null, isWarmup: true })),
    ...Array.from({ length: workLeft }, () => ({ today: null, isWarmup: false })),
  ];
  const labels = setLabels(rows);
  let warm = 0;
  let work = 0;
  return rows.map((row, i) => ({ ...row, label: labels[i], last: (row.isWarmup ? lastWarm[warm++] : lastWork[work++]) || null }));
}

// Plain-language version of the fatigue step, for the target panel.
function fatigueNote(next) {
  if (!(next.drop > 0)) return "You had reps left, so nothing comes off for fatigue.";
  return `That set was at or near failure, so this expects about ${Math.max(1, Math.round(next.drop * 100))}% less this time, ${next.measured > 0 ? "blending how much you've dropped off today with the research" : "based on the research until you've logged more sets"}. In trained-to-failure sets, taking 5-10% off each set kept most sets at 8-12 reps. How we adjust that for your rest time and effort is our judgment.`;
}

function sessionStats(setsList) {
  const working = (setsList || []).filter((s) => !s.isWarmup);
  const totalVolume = Math.round(working.reduce((v, s) => v + s.weight * s.reps, 0));
  const bestE1RM = working.reduce((m, s) => Math.max(m, e1RM(s.weight, s.reps, s.rir)), 0);
  return { working, totalVolume, bestE1RM };
}

// Exercise title that never cuts off mid-word if it can help it (v1.14.1):
// starts at `max` px and steps the font down until the name fits in two
// lines; only if it still overflows at `min` does it clamp to two lines
// with an ellipsis (full name in the tooltip and the jump list). Refits
// when the text, the available width, or the web font changes.
function FitTitle({ text, max = 24, min = 15, lineHeight = 1.12, style }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      el.style.display = "block";
      el.style.webkitLineClamp = "unset";
      el.style.overflow = "visible";
      let size = max;
      for (;;) {
        el.style.fontSize = `${size}px`;
        if (el.scrollHeight <= Math.ceil(size * lineHeight * 2) + 1 || size <= min) break;
        size -= 1;
      }
      if (el.scrollHeight > Math.ceil(size * lineHeight * 2) + 1) {
        el.style.display = "-webkit-box";
        el.style.webkitBoxOrient = "vertical";
        el.style.webkitLineClamp = "2";
        el.style.overflow = "hidden";
      }
    };
    fit();
    let ro = null;
    if (typeof ResizeObserver !== "undefined" && el.parentElement) {
      let lastWidth = el.parentElement.clientWidth;
      ro = new ResizeObserver(() => {
        const w = el.parentElement ? el.parentElement.clientWidth : lastWidth;
        if (w !== lastWidth) { lastWidth = w; fit(); }
      });
      ro.observe(el.parentElement);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit).catch(() => {});
    return () => { if (ro) ro.disconnect(); };
  }, [text, max, min, lineHeight]);
  return (
    <div ref={ref} title={text} style={{ ...style, fontSize: max, lineHeight, overflowWrap: "anywhere" }}>
      {text}
    </div>
  );
}

// Paired set row (v1.13.9): last session's set N and today's set N on
// one row, read left to right as "then -> now". Replaces the two
// side-by-side tiles, which looked nearly identical and made it easy to
// read the wrong column at a glance. Three states:
//  - logged: today's set exists. Last time is small and dim on the left,
//    an arrow shows beat / matched / below (by e1RM), today's set is big
//    on the right. Tap to edit; the number badge toggles warmup.
//  - next: the slot for the set about to be logged. Dashed accent
//    border, and last time's weight goes bright, since that's the number
//    you glance at before loading. Tap anywhere to log.
//  - upcoming: last session had more sets than today has reached; shown
//    dim with an empty today side.
const PAIR_COLUMNS = (badge = 22) => `${badge}px minmax(0, 1fr) 14px minmax(0, 1.3fr)`;

function compareSets(today, last) {
  if (!today || !last || !!today.isWarmup !== !!last.isWarmup) return null;
  const d = Math.round(e1RM(today.weight, today.reps, today.rir)) - Math.round(e1RM(last.weight, last.reps, last.rir));
  if (d > 0) return { glyph: "↑", color: T.green, label: "Beat last time" };
  if (d < 0) return { glyph: "↓", color: tc("#D9894A"), label: "Below last time" };
  return { glyph: "=", color: T.dim, label: "Matched last time" };
}

// `h` is the row height for this screen (see rowH in SetLogger). Text
// grows with it, so a tall phone gets bigger numbers instead of blank
// space. `quiet` hides the beat/below arrow while backed off on purpose.
function PairedSetRow({ state, label, warmup, last, today, unit, h, quiet, onToggleWarmup, onRowTap, onLogNext }) {
  const isLogged = state === "logged";
  const isNext = state === "next";
  const cmp = isLogged && !quiet ? compareSets(today, last) : null;
  const k = Math.max(0, Math.min(1, (h - ROW_MIN) / (84 - ROW_MIN)));
  const grow = (from, to) => Math.round((from + (to - from) * k) * 2) / 2;
  const badge = grow(22, 28);
  const todayText = isLogged ? `${today.weight} ${unit} × ${today.reps}` : "";
  const badgeStyle = {
    width: badge, height: badge, borderRadius: 6, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, padding: 0, boxSizing: "border-box",
    fontSize: grow(11, 13.5), fontWeight: warmup ? 700 : 500,
    background: isNext ? "none" : warmup ? "rgba(217,137,74,0.18)" : T.surface,
    color: isNext ? T.accent : warmup ? tc("#D9894A") : T.dim,
    border: isNext ? `1px solid ${T.accent}` : "none",
  };
  const onClick = isLogged ? onRowTap : isNext ? onLogNext : undefined;
  return (
    <div
      onClick={onClick}
      role={onClick ? "button" : undefined}
      aria-label={isLogged ? `Set ${label}, ${todayText}. Tap to edit or delete` : isNext ? `Log set ${label}` : undefined}
      style={{
        display: "grid", gridTemplateColumns: PAIR_COLUMNS(badge), alignItems: "center", columnGap: 8,
        height: h, boxSizing: "border-box", flexShrink: 0, padding: "0 10px", borderRadius: 10,
        background: isLogged ? T.surface2 : "none",
        border: isNext ? `1px dashed ${T.accent}` : `1px solid ${isLogged ? T.line : "transparent"}`,
        cursor: onClick ? "pointer" : "default",
      }}
    >
      {isLogged ? (
        <button onClick={(e) => { e.stopPropagation(); onToggleWarmup(); }} aria-label={today.isWarmup ? "Unmark as warmup" : "Mark as warmup"} style={badgeStyle}>{label}</button>
      ) : (
        <div style={badgeStyle}>{label}</div>
      )}

      <div style={{ minWidth: 0, overflow: "hidden" }}>
        {last && (
          <>
            <div style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: isNext ? grow(17, 23) : grow(15, 20), fontWeight: isNext ? 700 : 500, color: isNext ? T.text : T.dim, whiteSpace: "nowrap", lineHeight: 1.1 }}>
              {last.weight} × {last.reps}
            </div>
            <div style={{ fontSize: grow(10.5, 13), color: T.dim, whiteSpace: "nowrap", lineHeight: 1.35 }}>RIR {last.rir ?? "?"}</div>
          </>
        )}
      </div>

      <div aria-label={cmp ? cmp.label : undefined} style={{ fontSize: 14, fontWeight: 700, color: cmp ? cmp.color : "transparent", textAlign: "center" }}>
        {cmp ? cmp.glyph : ""}
      </div>

      <div style={{ minWidth: 0, overflow: "hidden" }}>
        {isLogged ? (
          <>
            <div style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: todayText.length > 12 ? grow(18, 22) : grow(19, 26), fontWeight: 700, color: T.text, whiteSpace: "nowrap", lineHeight: 1.05 }}>{todayText}</div>
            <div style={{ fontSize: grow(10.5, 13), color: T.dim, whiteSpace: "nowrap", lineHeight: 1.35 }}>RIR {today.rir ?? "?"} · e1RM {Math.round(e1RM(today.weight, today.reps, today.rir))}</div>
          </>
        ) : isNext ? (
          <div style={{ fontSize: grow(13, 15.5), fontWeight: 600, color: T.accent, whiteSpace: "nowrap" }}>Tap to log</div>
        ) : null}
      </div>
    </div>
  );
}

// One line of text that never wraps or trails off in dots: shows the first
// of `options` that fits the space it has, ending with a short label that
// always does.
function FirstThatFits({ options, style }) {
  const ref = useRef(null);
  const [i, setI] = useState(0);
  const key = options.join("\u0000");
  useEffect(() => {
    const again = () => setI(0);
    again();
    window.addEventListener("resize", again);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(again).catch(() => {});
    return () => window.removeEventListener("resize", again);
  }, [key]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && i < options.length - 1 && el.scrollWidth > el.clientWidth + 0.5) setI(i + 1);
  });
  return <span ref={ref} style={{ minWidth: 0, overflow: "hidden", whiteSpace: "nowrap", ...style }}>{options[Math.min(i, options.length - 1)]}</span>;
}

// Press-and-hold confirm for destructive actions (Discard workout). A
// fill bar runs for `duration` ms while held; releasing, sliding off, or
// cancelling the pointer resets it. Space/Enter work the same way for
// keyboard users. Fires onConfirm once when the bar fills.
function HoldToConfirm({ label, onConfirm, duration = 1000, disabled }) {
  const [progress, setProgress] = useState(0);
  const rafRef = useRef(null);
  const startRef = useRef(null);
  const firedRef = useRef(false);
  function tick(now) {
    const p = Math.min(1, (now - startRef.current) / duration);
    setProgress(p);
    if (p >= 1) {
      rafRef.current = null;
      if (!firedRef.current) {
        firedRef.current = true;
        if (navigator.vibrate) { try { navigator.vibrate(40); } catch { /* unsupported */ } }
        onConfirm();
      }
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }
  function start(e) {
    if (disabled || rafRef.current) return;
    if (e && e.preventDefault) e.preventDefault();
    firedRef.current = false;
    startRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  }
  function stop() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (!firedRef.current) setProgress(0);
  }
  useEffect(() => () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); }, []);
  return (
    <button
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) start(e); }}
      onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") stop(); }}
      disabled={disabled}
      aria-label={`${label} (press and hold)`}
      style={{ position: "relative", width: "100%", overflow: "hidden", padding: "15px 0", border: `1px solid ${T.accent}`, background: "none", color: T.bg, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", ...BTN_TEXT, borderRadius: BTN_RADIUS }}
    >
      <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${progress * 100}%`, background: T.accent }} />
      <span style={{ position: "relative" }}>{label}</span>
    </button>
  );
}

export default function SetLogger({ user, onFinished, onGoHome, resumeWorkout, savedWorkout, startIntent }) {
  // The muscle taxonomy fetch (App.jsx) and this screen's own boot chain
  // both kick off at app start, and either can win the race -- someone
  // resuming a workout right after opening the app can easily start
  // logging before the real DB taxonomy has loaded. Every muscle-label
  // lookup below falls back to the static ALIASES table until then, and
  // with nothing forcing a re-render, an exercise using an admin-added
  // taxonomy entry that ALIASES doesn't know about would keep rendering
  // with the wrong (or unmapped) region on the live heatmap for the rest
  // of the session, even after the real data arrives. Subscribing here
  // (same pattern Home.jsx already uses) means once setMuscleTaxonomyCache
  // fires, this component re-renders and every muscleLabel/resolveRegions
  // call downstream recomputes against the correct data.
  const [taxonomyVersion, setTaxonomyVersion] = useState(getTaxonomyVersion);
  useEffect(() => subscribeTaxonomy(() => setTaxonomyVersion(getTaxonomyVersion())), []);
  // Same race, for the admin-editable body-map region correlation
  // (migration_070) the live in-workout heatmap's BodyMap.jsx also reads
  // synchronously via resolveRegions() -- see bodyMapRegions.js.
  const [bodyMapRegionVersion, setBodyMapRegionVersion] = useState(getBodyMapRegionVersion);
  useEffect(() => subscribeBodyMapRegions(() => setBodyMapRegionVersion(getBodyMapRegionVersion())), []);

  const [view, setView] = useState("workout");
  const [library, setLibrary] = useState([]);
  const [workoutId, setWorkoutId] = useState(null);
  const [booting, setBooting] = useState(true);
  // Home's Start Workout sheet (v1.14.0) picks how to start before this
  // screen opens: { kind: "scratch" | "template" | "templates" | "resume",
  // template? }. Applied once, right after boot, so the empty-workout
  // chooser is skipped. Without an intent (older entry points), the
  // chooser shows as before.
  const startIntentAppliedRef = useRef(false);
  const [bootError, setBootError] = useState(null);
  const [workout, setWorkout] = useState([]);
  const [exIdx, setExIdx] = useState(0);
  const [allSets, setAllSets] = useState([]);
  const [globalIdeology, setGlobalIdeology] = useState(() => getPrefs().trainingIdeology || "Hypertrophy");
  const [showMenu, setShowMenu] = useState(false);
  const [finishConfirm, setFinishConfirm] = useState(false);
  const [outlierReview, setOutlierReview] = useState(null); // null | array of flagged sets pending review
  const [showExportImage, setShowExportImage] = useState(false);
  // Stable completion timestamp for the export image's PR/streak context
  // (set once when the summary first renders).
  const summaryCompletedAtRef = useRef(null);
  const [cancelConfirm, setCancelConfirm] = useState(false);
  // True only when "manage" was entered via the empty-workout "Add exercises
  // manually" path -- i.e. nothing has been committed to yet, so the back
  // button there should offer to discard the whole workout instead of
  // dropping the user into the live logging screen (see manageFromScratch
  // usage below and handleManageBack).
  const [manageFromScratch, setManageFromScratch] = useState(false);
  const [discardNewWorkoutConfirm, setDiscardNewWorkoutConfirm] = useState(false);
  const [discardingNewWorkout, setDiscardingNewWorkout] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  // Explicit pause (distinct from just leaving the app, which keeps
  // ticking and relies on the app-level auto-resume). While paused, both
  // this timer and the rest timer are frozen and the workout is
  // "saved for later" — Home won't auto-force back into it, and the
  // empty-workout screen for a fresh workout can offer it back via
  // "Resume previous workout".
  const [isPaused, setIsPaused] = useState(false);
  const pauseStartedAtRef = useRef(null); // ms timestamp of the current pause, null when not paused
  const pausedTotalSecRef = useRef(0); // cumulative seconds from all *completed* pauses on this workout
  const [resumingSaved, setResumingSaved] = useState(false); // true while swapping the fresh empty workout for a saved one
  const [bodyWeightInput, setBodyWeightInput] = useState("");
  const [showCiPhoto, setShowCiPhoto] = useState(false); // check-in: photo row expanded
  const [showCiNotes, setShowCiNotes] = useState(false); // check-in: notes row expanded
  const [progressPhotoFile, setProgressPhotoFile] = useState(null);
  const [progressPhotoPreview, setProgressPhotoPreview] = useState(null);
  const [sessionNotesInput, setSessionNotesInput] = useState("");
  const [savingSummary, setSavingSummary] = useState(false);
  const [profile, setProfile] = useState(null);
  const [streakAfter, setStreakAfter] = useState(null);
  const [percentile, setPercentile] = useState(undefined); // undefined = not fetched yet, null = unavailable
  const [showIdeology, setShowIdeology] = useState(false);
  const [showTargetInfo, setShowTargetInfo] = useState(false);
  const [pickerFor, setPickerFor] = useState(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerMultiSelected, setPickerMultiSelected] = useState([]); // array of library items selected for batch-add
  // Guards addSelectedExercises/addExercise/replaceExercise against firing
  // more than once concurrently — each is a loop of real DB inserts, so a
  // double-fire (e.g. a tap landing right as the app loses/regains focus,
  // which some mobile browsers replay as a second click) previously ran
  // the whole insert loop twice more, tripling the exercises actually
  // added instead of just visually glitching. A ref (checked/set
  // synchronously before any await) rather than state alone, so a
  // same-tick re-entrant call can't slip through before a re-render
  // reflecting the state update has happened.
  const addingExercisesRef = useRef(false);
  const [addingExercises, setAddingExercises] = useState(false);
  const [showPickerFilters, setShowPickerFilters] = useState(false);
  const [muscleFilter, setMuscleFilter] = useState([]);
  function applyPickerSplit(splitName) {
    const mode = getPrefs().muscleNameMode;
    const group = expandSplit(splitName, mode);
    const isActive = isSplitActive(splitName, muscleFilter, mode);
    setMuscleFilter(isActive ? [] : group);
  }
  const [equipFilter, setEquipFilter] = useState([]);
  const [performedFilter, setPerformedFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [showCreateCustom, setShowCreateCustom] = useState(false);
  const [linkingFrom, setLinkingFrom] = useState(null);
  const [manageExpanded, setManageExpanded] = useState(null); // Edit Workout: which exercise card is open
  const [expandedSetsFor, setExpandedSetsFor] = useState(null); // exercise index whose logged sets are expanded for delete, in Edit Workout
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [showMachineSetup, setShowMachineSetup] = useState(false); // the combined "Setup and notes" panel
  const [showBackOff, setShowBackOff] = useState(false); // "Back off this exercise" sheet
  const [undoDelete, setUndoDelete] = useState(null); // { dbId, setIdx, before, label } for a few seconds after deleting a set
  const [listH, setListH] = useState(0); // height of the set list, so scrolling follows any change in it
  const [rowH, setRowH] = useState(60); // set row height, measured so ROWS_ON_SCREEN fill the list exactly
  const [knownMachineNames, setKnownMachineNames] = useState([]); // every machine name this user has ever used, any exercise -- for "previously used" suggestions
  const [addingMachine, setAddingMachine] = useState(false);
  const [newMachineName, setNewMachineName] = useState("");
  const [renamingMachine, setRenamingMachine] = useState(null); // machine name currently being renamed, or null
  const [renameDraft, setRenameDraft] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("");
  const [rir, setRir] = useState(null);
  // Which field (if any) the custom exact-entry keypad is open for, and
  // its in-progress typed value. Weight/Reps are readOnly inputs now --
  // tapping one opens this in-app keypad instead of the device keyboard,
  // which is what the stepper buttons were added for in the first place
  // (the OS keyboard was inconsistent across devices, iOS's Decimal Pad
  // has no Enter key at all, and every keyboard eats a big chunk of the
  // screen this list is trying to stay visible on).
  const [exactEntryField, setExactEntryField] = useState(null); // null | "weight" | "reps"
  const [exactEntryDraft, setExactEntryDraft] = useState("");
  // True from the moment the keypad opens until the first keypress: the
  // existing value is shown "selected" and the first digit replaces it
  // outright (same as tapping into a selected text field), instead of
  // appending to it. Backspace on a fresh entry clears the whole value.
  const [exactEntryFresh, setExactEntryFresh] = useState(false);
  const [highlightMissing, setHighlightMissing] = useState({ weight: false, reps: false, rir: false });
  const [showCalc, setShowCalc] = useState(false);
  const [loaded, setLoaded] = useState([]);
  // Per-exercise-slot (keyed by dbId) draft of whatever was typed into the
  // set-entry wizard but never logged — so backing out (Cancel, switching
  // exercises) doesn't silently throw away a half-typed weight/reps the
  // next time that exercise's wizard is reopened for the same upcoming set.
  const [drafts, setDrafts] = useState({});
  const [barMode, setBarMode] = useState(45); // starting weight for the plate calculator; per-exercise value rehydrated below, 45 lb / 20 kg when none saved
  // Plate calculator memory for this workout, keyed by exercise slot
  // (dbId): whether it was open on the last set and the plate stack it
  // showed. Reopening the wizard for the next set restores the open/closed
  // state, and the stack is reused as-is when it still adds up to the
  // weight being logged (so a hand-built arrangement survives set to set);
  // otherwise plates are re-derived from the weight. In-memory only --
  // a new workout starts fresh.
  const [plateMemory, setPlateMemory] = useState({});
  const [plateLeftover, setPlateLeftover] = useState(0); // per-side weight the current target can't be loaded with
  const [customBar, setCustomBar] = useState("");
  const [showBarInfo, setShowBarInfo] = useState(false);
  const [restLeft, setRestLeft] = useState(0);
  const [restOverSec, setRestOverSec] = useState(0);
  const [restEndsAt, setRestEndsAt] = useState(null); // timestamp (ms); source of truth for restLeft, persisted so a reload doesn't wipe the timer
  const [flash, setFlash] = useState(null);
  const [genMuscles, setGenMuscles] = useState([]);
  const [genPicks, setGenPicks] = useState([]);
  const [genSearch, setGenSearch] = useState("");
  const [genMuscleSearch, setGenMuscleSearch] = useState("");
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [templateSaved, setTemplateSaved] = useState(false);
  const [templateName, setTemplateName] = useState("");
  const [templateIncludeDetails, setTemplateIncludeDetails] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templates, setTemplates] = useState(null); // null = not loaded yet
  const [loadingTemplateId, setLoadingTemplateId] = useState(null);
  const [genIdeology, setGenIdeology] = useState("Hypertrophy");
  const [genSets, setGenSets] = useState(() => defaultWorkingSets());
  const [favoriteIds, setFavoriteIds] = useState(new Set());
  const [prResults, setPrResults] = useState({ weight: [], reps: [], volume: [] });
  const [expandedPR, setExpandedPR] = useState(null);
  const [summaryOpenEx, setSummaryOpenEx] = useState(() => new Set()); // summary: which exercise cards show their sets
  // Local mirrors of the two prefs the Workout Menu's quick-setting tiles
  // expose, so tapping one repaints immediately (the rest of the app
  // reads getPrefs().units etc fresh each render off of whatever state
  // change triggered it -- these tiles are that trigger).
  const [showJump, setShowJump] = useState(false); // exercise jump list (tap the title or progress bar)
  const [showTrainingPrefs, setShowTrainingPrefs] = useState(false); // workout menu's Training preferences shortcut is open
  const trainingPrefsIdeologyRef = useRef(null); // default focus when the shortcut opened, to tell whether it changed
  const [showMenuHeatmap, setShowMenuHeatmap] = useState(false); // workout menu's muscle map expanded from its thumbnail
  const [menuHeatmapMode, setMenuHeatmapMode] = useState("done"); // "done" (logged so far) | "plan" (if every planned set is done)
  const pendingCustomPick = useRef(null);
  const rowRefs = useRef([]);
  const dragOverRef = useRef(null);
  const weightRef = useRef(null);
  const repsRef = useRef(null);
  // onFocus-only select() looks right but doesn't survive a tap/click:
  // focus fires first (selecting the text), then the browser's default
  // mouseup handler fires right after and repositions the caret to the
  // click point, silently undoing the selection. Keyboard/tab focus
  // never hits this since there's no mouseup involved, which is why it
  // can look fine in a quick manual check. Fix: remember whether the
  // field was already focused before this mousedown, and only on the
  // click that actually causes the focus, preventDefault the mouseup so
  // the selection sticks -- a second click while already focused still
  // repositions the cursor normally instead of re-selecting everything.
  const justFocusedRef = useRef(false);
  function selectAllOnTap(e) {
    justFocusedRef.current = document.activeElement !== e.currentTarget;
  }
  function keepSelection(e) {
    if (justFocusedRef.current) e.preventDefault();
  }
  const touch = useRef(null);
  const startTime = useRef(Date.now());
  const todayRowsRef = useRef(null);
  const undoTimerRef = useRef(null);
  const workoutRef = useRef([]);
  const exDoneRef = useRef(false); // planned sets finished on this exercise
  workoutRef.current = workout;
  const scrollSyncingRef = useRef(false);

  const restCompletedForRef = useRef(null);
  const restTotalRef = useRef(0); // full length of the current rest (ms), so the pill can drain proportionally
  const restPushIdRef = useRef(null); // QStash message id of the scheduled end-of-rest push, if any
  const restNoticeRef = useRef({ title: "Rest's up", body: "" }); // text for the end-of-rest alert // which restEndsAt value has already fired its completion cue, so it only fires once per timer

  // Rest notifications (lib/restPush.js): whenever the rest timer starts,
  // changes (+15s, skip) or pauses, drop any scheduled push and, if a rest
  // is now running, post the silent "Resting until" notification and
  // schedule the end-of-rest push for the new end time.
  useEffect(() => {
    if (!getPrefs().restTimerNotificationEnabled) return;
    const prevId = restPushIdRef.current;
    restPushIdRef.current = null;
    if (prevId) cancelRestPush(prevId);
    const running = restEndsAt && !isPaused && restEndsAt - Date.now() > 3000;
    if (!running) { if (!restEndsAt) clearRestNotifications(); return; }
    let cancelled = false;
    const notice = restNoticeRef.current;
    showRestingNotification({ endsAt: restEndsAt, body: notice.body });
    scheduleRestPush({ endsAt: restEndsAt, title: notice.title, body: notice.body }).then((id) => {
      if (cancelled) { if (id) cancelRestPush(id); return; }
      restPushIdRef.current = id;
    });
    return () => { cancelled = true; };
  }, [restEndsAt, isPaused]);

  useEffect(() => {
    if (!restEndsAt) { setRestLeft(0); setRestOverSec(0); return; }
    if (isPaused) return; // frozen — restEndsAt gets shifted forward on resume instead of ticking through the pause
    const tick = () => {
      const diff = Math.round((restEndsAt - Date.now()) / 1000);
      if (diff > 0) { setRestLeft(diff); setRestOverSec(0); }
      else {
        setRestLeft(0); setRestOverSec(-diff);
        if (restCompletedForRef.current !== restEndsAt) {
          restCompletedForRef.current = restEndsAt;
          // Only cue for a timer that just finished, not one restored
          // from a session snapshot that ended minutes ago while the
          // app was backgrounded or reloaded -- nobody wants a buzz for
          // a rest period that's long since over.
          if (-diff < 5) {
            const prefs = getPrefs();
            if (prefs.restTimerSoundEnabled) playRestTimerSound(prefs.restTimerSound, prefs.restTimerVolume);
            if (prefs.restTimerVibrationEnabled) triggerRestTimerVibration(prefs.restTimerVibration);
            // A scheduled server push already covers the alert (and
            // replaces the "resting" notification); only post locally
            // when no push is in flight.
            if (prefs.restTimerNotificationEnabled && !restPushIdRef.current) showRestDoneNotification(restNoticeRef.current);
          }
        }
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [restEndsAt, isPaused]);

  // Persist a full "where was I" snapshot on every relevant change — not
  // just which exercise, but which sub-screen or tool was open: the set
  // logger (and its in-progress weight/reps/rir draft), the plate
  // calculator, the exercise picker (with its filters), machine setup,
  // the workout menu, etc. Closing the app, backgrounding it, or a plain
  // refresh should drop someone back on EXACTLY what they were looking
  // at, not just the right exercise index.
  useEffect(() => {
    // Guard on `booting` too, not just `workoutId`: on a resumed workout,
    // workoutId is set (via setWorkoutId) several state updates before the
    // saved exIdx/view/etc are applied, since the boot effect awaits
    // hydrateExercise per row in between. Without this guard, React can
    // render in that in-between window with exIdx still at its useState(0)
    // default, and this effect fires and overwrites the just-loaded saved
    // session state with exIdx: 0 before it's ever read back — which is
    // why resuming always landed on the first exercise instead of wherever
    // the workout was actually left off.
    if (!workoutId || booting) return;
    saveSessionState(workoutId, {
      view, exIdx, showCalc, showMenu,
      wizardOpen, editIndex, weight, reps, rir,
      pickerFor, pickerSearch, showPickerFilters, muscleFilter, equipFilter, performedFilter, sourceFilter,
      showMachineSetup, showIdeology, showTargetInfo,
      restEndsAt, drafts,
    });
  }, [
    workoutId, booting, view, exIdx, showCalc, showMenu,
    wizardOpen, editIndex, weight, reps, rir,
    pickerFor, pickerSearch, showPickerFilters, muscleFilter, equipFilter, performedFilter, sourceFilter,
    showMachineSetup, showIdeology, showTargetInfo,
    restEndsAt, drafts,
  ]);

  // Extra safety net beyond the effect above: force an immediate flush on
  // every plausible "about to lose the page" signal, rather than trusting
  // that the reactive effect already committed. Also flushes on a plain
  // interval as a last-resort backstop — belt and suspenders, since this
  // is the one thing that must never silently fail to persist.
  useEffect(() => {
    if (!workoutId || booting) return;
    const flush = () => {
      saveSessionState(workoutId, {
        view, exIdx, showCalc, showMenu,
        wizardOpen, editIndex, weight, reps, rir,
        pickerFor, pickerSearch, showPickerFilters, muscleFilter, equipFilter, performedFilter, sourceFilter,
        showMachineSetup, showIdeology, showTargetInfo,
        restEndsAt, drafts,
      });
    };
    flush();
    const intervalId = setInterval(flush, 1000);
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    window.addEventListener("blur", flush);
    return () => {
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", flush);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("blur", flush);
    };
  }, [
    workoutId, booting, view, exIdx, showCalc, showMenu,
    wizardOpen, editIndex, weight, reps, rir,
    pickerFor, pickerSearch, showPickerFilters, muscleFilter, equipFilter, performedFilter, sourceFilter,
    showMachineSetup, showIdeology, showTargetInfo,
    restEndsAt, drafts,
  ]);

  // Overall workout timer, shown in the menu. Ticks from when this
  // workout was started, shifted forward by any time spent paused so
  // paused stretches never count toward it. Frozen entirely while
  // isPaused (the interval just isn't running), so the displayed value
  // holds steady at whatever it was the moment Pause was tapped.
  useEffect(() => {
    if (isPaused) return;
    const id = setInterval(() => setElapsedSec(Math.floor((Date.now() - startTime.current) / 1000)), 1000);
    return () => clearInterval(id);
  }, [isPaused]);

  // Boots the session: loads the exercise library, then either resumes an
  // in-progress workout passed in from App (so leaving the browser
  // mid-workout never loses anything) or opens a fresh blank one. No
  // exercises are pre-added on a fresh start — the person picks via the
  // generator or "Add exercises manually" from the empty state.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const lib = await fetchExercises();
        if (cancelled) return;
        const [usage, favIds] = await Promise.all([fetchExerciseUsage(user.id), fetchFavoriteExerciseIds(user.id)]);
        if (cancelled) return;
        setLibrary(withPickerUsage(lib, usage, favIds));
        setFavoriteIds(favIds);

        if (resumeWorkout) {
          const items = [];
          const setsArr = [];
          for (const row of resumeWorkout.exerciseRows) {
            const hydrated = await hydrateExercise(user.id, row.exercise);
            if (cancelled) return;
            const item = newItem(hydrated, row.weId, row.plannedSets, row.plannedWarmupSets || 0);
            item.supersetGroup = row.supersetGroup ?? null;
        item.repScheme = row.repScheme ?? null;
            item.repScheme = row.repScheme ?? null;
            item.prescribedWeight = row.prescribedWeight ?? null;
            item.prescribedReps = row.prescribedReps ?? null;
            item.progressionReason = row.progressionReason ?? null;
            items.push(item);
            setsArr.push(row.sets);
          }
          const saved = loadSessionState(resumeWorkout.id);

          // Everything from here down is applied together, with no
          // await in between, so there's never a render where workoutId
          // is set but exIdx/view/etc still sit at their useState
          // defaults. Splitting these across an await was what let the
          // persist effect fire mid-restore and overwrite the very
          // session snapshot being read, which is why resuming always
          // landed back on the first exercise.
          setWorkoutId(resumeWorkout.id);
          setGlobalIdeology(resumeWorkout.ideology);
          pausedTotalSecRef.current = resumeWorkout.pausedTotalSec || 0;
          if (resumeWorkout.startedAt) startTime.current = new Date(resumeWorkout.startedAt).getTime() + pausedTotalSecRef.current * 1000;
          if (resumeWorkout.isPaused) {
            setIsPaused(true);
            pauseStartedAtRef.current = resumeWorkout.pausedAt ? new Date(resumeWorkout.pausedAt).getTime() : Date.now();
            setElapsedSec(Math.max(0, Math.floor((pauseStartedAtRef.current - startTime.current) / 1000)));
          }
          setWorkout(items);
          setAllSets(setsArr);

          // Restore whichever screen, exercise, and tool were active before
          // the app was closed/backgrounded/reloaded — the set logger with
          // its draft set, the plate calculator, the exercise picker and
          // its filters, machine setup, the workout menu, all of it.
          if (saved) {
            if (typeof saved.exIdx === "number" && saved.exIdx < items.length) setExIdx(saved.exIdx);
            if (saved.view) setView(saved.view);
            if (saved.showCalc) setShowCalc(true);
            // Deliberately NOT restoring saved.showMenu: the workout menu is a
            // transient overlay, not workout progress. Someone who checked the
            // menu right before backgrounding the app (a very common last
            // action) should still land back on their current exercise when
            // they resume, not on the overlay they happened to leave open.
            if (saved.drafts && typeof saved.drafts === "object") setDrafts(saved.drafts);
            if (saved.wizardOpen) {
              setWizardOpen(true);
              setEditIndex(typeof saved.editIndex === "number" ? saved.editIndex : null);
              setWeight(saved.weight || "");
              setReps(saved.reps || "");
              setRir(saved.rir ?? null);
            }
            if (saved.pickerFor != null) {
              setPickerFor(saved.pickerFor);
              setPickerSearch(saved.pickerSearch || "");
              setShowPickerFilters(!!saved.showPickerFilters);
              setMuscleFilter(saved.muscleFilter || []);
              setEquipFilter(saved.equipFilter || []);
              setPerformedFilter(saved.performedFilter || "all");
              setSourceFilter(saved.sourceFilter || "all");
            }
            if (saved.showMachineSetup) setShowMachineSetup(true);
            if (saved.showIdeology) setShowIdeology(true);
            if (saved.showTargetInfo) setShowTargetInfo(true);
            if (saved.restEndsAt && saved.restEndsAt > Date.now()) { restTotalRef.current = saved.restEndsAt - Date.now(); setRestEndsAt(saved.restEndsAt); }
          }
        } else {
          const newWorkoutId = await startWorkout(user.id, globalIdeology);
          if (cancelled) return;
          setWorkoutId(newWorkoutId);
        }

        fetchProfile(user.id).then((p) => { if (!cancelled) setProfile(p); }).catch(() => {});
      } catch (err) {
        if (!cancelled) setBootError(err.message || "Failed to load your workout.");
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => { cancelled = true; };
    // Depend on the id, not the user object — Supabase gives back a new
    // user object on every token refresh (including silent background
    // ones), and this whole resume sequence re-running on each refresh
    // was both wasteful and, if any request in it stalled, another way
    // to get stuck on the boot screen after leaving and reentering.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);



  // Sizes the set rows so ROWS_ON_SCREEN of them fill the list exactly on
  // this phone. Skipped while a header panel is open: that squeezes the
  // list for a moment and the rows shouldn't shrink and grow with it.
  const headerPanelOpen = showTargetInfo || showIdeology || showMachineSetup;
  useLayoutEffect(() => {
    const el = todayRowsRef.current;
    if (!el || headerPanelOpen) return;
    const measure = () => {
      const h = el.clientHeight;
      if (h <= 0) return;
      setListH(h);
      setRowH(Math.max(ROW_MIN, Math.min(ROW_MAX, Math.floor((h - ROW_GAP * (ROWS_ON_SCREEN - 1)) / ROWS_ON_SCREEN))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [exIdx, view, booting, wizardOpen, headerPanelOpen, workout.length]);
  // Keeps the row you're about to log in view once there are more than fit.
  const setsHere = (allSets[exIdx] || []).length;
  useEffect(() => {
    const el = todayRowsRef.current;
    if (!el || wizardOpen || setsHere < ROWS_ON_SCREEN || exDoneRef.current) return;
    el.scrollTop = (setsHere + 1) * (rowH + ROW_GAP) - ROW_GAP - el.clientHeight;
  }, [setsHere, wizardOpen, exIdx, rowH, listH]);

  // Back gesture inside the workout (v1.14.3): closes the top-most layer
  // in the same order the UI stacks them -- keypad, Training
  // preferences, jump list, menu, set entry, then sub-screens (Edit
  // Workout, templates, generator). With nothing open, App's layer takes
  // over and goes Home. Summary and check-in aren't layers: back there
  // goes Home, the workout is already saved.
  const subView = view === "manage" || view === "templates" || view === "generator";
  const backDepth = (exactEntryField ? 1 : 0) + (showBackOff ? 1 : 0) + (showTrainingPrefs ? 1 : 0) + (showJump ? 1 : 0) + (showMenu ? 1 : 0) + (wizardOpen ? 1 : 0) + (subView ? 1 : 0);
  useBackLayer(backDepth, () => {
    if (exactEntryField) { setExactEntryField(null); return; }
    if (showBackOff) { setShowBackOff(false); return; }
    if (showTrainingPrefs) { setShowTrainingPrefs(false); return; }
    if (showJump) { setShowJump(false); return; }
    if (showMenu) { setShowMenu(false); setFinishConfirm(false); setCancelConfirm(false); setShowMenuHeatmap(false); return; }
    if (wizardOpen) { stashDraft(); setWizardOpen(false); setShowCalc(false); setEditIndex(null); return; }
    if (view === "manage") { handleManageBack(); return; }
    if (subView) setView("workout");
  }, 10);

  const ex = workout[exIdx] || null;
  const unit = getPrefs().units;
  // Component-level, so every top-level usage below (the live-heatmap
  // volume calc in particular) has something to read. This was missing
  // entirely — the only two `muscleNameMode` declarations in this file
  // live inside the sibling ExercisePicker component and inside the
  // generator view's own if-block, neither of which is in scope here,
  // which is what threw "muscleNameMode is not defined" on every render.
  const muscleNameMode = getPrefs().muscleNameMode;
  const sets = allSets[exIdx] || [];

  // ── Group workout (v1.17.0) ───────────────────────────────────────
  // A workout belongs to at most one live group session. It comes from
  // the start intent (host or invite) or, on resume/reload, from the
  // member row that links this workout to the session.
  const [groupSessionId, setGroupSessionId] = useState(null);
  const [groupViewFor, setGroupViewFor] = useState(null); // exercise id the comparison view opened on
  const group = useGroupSession(groupSessionId);
  const groupLinkedForRef = useRef(null);
  useEffect(() => {
    if (booting || !workoutId || groupLinkedForRef.current === workoutId) return;
    groupLinkedForRef.current = workoutId;
    const fromIntent = startIntent && startIntent.groupSessionId && !resumeWorkout ? startIntent.groupSessionId : null;
    if (fromIntent) {
      setGroupSessionId(fromIntent);
      joinGroupSession(fromIntent, workoutId).catch((err) => note(`Couldn't join the group: ${err.message}`));
    } else {
      fetchGroupSessionForWorkout(workoutId).then((sid) => { if (sid) setGroupSessionId(sid); }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booting, workoutId]);

  // My sets as group snapshots, keyed by exercise id, canonical lb.
  // Repeated slots of the same exercise are merged in workout order.
  function buildMyGroupLifts() {
    const out = {};
    workout.forEach((w, i) => {
      const list = (allSets[i] || []).map((x) => ({ w: toCanonical(x.weight, unit), r: x.reps, rir: x.rir ?? 0, warm: !!x.isWarmup }));
      if (list.length || !out[w.id]) out[w.id] = [...(out[w.id] || []), ...list];
    });
    return out;
  }
  const myGroupLifts = groupSessionId ? buildMyGroupLifts() : {};

  // Publishes whatever changed (logs, edits, deletes, warmup toggles) as
  // one upsert per exercise. Anything that fails to send is retried on the
  // next change or when the connection comes back.
  const publishedRef = useRef({});
  const [publishTick, setPublishTick] = useState(0);
  useEffect(() => {
    function onOnline() { publishedRef.current = {}; setPublishTick((t) => t + 1); }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);
  useEffect(() => {
    if (!groupSessionId) return;
    const t = setTimeout(() => {
      for (const [exId, list] of Object.entries(myGroupLifts)) {
        const key = JSON.stringify(list);
        if (publishedRef.current[exId] === key) continue;
        if (list.length === 0 && publishedRef.current[exId] === undefined) continue;
        publishedRef.current[exId] = key;
        publishGroupLift(groupSessionId, user.id, exId, list).catch(() => { delete publishedRef.current[exId]; });
      }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupSessionId, allSets, workout, publishTick]);

  function leaveGroup(status = "declined") {
    const sid = groupSessionId;
    setGroupViewFor(null);
    setGroupSessionId(null);
    publishedRef.current = {};
    if (sid) leaveGroupSession(sid, status).catch(() => {});
  }

  // ── Host-led exercise sync (v1.20.0) ──────────────────────────────
  // The host publishes their exercise list; everyone else gets any
  // exercise the host adds appended to their own workout. Each host
  // exercise is only handled once (remembered per session in
  // localStorage), so something a member removes doesn't come back, and
  // members' own additions are never touched. Waits for a lobby plan to
  // finish loading so plan exercises aren't added twice.
  const [groupPlanReady, setGroupPlanReady] = useState(() => !(startIntent && startIntent.kind === "group" && !resumeWorkout));
  const isGroupHost = !!group.session && group.session.host_id === user.id;
  const groupLive = !!group.session && group.session.status === "active";

  const hostPublishedRef = useRef(null);
  useEffect(() => {
    if (!groupSessionId || !isGroupHost || !groupLive || !groupPlanReady) return;
    const seen = new Set();
    const list = [];
    for (const w of workout) {
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      list.push({ exercise_id: w.id, planned_sets: w.planned || defaultWorkingSets(), planned_warmup_sets: w.plannedWarmup || 0 });
    }
    const key = JSON.stringify(list);
    if (hostPublishedRef.current === key) return;
    const t = setTimeout(() => {
      hostPublishedRef.current = key;
      setGroupHostExercises(groupSessionId, list).catch(() => { hostPublishedRef.current = null; });
    }, 500);
    return () => clearTimeout(t);
  }, [groupSessionId, isGroupHost, groupLive, groupPlanReady, workout]);

  const syncKey = groupSessionId ? `deltalog.groupSynced.${groupSessionId}` : null;
  const syncedRef = useRef({ key: null, ids: new Set() });
  const syncingRef = useRef(false);
  const workoutLenRef = useRef(0);
  workoutLenRef.current = workout.length;
  useEffect(() => {
    if (!groupSessionId || isGroupHost || !groupLive || !groupPlanReady || booting || !workoutId || library.length === 0) return;
    if (syncedRef.current.key !== syncKey) {
      let ids = [];
      try { ids = JSON.parse(localStorage.getItem(syncKey) || "[]"); } catch { /* storage unavailable */ }
      syncedRef.current = { key: syncKey, ids: new Set(ids) };
    }
    if (syncingRef.current) return;
    const hostList = Array.isArray(group.session.host_exercises) ? group.session.host_exercises : [];
    const mine = new Set(workout.map((w) => w.id));
    const fresh = hostList.filter((h) => h && h.exercise_id && !syncedRef.current.ids.has(h.exercise_id));
    if (fresh.length === 0) return;
    syncingRef.current = true;
    (async () => {
      const host = group.members.find((m) => m.is_host);
      const hostName = host ? (host.first_name || displayName(host)) : "The host";
      const added = [];
      for (const h of fresh) {
        syncedRef.current.ids.add(h.exercise_id);
        if (mine.has(h.exercise_id)) continue;
        const libItem = library.find((l) => l.id === h.exercise_id);
        if (!libItem) continue; // a custom exercise only the host has
        try {
          const planned = h.planned_sets || defaultWorkingSets();
          const warm = h.planned_warmup_sets || 0;
          const dbId = await addWorkoutExercise(workoutId, libItem.id, workoutLenRef.current, planned, "", null, warm);
          const hydrated = await hydrateExercise(user.id, libItem);
          const item = newItem(hydrated, dbId, planned, warm);
          workoutLenRef.current += 1;
          setWorkout((prev) => [...prev, item]);
          setAllSets((prev) => [...prev, []]);
          added.push(libItem.name);
        } catch { /* skip; the host can add it again */ }
      }
      try { localStorage.setItem(syncKey, JSON.stringify([...syncedRef.current.ids])); } catch { /* ignore */ }
      if (added.length === 1) note(`${hostName} added ${added[0]}`);
      else if (added.length > 1) note(`${hostName} added ${added.length} exercises`);
      syncingRef.current = false;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupSessionId, isGroupHost, groupLive, groupPlanReady, booting, workoutId, library, group.session?.host_exercises]);
  const lastWeek = ex ? ex.lastWeek : [];
  const planned = plannedOf(ex);
  const backedOff = currentDeload(ex);
  const effIdeology = ex && ex.ideology ? ex.ideology : globalIdeology;
  const ideo = IDEOLOGIES[effIdeology];
  const barWeight = barMode === "custom" ? parseFloat(customBar) || 0 : barMode;
  const setNum = sets.filter((s) => !s.isWarmup).length + 1;
  const hasScheme = !!(ex && Array.isArray(ex.repScheme) && ex.repScheme.length > 0);
  const setRange = ex ? rangeForSet(ex.repScheme, setNum - 1, ideo) : ideo;
  // Last logged body weight in the unit on screen. Dips and pull-ups need it.
  const bodyWeightNow = profile?.weight ? toDisplay(toCanonical(Number(profile.weight), profile.weight_unit || unit), unit) : 0;
  const target = ex ? targetFor(ex, setRange, unit, sets.filter((s) => !s.isWarmup), getPrefs().targetCalcMethod, setNum - 1, bodyWeightNow) : null;
  // How the target explanation refers to the range it scaled to.
  const rangeLabel = hasScheme ? `set ${setNum}'s ${formatRange(setRange)} rep target` : `${effIdeology}'s ${ideo.low}-${ideo.high} rep range`;
  const lastLogged = sets[sets.length - 1];
  const stackSum = loaded.reduce((a, b) => a + b, 0);
  // Plates on both sides or one, saved with the exercise.
  const plateSides = ex ? Number(ex.setup?._plateSides) || defaultPlateSides(ex.name) : 2;
  const exDone = ex ? sets.filter((s) => !s.isWarmup).length >= planned : false;
  exDoneRef.current = exDone;
  const workoutDone = workout.length > 0 && allSets.every((s, i) => s.filter((x) => !x.isWarmup).length >= plannedOf(workout[i]));
  // Single source of truth for "the next set to be logged is a warmup"
  // -- same rule logSet uses to flag isWarmup (sets.length < plannedWarmup),
  // computed once here so the Target header display and openWizard's
  // prefill (below) never disagree about which set is coming up next.
  const nextWarmupIndex = ex && sets.length < (ex.plannedWarmup || 0) ? sets.length : null;
  const nextWarmupWeight = ex && nextWarmupIndex != null && target
    ? warmupWeightFor(target.weight, ex.plannedWarmup, nextWarmupIndex, unit, getPrefs().warmupPercentSchemes, target.step)
    : null;

  const note = (msg, type = "e1rm", ms = 4000) => { setFlash({ type, msg }); setTimeout(() => setFlash(null), ms); };

  // Freezes the workout timer and rest timer where they stand, and
  // stamps paused_at in the DB so the pause survives a reload. Doesn't
  // navigate anywhere by itself — "Save for later" (below) is pause +
  // going home; a bare "Pause" just freezes in place so you can step
  // away mid-set without the timers running.
  function handlePause() {
    if (isPaused || !workoutId) return;
    pauseStartedAtRef.current = Date.now();
    setIsPaused(true);
    pauseWorkout(workoutId).catch(() => {});
  }

  // Un-freezes: shifts startTime and any running rest timer forward by
  // exactly how long the pause lasted, so neither jumps ahead, and folds
  // that duration into paused_total_sec so a later reload computes the
  // same frozen/live values consistently.
  function handleResumeFromPause() {
    if (!isPaused) return;
    const pausedMs = Date.now() - (pauseStartedAtRef.current || Date.now());
    startTime.current += pausedMs;
    pausedTotalSecRef.current += Math.round(pausedMs / 1000);
    if (restEndsAt) setRestEndsAt(restEndsAt + pausedMs);
    pauseStartedAtRef.current = null;
    setIsPaused(false);
    if (workoutId) resumeWorkoutFromPause(workoutId, pausedTotalSecRef.current).catch(() => {});
  }

  // Pause (if not already) then drop back to Home. Unlike onGoHome from
  // the workout menu, this is a deliberate "I'll finish this later" —
  // Home reflects that by offering a plain "Start Workout" instead of
  // auto-forcing back in, and the paused workout resurfaces as an
  // explicit choice next time a fresh workout is started.
  function handleSaveForLater() {
    if (!isPaused) handlePause();
    setShowMenu(false);
    onGoHome();
  }

  // Swaps the current (empty, freshly-created) workout for a previously
  // paused/saved one, chosen from the empty-workout screen's "Resume
  // previous workout" option. Deletes the throwaway empty row, then
  // hydrates exactly like the boot-time resume path does.
  useEffect(() => {
    if (booting || startIntentAppliedRef.current || !startIntent || resumeWorkout) return;
    startIntentAppliedRef.current = true;
    if (workout.length > 0) { setGroupPlanReady(true); return; }
    if (startIntent.kind === "scratch") { setManageFromScratch(true); setView("manage"); }
    else if (startIntent.kind === "template" && startIntent.template) loadTemplate(startIntent.template);
    else if (startIntent.kind === "templates") openTemplates();
    else if (startIntent.kind === "repeat" && startIntent.workout) loadPastWorkout(startIntent.workout);
    else if (startIntent.kind === "resume" && savedWorkout) handleResumePreviousSaved();
    else if (startIntent.kind === "group") loadGroupPlan(startIntent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [booting, startIntent]);

  // Group lobby start (v1.20.0). Everyone gets the plan the host picked.
  // The host's own template rows come back under RLS (keeping their notes
  // and machine setup); members can't read the host's templates, so they
  // load the snapshot stored on the session. From scratch: the host goes
  // to the exercise picker as usual, members wait on an empty workout and
  // the host's exercises arrive through host-led sync.
  async function loadGroupPlan(intent) {
    const plan = intent.plan || { kind: "scratch" };
    try {
      const sess = await fetchGroupSession(intent.groupSessionId).catch(() => null);
      const isHost = !!sess && sess.host_id === user.id;
      if (plan.kind === "template") {
        let rows = [];
        if (isHost && plan.template_id) rows = await fetchTemplateExercises(plan.template_id).catch(() => []);
        const personal = rows.length > 0;
        if (!personal) rows = plan.exercises || [];
        const items = await loadExerciseRows(rows, personal);
        if (items.length > 0) {
          setWorkout(items);
          setAllSets(items.map(() => []));
          setExIdx(0);
          setView("workout");
        } else {
          note("Couldn't load the group's plan. Add exercises as you go.");
        }
      } else if (isHost) {
        setManageFromScratch(true);
        setView("manage");
      }
    } catch (err) {
      note(`Couldn't load the group's plan: ${err.message}`);
    }
    setGroupPlanReady(true);
  }

  async function handleResumePreviousSaved() {
    if (!savedWorkout || resumingSaved) return;
    setResumingSaved(true);
    try {
      // Only the throwaway empty row goes. The saved workout being
      // resumed is unfinished too, and the old delete-everything-
      // unfinished call took it (and every set in it) down with it.
      if (workoutId && workoutId !== savedWorkout.id) {
        discardWorkout(user.id, workoutId).catch(() => {});
        clearSessionState(workoutId);
      }
      const items = [];
      const setsArr = [];
      for (const row of savedWorkout.exerciseRows) {
        const hydrated = await hydrateExercise(user.id, row.exercise);
        const item = newItem(hydrated, row.weId, row.plannedSets, row.plannedWarmupSets || 0);
        item.supersetGroup = row.supersetGroup ?? null;
        item.repScheme = row.repScheme ?? null;
        item.prescribedWeight = row.prescribedWeight ?? null;
        item.prescribedReps = row.prescribedReps ?? null;
        item.progressionReason = row.progressionReason ?? null;
        items.push(item);
        setsArr.push(row.sets);
      }
      const saved = loadSessionState(savedWorkout.id);
      setWorkoutId(savedWorkout.id);
      setGlobalIdeology(savedWorkout.ideology);
      pausedTotalSecRef.current = savedWorkout.pausedTotalSec || 0;
      if (savedWorkout.startedAt) startTime.current = new Date(savedWorkout.startedAt).getTime() + pausedTotalSecRef.current * 1000;
      if (savedWorkout.isPaused) {
        setIsPaused(true);
        pauseStartedAtRef.current = savedWorkout.pausedAt ? new Date(savedWorkout.pausedAt).getTime() : Date.now();
        setElapsedSec(Math.max(0, Math.floor((pauseStartedAtRef.current - startTime.current) / 1000)));
      }
      setWorkout(items);
      setAllSets(setsArr);
      if (saved && typeof saved.exIdx === "number" && saved.exIdx < items.length) setExIdx(saved.exIdx);
    } catch (err) {
      note(err.message || "Couldn't resume that workout.", "e1rm");
    } finally {
      setResumingSaved(false);
    }
  }

  function goTo(i) {
    if (i < 0 || i >= workout.length || i === exIdx) return;
    stashDraft();
    setExIdx(i);
    setWizardOpen(false); setShowCalc(false); setEditIndex(null); setLoaded([]);
    setShowMachineSetup(false); setShowIdeology(false); setShowTargetInfo(false); setShowBackOff(false);
    if (todayRowsRef.current) todayRowsRef.current.scrollTop = 0;
  }

  function onTouchStart(e) { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
  function onTouchEnd(e) {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(exIdx + (dx < 0 ? 1 : -1));
  }

  function reorderTo(from, i) {
    if (from === null || from === i) return;
    const w = [...workout]; const [item] = w.splice(from, 1); w.splice(i, 0, item);
    const a = [...allSets]; const [aitem] = a.splice(from, 1); a.splice(i, 0, aitem);
    setWorkout(w); setAllSets(a);
    if (exIdx === from) setExIdx(i);
    else if (from < exIdx && i >= exIdx) setExIdx(exIdx - 1);
    else if (from > exIdx && i <= exIdx) setExIdx(exIdx + 1);
    reorderWorkoutExercises(w.map((x) => x.dbId)).catch(() => {});
  }

  // Pointer-based drag reorder (works for touch and mouse alike — the old
  // HTML5 draggable/onDragStart/onDrop API this replaced never fires on
  // mobile browsers, which is why reordering silently did nothing there).
  function startRowDrag(i, e) {
    e.preventDefault();
    setDragIndex(i);
    setDragOverIndex(i);
    dragOverRef.current = i;
    const onMove = (ev) => {
      const y = ev.touches ? ev.touches[0].clientY : ev.clientY;
      let closest = i;
      let closestDist = Infinity;
      rowRefs.current.forEach((el, idx) => {
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        const dist = Math.abs(y - mid);
        if (dist < closestDist) { closestDist = dist; closest = idx; }
      });
      dragOverRef.current = closest;
      setDragOverIndex(closest);
    };
    const onEnd = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      reorderTo(i, dragOverRef.current);
      setDragIndex(null);
      setDragOverIndex(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
  }

  function toggleFavorite(id) {
    const next = !favoriteIds.has(id);
    setFavoriteIds((prev) => { const s = new Set(prev); if (next) s.add(id); else s.delete(id); return s; });
    setLibrary((prev) => prev.map((l) => (l.id === id ? { ...l, isFavorite: next } : l)));
    setWorkout((prev) => prev.map((w) => (w.id === id ? { ...w, isFavorite: next } : w)));
    setFavoriteExercise(user.id, id, next).catch((err) => note(`Couldn't save favorite: ${err.message}`));
  }

  async function replaceExercise(i, libItem) {
    if (addingExercisesRef.current) return;
    addingExercisesRef.current = true;
    setAddingExercises(true);
    const planned = workout[i].planned;
    const plannedWarmup = workout[i].plannedWarmup || 0;
    const oldDbId = workout[i].dbId;
    try {
      const dbId = await addWorkoutExercise(workoutId, libItem.id, i, planned, "", null, plannedWarmup);
      const hydrated = await hydrateExercise(user.id, libItem);
      const item = newItem(hydrated, dbId, planned, plannedWarmup);
      setWorkout(workout.map((w, k) => (k === i ? item : w)));
      setAllSets(allSets.map((a, k) => (k === i ? [] : a)));
      // The old slot is done for — remove it from the DB now that the
      // new one has taken its place, so it can't linger as an orphaned
      // zero-set row that later resurfaces in history.
      if (oldDbId) await removeWorkoutExercise(oldDbId);
    } catch (err) {
      note(`Couldn't add ${libItem.name}: ${err.message}`);
    }
    addingExercisesRef.current = false;
    setAddingExercises(false);
    closePicker();
  }
  async function addExercise(libItem) {
    if (addingExercisesRef.current) return;
    addingExercisesRef.current = true;
    setAddingExercises(true);
    try {
      const planned = defaultWorkingSets();
      const dbId = await addWorkoutExercise(workoutId, libItem.id, workout.length, planned);
      const hydrated = await hydrateExercise(user.id, libItem);
      const item = newItem(hydrated, dbId, planned);
      setWorkout([...workout, item]);
      setAllSets([...allSets, []]);
    } catch (err) {
      note(`Couldn't add ${libItem.name}: ${err.message}`);
    }
    addingExercisesRef.current = false;
    setAddingExercises(false);
    closePicker();
  }
  function closePicker() { setPickerFor(null); setPickerSearch(""); setShowPickerFilters(false); setMuscleFilter([]); setEquipFilter([]); setPerformedFilter("all"); setShowCreateCustom(false); setPickerMultiSelected([]); }
  function togglePickerSelect(l) {
    setPickerMultiSelected((prev) => (prev.some((p) => p.id === l.id) ? prev.filter((p) => p.id !== l.id) : [...prev, l]));
    setPickerSearch("");
  }
  async function finishEditing() {
    if (pickerFor === "add" && pickerMultiSelected.length > 0) {
      await addSelectedExercises(); // commits pending picks instead of discarding them
    } else {
      closePicker();
    }
    setManageFromScratch(false);
    setView("workout");
  }

  // Back button on the manage screen. Editing an already-active workout
  // (reached via the "Edit Workout" button) should just return to the
  // workout view, same as Done -- but reached via "Add exercises manually"
  // from a brand-new, empty workout, there's nothing "active" to return
  // to yet, so back should offer to leave and discard instead of quietly
  // dropping the user into the live logging screen.
  function handleManageBack() {
    if (!manageFromScratch) {
      finishEditing();
      return;
    }
    if (workout.length === 0 && pickerMultiSelected.length === 0) {
      handleDiscardNewWorkout();
    } else {
      setDiscardNewWorkoutConfirm(true);
    }
  }

  async function handleDiscardNewWorkout() {
    setDiscardingNewWorkout(true);
    if (groupSessionId) leaveGroup("declined");
    try {
      await discardWorkout(user.id, workoutId);
    } catch (err) {
      try {
        await discardWorkout(user.id, workoutId);
      } catch (err2) {
        note(`Couldn't fully delete on the server: ${err2.message}`);
      }
    }
    clearSessionState(workoutId);
    setDiscardingNewWorkout(false);
    setDiscardNewWorkoutConfirm(false);
    onFinished();
  }

  async function addSelectedExercises() {
    if (addingExercisesRef.current) return;
    const picks = pickerMultiSelected;
    if (picks.length === 0) return;
    addingExercisesRef.current = true;
    setAddingExercises(true);
    try {
      let nextWorkout = workout;
      let nextAllSets = allSets;
      for (const libItem of picks) {
        const planned = defaultWorkingSets();
        const dbId = await addWorkoutExercise(workoutId, libItem.id, nextWorkout.length, planned);
        const hydrated = await hydrateExercise(user.id, libItem);
        const item = newItem(hydrated, dbId, planned);
        nextWorkout = [...nextWorkout, item];
        nextAllSets = [...nextAllSets, []];
      }
      setWorkout(nextWorkout);
      setAllSets(nextAllSets);
    } catch (err) {
      note(`Couldn't add exercises: ${err.message}`);
    }
    addingExercisesRef.current = false;
    setAddingExercises(false);
    closePicker();
  }

  // Returns JSX for the "create custom exercise" footer inside an
  // ExercisePicker. Written as a plain function (not a component) so it
  // doesn't remount — and lose input focus — on every keystroke.
  function createCustomFooter(onPick) {
    return (
      <button onClick={() => { pendingCustomPick.current = onPick; setShowCreateCustom(true); }} style={{ width: "100%", padding: "10px 0", marginTop: 6, borderRadius: 10, border: `1px dashed ${T.line}`, background: "none", color: T.dim, fontSize: 13 }}>
        + Create custom exercise
      </button>
    );
  }

  async function handleCreateCustomExercise({ name, muscle, primaryMuscles, secondaryMuscles, equipment, photoFile }) {
    let mediaUrl = null;
    if (photoFile) {
      mediaUrl = await uploadExerciseMedia(user.id, photoFile);
    }
    const row = await createCustomExercise(user.id, { name, muscle, primaryMuscles, secondaryMuscles, equipment, mediaUrl });
    const normalized = normalizeExercise(row);
    setLibrary([...library, normalized]);
    if (pendingCustomPick.current) pendingCustomPick.current(normalized);
  }

  async function handleSaveTemplate() {
    const name = templateName.trim();
    if (!name) return;
    setSavingTemplate(true);
    try {
      await saveWorkoutAsTemplate(user.id, name, workout, templateIncludeDetails);
      setShowSaveTemplate(false);
      setTemplateName("");
      setTemplateSaved(true);
    } catch (err) {
      note(`Couldn't save template: ${err.message}`);
    }
    setSavingTemplate(false);
  }

  async function openTemplates() {
    setView("templates");
    if (templates !== null) return; // already loaded this session
    try {
      const t = await fetchTemplates(user.id);
      setTemplates(t);
    } catch (err) {
      note(`Couldn't load templates: ${err.message}`);
      setTemplates([]);
    }
  }

  // Adds template-shaped rows to the workout and returns the new slots.
  // personal=false (a group plan snapshot) skips per-template notes and
  // setup, which belong to whoever owns the template.
  async function loadExerciseRows(rows, personal = true) {
    const items = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const libItem = library.find((l) => l.id === row.exercise_id);
      if (!libItem) continue; // removed from the library since, or someone else's custom exercise
      const dbId = await addWorkoutExercise(workoutId, libItem.id, items.length, row.planned_sets, "", row.superset_group ?? null, row.planned_warmup_sets || 0, row.rep_scheme || null);
      const hydrated = await hydrateExercise(user.id, libItem);
      const item = newItem(hydrated, dbId, row.planned_sets, row.planned_warmup_sets || 0);
      if (personal) {
        item.notes = row.notes || item.notes;
        item.setup = Object.keys(row.setup || {}).length > 0 ? { ...row.setup } : item.setup;
      }
      item.supersetGroup = row.superset_group ?? null;
      item.repScheme = row.rep_scheme || null;
      items.push(item);
    }
    return items;
  }

  async function loadTemplate(template) {
    setLoadingTemplateId(template.id);
    try {
      // A training partner's template: their exercises and sets, not their
      // notes or machine settings.
      const [rows, mine] = await Promise.all([fetchTemplateExercises(template.id), ownsTemplate(user.id, template.id)]);
      const items = await loadExerciseRows(rows, mine);
      if (items.length < rows.length) note(`${rows.length - items.length} exercise${rows.length - items.length === 1 ? "" : "s"} left out: not in your library.`);
      setWorkout(items);
      setAllSets(items.map(() => []));
      setExIdx(0);
      setView("workout");
    } catch (err) {
      note(`Couldn't load template: ${err.message}`);
    }
    setLoadingTemplateId(null);
  }

  // "Do again" from a past workout in History: same exercises in the same
  // order, with that session's working and warmup set counts as the plan.
  // Targets come from the normal history-based logic, so they reflect
  // everything logged since, not a copy of that day's weights.
  async function loadPastWorkout(past) {
    try {
      const rows = [...(past.workout_exercises || [])]
        .sort((a, b) => (a.position || 0) - (b.position || 0))
        .filter(isWorkedExercise);
      const items = [];
      for (const row of rows) {
        const libItem = library.find((l) => l.id === row.exercise_id);
        if (!libItem) continue; // removed from the library since
        const working = (row.sets || []).filter((x) => !x.is_warmup).length || 1;
        const warmups = (row.sets || []).filter((x) => x.is_warmup).length;
        const dbId = await addWorkoutExercise(workoutId, libItem.id, items.length, working, "", null, warmups, null);
        const hydrated = await hydrateExercise(user.id, libItem);
        items.push(newItem(hydrated, dbId, working, warmups));
      }
      if (items.length === 0) { note("None of that workout's exercises are in your library anymore."); return; }
      setWorkout(items);
      setAllSets(items.map(() => []));
      setExIdx(0);
      setView("workout");
    } catch (err) {
      note(`Couldn't load that workout: ${err.message}`);
    }
  }

  function toggleSupersetLink(i) {
    if (linkingFrom === null) { setLinkingFrom(i); return; }
    if (linkingFrom === i) { setLinkingFrom(null); return; }
    const a = workout[linkingFrom], b = workout[i];
    const group = a.supersetGroup ?? b.supersetGroup ?? (Math.max(0, ...workout.map((w) => w.supersetGroup || 0)) + 1);
    const w = workout.map((w, k) => (k === linkingFrom || k === i ? { ...w, supersetGroup: group } : w));
    setWorkout(w);
    setLinkingFrom(null);
    setWorkoutExerciseSuperset(a.dbId, group).catch(() => {});
    setWorkoutExerciseSuperset(b.dbId, group).catch(() => {});
  }

  function unlinkSuperset(i) {
    const group = workout[i].supersetGroup;
    if (group == null) return;
    const remaining = workout.filter((w, k) => k !== i && w.supersetGroup === group);
    // If unlinking leaves a solo exercise behind, dissolve the group entirely
    // rather than leaving a "superset" of one.
    const clearGroup = remaining.length === 1;
    const w = workout.map((w, k) => {
      if (k === i) return { ...w, supersetGroup: null };
      if (clearGroup && w.supersetGroup === group) return { ...w, supersetGroup: null };
      return w;
    });
    setWorkout(w);
    setWorkoutExerciseSuperset(workout[i].dbId, null).catch(() => {});
    if (clearGroup) {
      const other = remaining[0];
      setWorkoutExerciseSuperset(other.dbId, null).catch(() => {});
    }
  }

  function removeExercise(i) {
    const group = workout[i].supersetGroup;
    const removedDbId = workout[i].dbId;
    const w = workout.filter((_, k) => k !== i);
    if (group != null) {
      const stillPaired = w.filter((x) => x.supersetGroup === group).length;
      if (stillPaired === 1) {
        for (let k = 0; k < w.length; k++) {
          if (w[k].supersetGroup === group) { w[k] = { ...w[k], supersetGroup: null }; setWorkoutExerciseSuperset(w[k].dbId, null).catch(() => {}); }
        }
      }
    }
    setWorkout(w);
    setAllSets(allSets.filter((_, k) => k !== i));
    setExIdx(Math.max(0, Math.min(exIdx - (i <= exIdx ? 1 : 0), w.length - 1)));
    removeWorkoutExercise(removedDbId).catch(() => {});
  }
  function adjustPlanned(i, val) {
    setWorkout(workout.map((w, k) => (k === i ? { ...w, planned: val } : w)));
    updateWorkoutExercisePlanned(workout[i].dbId, val).catch(() => {});
  }
  function adjustWarmupPlanned(i, val) {
    setWorkout(workout.map((w, k) => (k === i ? { ...w, plannedWarmup: val } : w)));
    updateWorkoutExerciseWarmupPlanned(workout[i].dbId, val).catch(() => {});
  }
  // Removes one already-logged set from an exercise, from the Edit
  // Workout screen — for when a set got logged by mistake mid-session
  // (wrong exercise, double-tapped, etc). Renumbers locally by just
  // dropping the array entry, same convention the rest of the app uses
  // (set_number is always array position + 1).
  // Toggles a logged set's warmup flag from the workout view — clicking
  // the set number badge. Doesn't touch set_number/weight/reps/rir, so
  // there's nothing to renumber in storage; only the displayed label
  // (computed client-side by setLabels) changes.
  function toggleSetWarmup(i, setIdx) {
    setAllSets(allSets.map((arr, k) => (k === i ? arr.map((s, j) => (j === setIdx ? { ...s, isWarmup: !s.isWarmup } : s)) : arr)));
    const target = (allSets[i] || [])[setIdx];
    setSetWarmup(workout[i].dbId, setIdx + 1, !(target && target.isWarmup)).catch((err) => note(`Couldn't save: ${err.message}`));
  }

  function deleteLoggedSet(i, setIdx) {
    const w = workout[i];
    const before = allSets[i] || [];
    const label = setLabels(before)[setIdx];
    setAllSets(allSets.map((arr, k) => (k === i ? arr.filter((_, j) => j !== setIdx) : arr)));
    // Unsaved edits are keyed by set position, which just shifted.
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([key]) => !key.startsWith(`${w.dbId}#`))));
    dropQueuedSet(w.dbId, setIdx + 1);
    shiftQueuedSets(w.dbId, setIdx + 1);
    const done = deleteSet(w.dbId, setIdx + 1).catch((err) => note(`Couldn't remove set: ${err.message}`));
    clearTimeout(undoTimerRef.current);
    setUndoDelete({ dbId: w.dbId, setIdx, before, label, done });
    undoTimerRef.current = setTimeout(() => setUndoDelete(null), 6000);
  }
  // Puts the deleted set back where it was. Every slot from there down is
  // rewritten through the outbox, which upserts by position, so this also
  // works offline.
  async function undoDeleteSet() {
    if (!undoDelete) return;
    const { dbId, setIdx, before, done } = undoDelete;
    clearTimeout(undoTimerRef.current);
    setUndoDelete(null);
    const i = workout.findIndex((w) => w.dbId === dbId);
    if (i === -1) return;
    const now = allSets[i] || [];
    const restored = [...now.slice(0, setIdx), before[setIdx], ...now.slice(setIdx)];
    setAllSets(allSets.map((arr, k) => (k === i ? restored : arr)));
    await done;
    restored.slice(setIdx).forEach((x, j) => queueSetWrite({ weId: dbId, setNumber: setIdx + j + 1, weight: toCanonical(x.weight, unit), reps: x.reps, rir: x.rir, isWarmup: !!x.isWarmup }));
    flushPendingSets().catch(() => {});
  }
  // Clears every exercise's custom rest-time override so they all follow
  // the shared default going forward — used by the confirm-gated "Apply
  // to all" control, since normal default changes intentionally leave
  // customized exercises alone.
  async function applyRestToAll(seconds) {
    try {
      await Promise.all(workout.map((w) => saveExerciseDefaults(user.id, w.id, w.setup, w.notes, null, null)));
      setWorkout(workout.map((w) => ({ ...w, restSeconds: null, warmupRestSeconds: null })));
    } catch (err) {
      note(`Couldn't apply to all: ${err.message}`);
    }
  }

  function adjustRest(i, seconds) {
    // If the new value matches the global default, this exercise is no
    // longer "custom" — store null so it inherits future default changes
    // too, instead of getting stuck pinned at whatever the default was
    // when it happened to match.
    const isDefault = seconds === getPrefs().restSeconds;
    const stored = isDefault ? null : seconds;
    setWorkout(workout.map((w, k) => (k === i ? { ...w, restSeconds: stored } : w)));
    const w = workout[i];
    saveExerciseDefaults(user.id, w.id, w.setup, w.notes, stored, undefined).catch((err) => note(`Couldn't save rest timer: ${err.message}`));
  }

  function adjustWarmupRest(i, seconds) {
    const isDefault = seconds === getPrefs().warmupRestSeconds;
    const stored = isDefault ? null : seconds;
    setWorkout(workout.map((w, k) => (k === i ? { ...w, warmupRestSeconds: stored } : w)));
    const w = workout[i];
    saveExerciseDefaults(user.id, w.id, w.setup, w.notes, undefined, stored).catch((err) => note(`Couldn't save warmup rest timer: ${err.message}`));
  }

  // One notes box per exercise. Typing updates the screen at once and saves
  // shortly after the last keystroke; closing the panel or switching
  // exercise saves right away.
  const noteTimerRef = useRef(null);
  const notePendingRef = useRef(null);
  function flushNote() {
    clearTimeout(noteTimerRef.current);
    const id = notePendingRef.current;
    notePendingRef.current = null;
    const w = id && workoutRef.current.find((x) => x.id === id);
    if (w) saveExerciseDefaults(user.id, w.id, w.setup, w.notes.trim()).catch((err) => note(`Couldn't save note: ${err.message}`));
  }
  function updateNotes(val) {
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, notes: val } : w)));
    notePendingRef.current = ex.id;
    clearTimeout(noteTimerRef.current);
    noteTimerRef.current = setTimeout(flushNote, 700);
  }
  useEffect(() => { if (!showMachineSetup) flushNote(); }, [showMachineSetup, exIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => flushNote(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // "Back off this exercise" (lib/deload.js).
  function saveDeload(next, msg) {
    setWorkout(workout.map((w) => (w.id === ex.id ? { ...w, deload: next } : w)));
    if (msg) note(msg, "progress", 5000);
    saveExerciseDeload(user.id, ex.id, next).catch(() => note("Couldn't save that you're backing off. It will reset if you close the app."));
  }
  // What a back-off steps down from: this exercise's normal first-set
  // target, ignoring whatever today's sets have done to it.
  function backOffBasis() {
    const range = rangeForSet(ex.repScheme, 0, ideo);
    const normal = targetFor(ex, range, unit, [], getPrefs().targetCalcMethod, 0, bodyWeightNow);
    const workingToday = sets.filter((x) => !x.isWarmup && x.weight > 0 && x.reps > 0);
    const lastWorking = lastWeek.filter((x) => !x.isWarmup && x.weight > 0 && x.reps > 0);
    const best = (list) => list.reduce((b, x) => (!b || e1RM(x.weight, x.reps, x.rir) > e1RM(b.weight, b.reps, b.rir) ? x : b), null);
    const today = workingToday[workingToday.length - 1] || null;
    return {
      target: normal, range, step: normal.step,
      current: today || best(lastWorking),
      evidenceAt: today ? new Date().toISOString() : lastWeek[0]?.completedAt || null,
    };
  }
  function confirmBackOff(reason, painWeight) {
    const next = startDeload({ ...backOffBasis(), reason, painWeight, prev: ex.deload, toLb: (w) => toCanonical(w, unit) });
    setShowBackOff(false); setShowTargetInfo(false);
    saveDeload(next); // the banner under the target says the rest
  }
  function endBackOff() {
    saveDeload(endDeload(ex.deload), backedOff.reason === "pain" ? "Back to normal. The weight builds up from here." : "Back to your normal target.");
  }
  function updateSetup(field, val) {
    const nextSetup = { ...ex.setup, [field]: val };
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
    saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't save setup: ${err.message}`));
  }

  // Machine variants: a single exercise (e.g. "Chest Press") can exist on
  // several distinct machines at a gym — Hammer Strength, Free Motion, a
  // cable stack, etc. — each with its own seat/bar/cable/arm settings. The
  // four fixed machine fields plus notes live under ex.setup._machines[name]
  // once a machine is selected; with no machine selected ("Default"), they
  // read/write the flat top-level fields exactly as before, so existing
  // saved setups keep working untouched.
  const activeMachine = ex ? (ex.setup["_activeMachine"] || "") : "";
  const savedMachines = ex ? Object.keys(ex.setup["_machines"] || {}) : [];
  function machineFieldValue(field) {
    if (activeMachine) return (ex.setup["_machines"]?.[activeMachine]?.[field]) || "";
    return ex.setup[field] || "";
  }
  function updateMachineField(field, val) {
    if (!activeMachine) { updateSetup(field, val); return; }
    const machines = { ...(ex.setup["_machines"] || {}) };
    machines[activeMachine] = { ...(machines[activeMachine] || {}), [field]: val };
    const nextSetup = { ...ex.setup, _machines: machines };
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
    saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't save setup: ${err.message}`));
  }
  function setActiveMachine(name) {
    updateSetup("_activeMachine", name);
  }
  useEffect(() => {
    if (!showMachineSetup || !user) return;
    let cancelled = false;
    fetchAllMachineNames(user.id).then((names) => { if (!cancelled) setKnownMachineNames(names); }).catch(() => {});
    return () => { cancelled = true; };
  }, [showMachineSetup, user]);

  function addMachine(rawName) {
    const name = rawName.trim();
    if (!name) return;
    const machines = { ...(ex.setup["_machines"] || {}) };
    if (!machines[name]) machines[name] = {};
    const nextSetup = { ...ex.setup, _machines: machines, _activeMachine: name };
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
    saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't save setup: ${err.message}`));
  }
  function removeMachine(name) {
    const machines = { ...(ex.setup["_machines"] || {}) };
    delete machines[name];
    const nextSetup = { ...ex.setup, _machines: machines, _activeMachine: activeMachine === name ? "" : activeMachine };
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
    saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't remove machine: ${err.message}`));
  }
  // Renames a machine on THIS exercise only -- quick in-context fix for
  // a typo or a slightly different name than usual. Renaming everywhere
  // at once (every exercise this machine name shows up on) lives in
  // Settings instead (see MachineNamesManager), since that's a much
  // bigger, more deliberate action than fixing one exercise's setup.
  function renameMachine(oldName, newNameRaw) {
    const newName = newNameRaw.trim();
    if (!newName || newName === oldName) return;
    const machines = { ...(ex.setup["_machines"] || {}) };
    machines[newName] = { ...(machines[newName] || {}), ...(machines[oldName] || {}) };
    delete machines[oldName];
    const nextSetup = { ...ex.setup, _machines: machines, _activeMachine: activeMachine === oldName ? newName : activeMachine };
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
    saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't rename machine: ${err.message}`));
  }

  // Starting weight carries over per exercise (set-to-set, workout-to-
  // workout) — it's the same machine/bar every time, so re-typing it each
  // session is pure friction. Rehydrate whenever the active exercise
  // changes; falls back to 0 for an exercise with no saved value yet.
  useEffect(() => {
    if (!ex) return;
    const saved = ex.setup && ex.setup["_startingWeight"];
    const savedLb = saved != null ? parseFloat(saved) : NaN;
    // No saved value yet -> assume a standard bar (45 lb / 20 kg),
    // or nothing for a plate on a belt or in the hands.
    const display = isNaN(savedLb) ? defaultStartingWeight(ex.name, unit) : roundDisplay(toDisplay(savedLb, unit), unit);
    const preset = BAR_PRESETS[unit].find((b) => b === display);
    if (preset !== undefined) { setBarMode(preset); setCustomBar(""); }
    else { setBarMode("custom"); setCustomBar(display ? String(display) : ""); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ex && ex.id]);

  function saveStartingWeight(displayValue) {
    if (!ex) return;
    updateSetup("_startingWeight", String(toCanonical(displayValue, unit)));
  }

  // Seat/bar/cable height are numeric on almost every machine, so numeric
  // entry is the default; the toggle covers the minority of machines
  // labeled with words/notches instead of numbers (e.g. "top pin").
  function heightField(field) {
    const isText = !!machineFieldValue(`${field}__text`);
    const val = machineFieldValue(field);
    return (
      <>
        <input
          inputMode={isText ? "text" : "decimal"}
          value={val}
          onChange={(e) => updateMachineField(field, isText ? e.target.value : e.target.value.replace(/[^0-9.]/g, ""))}
          placeholder="–"
          aria-label={field}
          style={{ width: 60, height: 34, background: T.surface, border: `1px solid ${T.line}`, borderRadius: BTN_RADIUS, color: T.text, fontSize: 14, padding: "0 4px", outline: "none", textAlign: "center", boxSizing: "border-box" }}
        />
        <button
          onClick={() => updateMachineField(`${field}__text`, isText ? "" : "1")}
          title={isText ? "Switch to numeric" : "Switch to text, e.g. \"top notch\""}
          style={{ width: 28, height: 34, border: `1px solid ${T.line}`, background: isText ? "rgba(196,163,90,0.12)" : "none", color: isText ? T.text : T.dim, fontSize: 11, fontWeight: 700, padding: 0, flexShrink: 0, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
        >{isText ? "Abc" : "#"}</button>
      </>
    );
  }


  // Edits the current exercise's per-set rep targets mid-workout and
  // persists them to its workout_exercises row (survives a reload).
  function setExerciseRepScheme(next) {
    const clean = sanitizeScheme(next ? resizeScheme(next, ex.planned, ideo) : null, null);
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, repScheme: clean } : w)));
    if (ex.dbId) setWorkoutExerciseRepScheme(ex.dbId, clean).catch((err) => note(`Couldn't save rep targets: ${err.message}`));
  }

  function setExerciseIdeology(name) {
    // Picking the global focus clears the override (null), so the exercise
    // follows future global changes again. Either way it's saved to
    // exercise_defaults and carries into every future session.
    const stored = name === globalIdeology ? null : name;
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, ideology: stored } : w)));
    setShowIdeology(false);
    if (ex) saveExerciseDefaults(user.id, ex.id, ex.setup, ex.notes, undefined, undefined, stored).catch((err) => note(`Couldn't save training focus: ${err.message}`));
  }

  // exerciseMatchesOption now lives in ./ExercisePicker (imported above),
  // shared with the template builder's picker.
  function toggleGenMuscle(m) {
    const mode = getPrefs().muscleNameMode;
    if (genMuscles.includes(m)) {
      setGenMuscles(genMuscles.filter((x) => x !== m));
      setGenPicks(genPicks.filter((id) => !exerciseMatchesOption(library.find((l) => l.id === id) || {}, m, mode)));
    } else setGenMuscles([...genMuscles, m]);
  }
  function applySplit(splitName) {
    const mode = getPrefs().muscleNameMode;
    // Option keys at the active tier, with the split's Region carve-outs
    // (e.g. no Rear Delts on Push) applied -- see expandSplit.
    const group = expandSplit(splitName, mode);
    const isActive = isSplitActive(splitName, genMuscles, mode);
    if (isActive) {
      setGenMuscles([]);
      setGenPicks([]);
    } else {
      setGenMuscles(group);
      setGenPicks(genPicks.filter((id) => group.some((m) => exerciseMatchesOption(library.find((l) => l.id === id) || {}, m, mode))));
    }
  }
  function toggleGenPick(id) { setGenPicks(genPicks.includes(id) ? genPicks.filter((n) => n !== id) : [...genPicks, id]); }

  async function generateWorkout() {
    const picks = genPicks.map((id) => library.find((l) => l.id === id)).filter(Boolean);
    await finishGenerateWorkout(picks);
  }

  async function finishGenerateWorkout(allPicks, addedSuggestionNames = []) {
    try {
      const items = [];
      for (let i = 0; i < allPicks.length; i++) {
        const p = allPicks[i];
        const dbId = await addWorkoutExercise(workoutId, p.id, i, genSets);
        const hydrated = await hydrateExercise(user.id, p);
        const item = newItem(hydrated, dbId, genSets);
        if (addedSuggestionNames.includes(p.name)) item.suggested = true;
        items.push(item);
      }
      setWorkout(items);
      setAllSets(items.map(() => []));
      setExIdx(0);
      setGlobalIdeology(genIdeology);
      setView("workout");
    } catch (err) {
      note(`Couldn't generate workout: ${err.message}`);
    }
  }

  // Saves whatever's currently typed so backing out of the wizard (the
  // back arrow, switching exercises) never throws input away: type the
  // weight, go back, do the set, reopen, and it's all still there. New
  // sets key on the exercise slot (dbId); edits of a logged set key on
  // dbId#index and remember the values the set had when the edit started,
  // so a stale edit draft is ignored if that set has since changed or a
  // different set moved into that position.
  const draftKey = (editIdx) => (editIdx === null ? ex.dbId : `${ex.dbId}#${editIdx}`);
  function stashDraft() {
    if (!wizardOpen || !ex) return;
    const cur = editIndex !== null ? sets[editIndex] : null;
    const base = cur ? { weight: cur.weight, reps: cur.reps, rir: cur.rir } : null;
    setDrafts((d) => ({ ...d, [draftKey(editIndex)]: { weight, reps, rir, base } }));
  }

  function openWizard(prefill, editIdx = null) {
    let draft = drafts[draftKey(editIdx)] || null;
    if (draft && editIdx !== null) {
      const b = draft.base; const cur = sets[editIdx];
      if (!b || !cur || b.weight !== cur.weight || b.reps !== cur.reps || b.rir !== cur.rir) draft = null;
    }
    // A brand-new set that falls within this exercise's planned warmup
    // count (same rule logSet uses to flag isWarmup, further down) should
    // be prefilled at its scaled percentage of the upcoming top set, not
    // at the top set's own weight -- previously every warmup set opened
    // showing the full working weight, since none of the branches below
    // knew or cared whether the next set was a warmup.
    const nextIsWarmup = editIdx === null && !prefill && !draft && nextWarmupIndex != null;
    if (draft) { setWeight(draft.weight); setReps(draft.reps); setRir(draft.rir); }
    else if (prefill) { setWeight(String(prefill.weight)); setReps(String(prefill.reps)); setRir(prefill.rir !== undefined ? prefill.rir : null); }
    else if (nextIsWarmup) {
      const wWeight = warmupWeightFor(target.weight, ex.plannedWarmup, nextWarmupIndex, unit, getPrefs().warmupPercentSchemes, target.step);
      setWeight(String(wWeight)); setReps(String(target.reps)); setRir(null);
    } else {
      // New working set: open on the Target pill's weight and reps
      // (v1.22.0). It used to copy the last logged set instead, which
      // after warmups meant the first working set opened at the last
      // warmup's weight. Only falls back to the last logged working set
      // when there's no usable target (no history and no library weight).
      const lastWorking = [...sets].reverse().find((s) => !s.isWarmup);
      const useTarget = target && (Number(target.weight) > 0 || target.body > 0);
      const w = useTarget ? target.weight : lastWorking ? lastWorking.weight : target ? target.weight : "";
      setWeight(String(w)); setReps(String(target ? target.reps : lastWorking ? lastWorking.reps : "")); setRir(null);
    }
    // flushSync forces the wizard's DOM (including the weight input) to
    // commit before we call .focus() — still inside this same tap
    // handler, with no setTimeout/macrotask boundary in between. Mobile
    // Safari in particular only auto-shows the keyboard for a focus()
    // call it can trace back to the original trusted user gesture; a
    // focus() fired from a setTimeout callback (even a few ms later) is
    // "recent enough" for some devices/OS versions but not others, which
    // is exactly the "sometimes" in this bug — it wasn't broken, it was
    // a race against a cutoff that varies by device.
    flushSync(() => {
      const mem = plateMemory[ex.dbId];
      setEditIndex(editIdx); setLoaded(mem && mem.stack ? mem.stack : []); setWizardOpen(true);
      setShowCalc(mem && mem.open != null ? mem.open : getPrefs().weightEntryMode === "plate");
    });
    weightRef.current && weightRef.current.focus();
  }
  function fillFrom(s) { setWeight(String(s.weight)); setReps(String(s.reps)); setRir(s.rir); }
  function addPlate(lb) { const next = [...loaded, lb]; setLoaded(next); setWeight(String(barWeight + plateSides * next.reduce((a, b) => a + b, 0))); }
  function removePlate(i) { const next = loaded.filter((_, idx) => idx !== i); setLoaded(next); setWeight(String(barWeight + plateSides * next.reduce((a, b) => a + b, 0))); }
  function clearPlates() { setLoaded([]); setWeight(String(barWeight)); }
  // Plates follow the weight: whenever the calculator is showing, keep
  // the stack in sync with whatever weight is entered (stepper, keypad,
  // "same as" buttons). Adding/removing a plate by hand rewrites the
  // weight to match, so those edits are always left alone here.
  useEffect(() => {
    if (!wizardOpen || !showCalc || !ex) return;
    const w = parseFloat(weight);
    if (isNaN(w)) { setPlateLeftover(0); return; }
    const sumOf = (stack) => barWeight + plateSides * stack.reduce((a, b) => a + b, 0);
    if (Math.abs(sumOf(loaded) - w) < 0.01) { setPlateLeftover(0); return; }
    const mem = plateMemory[ex.dbId];
    if (mem && mem.stack && Math.abs(sumOf(mem.stack) - w) < 0.01) { setLoaded(mem.stack); setPlateLeftover(0); return; }
    const g = greedyPerSide(w, barWeight, unit, ex.muscle, plateSides);
    setLoaded(g.stack);
    setPlateLeftover(g.leftover > 0.01 ? g.leftover : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardOpen, showCalc, weight, barWeight, exIdx, unit, plateSides]);

  // Remember the current stack for this exercise for the rest of the workout.
  useEffect(() => {
    if (!wizardOpen || !showCalc || !ex) return;
    setPlateMemory((m) => ({ ...m, [ex.dbId]: { ...(m[ex.dbId] || {}), stack: loaded } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  function togglePlateCalc() {
    const next = !showCalc;
    setShowCalc(next);
    if (ex) setPlateMemory((m) => ({ ...m, [ex.dbId]: { ...(m[ex.dbId] || {}), open: next } }));
  }

  function saveSet() {
    const w = parseFloat(weight); const r = parseInt(reps, 10);
    if (isNaN(w) || w < 0 || isNaN(r) || r < 0 || rir === null) {
      setHighlightMissing({ weight: isNaN(w) || w < 0, reps: isNaN(r) || r < 0, rir: rir === null });
      setTimeout(() => setHighlightMissing({ weight: false, reps: false, rir: false }), 1600);
      return;
    }
    const entry = { weight: w, reps: r, rir };
    if (editIndex !== null) {
      setAllSets(allSets.map((arr, i) => (i === exIdx ? arr.map((s, j) => (j === editIndex ? { ...s, ...entry } : s)) : arr)));
      setDrafts((d) => { const { [draftKey(editIndex)]: _drop, ...rest } = d; return rest; });
      setWizardOpen(false); setShowCalc(false); setEditIndex(null);
      note(`Set ${setLabels(sets)[editIndex] || editIndex + 1} updated.`, "e1rm", 3000);
      const editedWarmup = !!(sets[editIndex] && sets[editIndex].isWarmup);
      const editedSetNumber = editIndex + 1;
      updateSet(ex.dbId, editedSetNumber, toCanonical(w, unit), r, rir).catch(() => {
        queueSetWrite({ weId: ex.dbId, setNumber: editedSetNumber, weight: toCanonical(w, unit), reps: r, rir, isWarmup: editedWarmup });
        note("No connection. Saved on this device, it'll sync automatically.");
      });
      return;
    }
    // New sets default to warmup while they're still within the planned
    // warmup count for this exercise — e.g. 2 planned warmups means the
    // first two sets logged come in tagged, and the third restarts the
    // working count at 1. Still fully overridable by tapping the badge.
    const isWarmup = sets.length < (ex.plannedWarmup || 0);
    const nextSets = [...sets, { ...entry, isWarmup }];
    setAllSets(allSets.map((arr, i) => (i === exIdx ? nextSets : arr)));
    setDrafts((d) => { const { [ex.dbId]: _drop, ...rest } = d; return rest; });
    setWizardOpen(false); setShowCalc(false);
    // Superset: no rest between paired exercises, only after finishing a full
    // round through the group. Jump straight to whichever partner is behind.
    const partnerIdx = ex.supersetGroup != null
      ? workout.findIndex((o, k) => k !== exIdx && o.supersetGroup === ex.supersetGroup && allSets[k].length < nextSets.length)
      : -1;
    if (partnerIdx !== -1) {
      setRestEndsAt(null);
      goTo(partnerIdx);
    } else {
      const restMs = (getPrefs().warmupRestEnabled && isWarmup ? (ex.warmupRestSeconds || getPrefs().warmupRestSeconds) : (ex.restSeconds || getPrefs().restSeconds)) * 1000;
      restTotalRef.current = restMs;
      const nextSetNum = nextSets.filter((x) => !x.isWarmup).length + 1;
      restNoticeRef.current = { title: `Rest's up: set ${nextSetNum} is ready`, body: `Next: ${ex.short || ex.name}, set ${nextSetNum}` };
      setRestEndsAt(Date.now() + restMs);
    }
    // Working sets only, and not for extra reps at a lighter weight.
    const lastFinal = lastWeek.filter((x) => !x.isWarmup)[planned - 1];
    if (!backedOff && !isWarmup && nextSets.filter((x) => !x.isWarmup).length === planned && lastFinal && w >= lastFinal.weight && r >= lastFinal.reps + 2) {
      note(`Final set beat last session by ${r - lastFinal.reps} reps. Do it again next workout and the target moves up.`, "progress", 5000);
    }
    // A failed write goes to the durable outbox instead of being dropped
    // (v1.23.0); it replays on reconnect, app focus and next launch.
    const loggedSetNumber = nextSets.length;
    logSet(ex.dbId, loggedSetNumber, toCanonical(w, unit), r, rir, isWarmup).catch(() => {
      queueSetWrite({ weId: ex.dbId, setNumber: loggedSetNumber, weight: toCanonical(w, unit), reps: r, rir, isWarmup });
      note("No connection. Set saved on this device, it'll sync automatically.");
    });
  }

  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const hhmmss = (totalSec) => {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  };

  // Live muscle volumes for the in-workout heatmap, computed from whatever
  // has actually been logged so far this session. Warmup sets are excluded
  // — they're not working volume.
  // rawPrimaryMuscles/rawSecondaryMuscles (not the generic-bucket-
  // collapsed primaryMuscles/secondaryMuscles) -- computeMuscleSetCounts
  // needs the granular tags to tell e.g. front delts from rear delts
  // apart under Detailed/Scientific display mode. Using the collapsed
  // version here (as this used to) is what made the mid-workout
  // heatmap/radar show the wrong muscles: every Shoulders-bucket
  // exercise collapsed to the same representative label regardless of
  // which head it actually trains, while the post-workout history view
  // (summarizeHistory, volume.js) already read the raw tags straight
  // from the DB row and got it right -- the two disagreed only because
  // they were fed different granularity, not because either's math was
  // wrong.
  const liveVolumeEntries = workout.map((w, i) => ({ muscle: w.muscle, primaryMuscles: w.rawPrimaryMuscles, secondaryMuscles: w.rawSecondaryMuscles, sets: (allSets[i] || []).filter((s) => !s.isWarmup) }));
  const { primary: livePrimary, secondary: liveSecondary, fullBodySets: liveFullBodySets } = computeMuscleSetCounts(liveVolumeEntries, muscleNameMode);

  // Plan view (v1.21.0): coverage if every planned working set gets done.
  // Each exercise counts max(planned working sets, working sets already
  // logged), so going over the plan still shows, and logged sets stay
  // in the total.
  const planVolumeEntries = workout.map((w, i) => {
    const logged = (allSets[i] || []).filter((x) => !x.isWarmup);
    const pad = Math.max(0, (plannedOf(w) || 0) - logged.length);
    return { muscle: w.muscle, primaryMuscles: w.rawPrimaryMuscles, secondaryMuscles: w.rawSecondaryMuscles, sets: [...logged, ...Array.from({ length: pad }, () => ({ isWarmup: false, planned: true }))] };
  });
  const { primary: planPrimary, secondary: planSecondary, fullBodySets: planFullBodySets } = computeMuscleSetCounts(planVolumeEntries, muscleNameMode);

  // Flags sets that look like a typo or wrong-plate mistake rather than a
  // real effort: way outside both what else got logged this session for
  // the same exercise AND what was logged last time. Small swings are
  // normal training variation, not a mistake — only flags a meaningful
  // jump so this doesn't nag on every heavier or lighter set.
  function detectOutlierSets() {
    const minAbsDiff = unit === "kg" ? 5 : 10;
    const flagged = [];
    workout.forEach((w, i) => {
      const sets = allSets[i] || [];
      if (sets.length === 0) return;
      const historyWeights = (w.lastWeek || []).map((s) => s.weight).filter((v) => v > 0);
      sets.forEach((s, j) => {
        if (!s.weight || s.isWarmup) return; // warmup weight is expected to be lighter, not a mistake
        const sessionOthers = sets.filter((_, k) => k !== j && !sets[k].isWarmup).map((o) => o.weight).filter((v) => v > 0);
        const reference = [...sessionOthers, ...historyWeights];
        if (reference.length === 0) return; // nothing to compare against yet
        const avg = reference.reduce((a, b) => a + b, 0) / reference.length;
        if (avg <= 0) return;
        const ratio = s.weight / avg;
        if ((ratio >= 1.4 || ratio <= 0.6) && Math.abs(s.weight - avg) >= minAbsDiff) {
          flagged.push({ exIdx: i, setIdx: j, name: w.short || w.name, weight: s.weight, reps: s.reps, avg: Math.round(avg), direction: ratio > 1 ? "high" : "low" });
        }
      });
    });
    return flagged;
  }

  function handleFinishClick() {
    const flags = detectOutlierSets();
    if (flags.length > 0) { setOutlierReview(flags); return; }
    handleConfirmFinish();
  }

  function editFlaggedSet(flag) {
    const setObj = (allSets[flag.exIdx] || [])[flag.setIdx];
    setOutlierReview(null);
    setFinishConfirm(false);
    goTo(flag.exIdx);
    setTimeout(() => openWizard(setObj, flag.setIdx), 0);
  }

  function dismissFlag(flag) {
    setOutlierReview((prev) => (prev || []).filter((f) => !(f.exIdx === flag.exIdx && f.setIdx === flag.setIdx)));
  }

  // Deletes a flagged set straight from the review card — for a clear
  // typo (wrong plates, fat-fingered a number) where there's nothing to
  // "fix," just remove. Other pending flags on the same exercise get
  // their setIdx shifted down since deleting drops the array index.
  function deleteFlaggedSet(flag) {
    deleteLoggedSet(flag.exIdx, flag.setIdx);
    setOutlierReview((prev) =>
      (prev || [])
        .filter((f) => !(f.exIdx === flag.exIdx && f.setIdx === flag.setIdx))
        .map((f) => (f.exIdx === flag.exIdx && f.setIdx > flag.setIdx ? { ...f, setIdx: f.setIdx - 1 } : f))
    );
  }

  async function handleConfirmFinish() {
    // Finishing prunes exercise slots with no sets on the server, so any
    // set still waiting in the outbox has to land first or its slot (and
    // the set) would be deleted out from under it.
    try {
      const stillPending = await flushPendingSets();
      if (stillPending > 0) {
        note(`${stillPending} set${stillPending === 1 ? " hasn't" : "s haven't"} synced yet. Check your connection, then finish again.`, "e1rm", 5000);
        return;
      }
    } catch { /* fall through; the finish below will surface a real error */ }
    try {
      const exerciseIds = [...new Set(workout.map((w) => w.id))];
      const baselines = await fetchExercisePRBaselines(user.id, exerciseIds, workoutId);
      Object.values(baselines).forEach((b) => {
        b.maxWeight = toDisplay(b.maxWeight, unit);
        b.maxSetVolume = toDisplay(b.maxSetVolume, unit);
      });
      const weightPRs = [], repPRs = [], volumePRs = [];
      workout.forEach((w, i) => {
        const sets = (allSets[i] || []).filter((s) => !s.isWarmup);
        if (!sets || sets.length === 0) return;
        const base = baselines[w.id];
        if (!base) return; // no prior history for this exercise — nothing to beat yet
        const sessionMaxWeight = Math.max(...sets.map((s) => s.weight || 0));
        const sessionMaxReps = Math.max(...sets.map((s) => s.reps || 0));
        const sessionMaxVolume = Math.max(...sets.map((s) => (s.weight || 0) * (s.reps || 0)));
        if (sessionMaxWeight > base.maxWeight) weightPRs.push({ name: w.name, value: sessionMaxWeight, previous: base.maxWeight });
        if (sessionMaxReps > base.maxReps) repPRs.push({ name: w.name, value: sessionMaxReps, previous: base.maxReps });
        if (sessionMaxVolume > base.maxSetVolume) volumePRs.push({ name: w.name, value: Math.round(sessionMaxVolume), previous: Math.round(base.maxSetVolume) });
      });
      setPrResults({ weight: weightPRs, reps: repPRs, volume: volumePRs });
    } catch (err) {
      note(`Couldn't check personal records: ${err.message}`);
    }
    try {
      await completeWorkout(workoutId);
      if (groupSessionId) leaveGroupSession(groupSessionId, "finished").catch(() => {});
      // Fire-and-forget -- never blocks finishing the workout on
      // Strava being slow/unreachable, and silently no-ops server-side
      // for anyone who hasn't connected Strava at all.
      triggerStravaCheck(workoutId);
    } catch (err) {
      note(`Finished locally, but didn't sync: ${err.message}`);
    }
    clearSessionState(workoutId);
    setShowMenu(false);
    setFinishConfirm(false);
    setView("postWorkout");
  }

  async function handleConfirmCancel() {
    setCancelling(true);
    if (groupSessionId) leaveGroup("declined");
    try {
      await discardWorkout(user.id, workoutId);
    } catch (err) {
      try {
        await discardWorkout(user.id, workoutId);
      } catch (err2) {
        setCancelling(false);
        note(`Couldn't cancel: ${err2.message}. It's still on your account -- try again.`);
        return;
      }
    }
    clearSessionState(workoutId);
    setCancelling(false);
    setShowMenu(false);
    setCancelConfirm(false);
    onFinished();
  }

  async function handleSavePostWorkout() {
    setSavingSummary(true);
    try {
      const entered = bodyWeightInput ? parseFloat(bodyWeightInput) : null;
      const hasEntered = entered != null && !Number.isNaN(entered);
      // No weight entered? Fall back to the last recorded weight so the
      // session still has a data point instead of a gap.
      const w = hasEntered ? entered : (profile && profile.weight) || null;
      await saveWorkoutSummary(workoutId, w, sessionNotesInput.trim());
      // A freshly entered weight overrides the profile's stored weight, so
      // Home's profile section and weight chart pick it up automatically.
      if (hasEntered && profile) {
        saveProfile(user.id, {
          gender: profile.gender,
          dateOfBirth: profile.date_of_birth,
          weight: entered,
          weightUnit: profile.weight_unit || getPrefs().units,
        }).then(() => setProfile({ ...profile, weight: entered })).catch(() => {});
      }
      fetchStreak(user.id).then(setStreakAfter).catch(() => {});
      if (getPrefs().scoreDisplay !== "none") {
        fetchDotsPercentile().then(setPercentile).catch(() => setPercentile(null));
      }
      if (progressPhotoFile) {
        const dateStr = toLocalDateStr(new Date());
        try {
          await uploadProgressPhoto(user.id, dateStr, progressPhotoFile);
        } catch (err) {
          note(`Saved, but the photo didn't upload: ${err.message}`);
        }
      }
    } catch (err) {
      note(`Couldn't save: ${err.message}`);
    }
    setSavingSummary(false);
    setView("summary");
  }


  const inputStyle = { width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 10, color: T.text, fontFamily: "'Chakra Petch', sans-serif", fontSize: 34, fontWeight: 600, textAlign: "center", padding: "6px 8px", outline: "none", boxSizing: "border-box" };
  const smallBtn = { background: "none", border: `1px solid ${T.line}`, color: T.dim, borderRadius: BTN_RADIUS, padding: "4px 10px", fontSize: 12, whiteSpace: "nowrap", ...BTN_TEXT };
  const arrowBtn = (disabled) => ({ width: 34, height: 34, borderRadius: BTN_RADIUS, border: `1px solid ${T.line}`, background: T.surface, color: disabled ? tc("#3B4049") : T.dim, fontSize: 16, flexShrink: 0, cursor: disabled ? "default" : "pointer" });
  const frame = { width: "100%", maxWidth: 400, background: T.bg, height: "100%", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" };
  const outer = { height: "100dvh", background: "#0A0B0D", display: "flex", justifyContent: "center", overflow: "hidden" };

  // Same filter as the template builder and program setup (lib lives in
  // ExercisePicker), so search and muscle matching can't drift between
  // the three pickers.
  function filteredLibrary(exclude) {
    return filterLibrary(library, { search: pickerSearch, muscleFilter, equipFilter, performedFilter, sourceFilter, exclude });
  }

  // ---------- Loading / error states ----------
  // Guards every view below, since they all assume `workout` and `library`
  // are populated. Shown while the boot effect is fetching from Supabase.
  if (bootError) {
    return (
      <div style={{ minHeight: "100dvh", background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ maxWidth: 320, textAlign: "center" }}>
          <div style={{ color: T.accent, fontWeight: 700, marginBottom: 8 }}>Couldn't load your workout</div>
          <div style={{ color: T.dim, fontSize: 13 }}>{bootError}</div>
        </div>
      </div>
    );
  }
  if (booting || !workoutId) {
    return <LoadingScreen />;
  }

  // ---------- Generator view ----------
  if (view === "generator") {
    const genQ = genSearch.toLowerCase();
    const muscleNameMode = getPrefs().muscleNameMode;
    const genMuscleQ = genMuscleSearch.toLowerCase();
    const candidates = library.filter((l) => genMuscles.some((m) => exerciseMatchesOption(l, m, muscleNameMode)) && (
      !genQ || l.name.toLowerCase().includes(genQ) || (l.aliases || []).some((a) => a.toLowerCase().includes(genQ)) || l.equipment.toLowerCase().includes(genQ)
    ));
    // Targetable muscles at the active tier (Full Body/Neck excluded).
    const muscleOptions = muscleOptionsForMode(muscleNameMode, { excludeCategories: NON_TARGET_CATEGORIES });
    const optionFor = (key) => muscleOptions.find((o) => o.key === key) || optionForKey(key, muscleNameMode);
    return (
      <div style={outer}>
        <style>{`button { cursor: pointer; } input:focus { border-color: ${T.accent} !important; }`}</style>
        <div style={frame}>
          <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8 }}>
            <button onClick={() => setView("workout")} aria-label="Back" style={smallBtn}>‹</button>
            <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 26, fontWeight: 700, color: T.text, textAlign: "center" }}>WORKOUT GENERATOR</div>
            <div style={{ width: 26 }} />
          </div>
          <div style={{ flex: 1, padding: 16, overflowY: "auto" }}>
            <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Split</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginBottom: 16 }}>
              {Object.keys(getSplits()).map((splitName) => {
                const active = isSplitActive(splitName, genMuscles, muscleNameMode);
                return (
                  <button key={splitName} onClick={() => applySplit(splitName)} style={{ padding: "9px 2px", fontSize: 13, fontWeight: 700, border: `1px solid ${active ? T.accent : T.line}`, background: active ? "rgba(196,163,90,0.15)" : T.surface, color: active ? T.text : T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                    {splitName}
                  </button>
                );
              })}
            </div>
            <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Target muscle groups</div>
            {genMuscles.length > 0 && (
              <>
                <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Selected</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}>
                  {genMuscles.map((m) => {
                    const opt = optionFor(m);
                    return (
                      <button key={m} onClick={() => toggleGenMuscle(m)} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "12px 6px", fontSize: 13, fontWeight: 600, border: `1px solid ${opt.color}`, background: `${opt.color}22`, color: T.text, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>{genMuscles.length > 0 ? "Available" : "All muscle groups"}</div>
            {muscleNameMode !== "generic" && (
              <input
                autoComplete="off"
                value={genMuscleSearch}
                onChange={(e) => setGenMuscleSearch(e.target.value)}
                placeholder="Search muscle groups…"
                style={{ width: "100%", background: T.surface, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 13, padding: "8px 10px", outline: "none", boxSizing: "border-box", marginBottom: 8 }}
              />
            )}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 20 }}>
              {muscleOptions.filter((o) => !genMuscles.includes(o.key)).filter((o) => !genMuscleQ || o.label.toLowerCase().includes(genMuscleQ)).map((o) => (
                <button key={o.key} onClick={() => toggleGenMuscle(o.key)} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, padding: "12px 6px", fontSize: 13, fontWeight: 600, border: `1px solid ${T.line}`, background: T.surface, color: T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                  {o.label}
                </button>
              ))}
            </div>
            {genMuscles.length > 0 && (
              <>
                <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Pick preferred exercises</div>
                <div style={{ fontSize: 12, color: T.dim, marginBottom: 8 }}>Tap in order of preference.</div>
                <input
                  autoComplete="off"
                  value={genSearch}
                  onChange={(e) => setGenSearch(e.target.value)}
                  placeholder="Search within selected muscle groups…"
                  style={{ width: "100%", background: T.surface, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 13, padding: "8px 10px", outline: "none", boxSizing: "border-box", marginBottom: 8 }}
                />
                <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 6, marginBottom: 20 }}>
                  {candidates.length === 0 && <div style={{ fontSize: 13, color: T.dim, padding: "8px 6px" }}>No matches.</div>}
                  {(() => {
                    const renderRow = (l) => {
                      const rank = genPicks.indexOf(l.id);
                      return (
                        <ExerciseRow key={l.name} l={l} onClick={() => toggleGenPick(l.id)}
                          badge={<div style={{ width: 22, height: 22, borderRadius: 7, background: rank >= 0 ? T.accent : T.surface2, color: rank >= 0 ? T.bg : T.dim, fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{rank >= 0 ? rank + 1 : "·"}</div>} />
                      );
                    };
                    const performed = candidates.filter((l) => l.sessions > 0);
                    const unperformed = candidates.filter((l) => !(l.sessions > 0));
                    return (
                      <>
                        {performed.length > 0 && (
                          <>
                            <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 1, padding: "6px 4px 4px" }}>Previously performed</div>
                            {performed.map(renderRow)}
                          </>
                        )}
                        {unperformed.length > 0 && (
                          <>
                            <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 1, padding: "10px 4px 4px" }}>Unperformed</div>
                            {unperformed.map(renderRow)}
                          </>
                        )}
                      </>
                    );
                  })()}
                </div>
              </>
            )}
            {genPicks.length > 0 && (
              <>
                <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Training focus</div>
                <div style={{ marginBottom: 14 }}>
                  {Object.entries(IDEOLOGIES).map(([name, v]) => {
                    const selected = genIdeology === name;
                    return (
                      <button key={name} onClick={() => setGenIdeology(name)} style={{ display: "block", width: "100%", textAlign: "left", background: selected ? "rgba(196,163,90,0.12)" : T.surface, border: `1px solid ${selected ? T.accent : T.line}`, borderRadius: 10, padding: "10px 12px", marginBottom: 6 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{name} <span style={{ color: T.dim, fontWeight: 400 }}>· {v.low}-{v.high} reps</span></div>
                        <div style={{ fontSize: 12, color: T.dim, lineHeight: 1.4, marginTop: 2 }}>{v.desc}</div>
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Sets per exercise</div>
                <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 8 }}>
                  <button onClick={() => setGenSets(Math.max(1, genSets - 1))} style={{ width: 40, height: 40, border: `1px solid ${T.line}`, background: T.surface, color: T.text, fontSize: 20, fontWeight: 700, borderRadius: BTN_RADIUS }}>−</button>
                  <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 26, fontWeight: 700, color: T.text, minWidth: 28, textAlign: "center" }}>{genSets}</div>
                  <button onClick={() => setGenSets(Math.min(8, genSets + 1))} style={{ width: 40, height: 40, border: `1px solid ${T.line}`, background: T.surface, color: T.text, fontSize: 20, fontWeight: 700, borderRadius: BTN_RADIUS }}>+</button>
                </div>
              </>
            )}
          </div>
          <div style={{ padding: 16, borderTop: `1px solid ${T.line}`, background: T.surface }}>
            <button onClick={generateWorkout} disabled={genPicks.length === 0} style={{ width: "100%", padding: "15px 0", border: "none", background: genPicks.length === 0 ? T.surface2 : T.accent, color: genPicks.length === 0 ? T.dim : T.bg, fontSize: 17, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
              {genPicks.length === 0 ? "Pick at least one exercise" : `Generate workout (${genPicks.length} picked, ${genSets} sets each)`}
            </button>
            <div style={{ fontSize: 11, color: T.dim, textAlign: "center", marginTop: 8 }}>This replaces the current workout.</div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Manage view ----------
  if (view === "manage") {
    const inWorkout = new Set(workout.map((w) => w.name));
    const list = filteredLibrary(inWorkout);
    return (
      <div style={outer}>
        <style>{`button { cursor: pointer; } input:focus { border-color: ${T.accent} !important; }`}</style>
        <div style={frame}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "14px 12px 10px", borderBottom: `1px solid ${T.line}` }}>
            <button onClick={handleManageBack} aria-label="Back" style={{ width: 44, height: 44, borderRadius: 10, background: "transparent", border: "none", color: T.text, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><IconChevronLeft size={22} /></button>
            <div style={{ flex: 1, minWidth: 0, fontFamily: "'Chakra Petch', sans-serif", fontSize: 24, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Edit Workout</div>
            <button onClick={finishEditing} style={{ height: 40, padding: "0 16px", border: "none", background: tc("#C4A35A"), color: T.bg, fontSize: 17, fontWeight: 700, flexShrink: 0, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Done</button>
          </div>
          <div style={{ flex: 1, padding: 16, overflowY: "auto", display: "flex", flexDirection: "column" }}>
            {workout.length === 0 && (
              <div style={{ color: T.dim, fontSize: 14, textAlign: "center", padding: 20, border: `1px dashed ${T.line}`, borderRadius: 14, marginBottom: 10 }}>
                No exercises yet.
              </div>
            )}
            {linkingFrom !== null && (
              <div style={{ background: "rgba(196,163,90,0.1)", border: `1px solid ${T.accent}`, borderRadius: 12, padding: "8px 8px 8px 12px", marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Tap Superset on another exercise</span>
                <button onClick={() => setLinkingFrom(null)} style={{ height: 36, padding: "0 12px", border: `1px solid ${T.line}`, background: "none", color: T.text, fontSize: 14, flexShrink: 0, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Cancel</button>
              </div>
            )}
            {workout.map((w, i) => {
              const linkedNext = w.supersetGroup != null && workout[i + 1]?.supersetGroup === w.supersetGroup;
              const restSecs = w.restSeconds || getPrefs().restSeconds;
              const warmRestSecs = w.warmupRestSeconds || getPrefs().warmupRestSeconds;
              return (
                <div key={i} ref={(el) => (rowRefs.current[i] = el)} style={{ position: "relative", marginBottom: linkedNext ? 4 : 10, opacity: dragIndex === i ? 0.5 : 1 }}>
                  {dragIndex !== null && dragOverIndex === i && dragIndex > i && (
                    <div style={{ position: "absolute", left: 8, right: 8, top: -6, height: 3, borderRadius: 2, background: T.accent }} />
                  )}
                  {dragIndex !== null && dragOverIndex === i && dragIndex < i && (
                    <div style={{ position: "absolute", left: 8, right: 8, bottom: -6, height: 3, borderRadius: 2, background: T.accent }} />
                  )}
                  {w.supersetGroup != null && (i === 0 || workout[i - 1]?.supersetGroup !== w.supersetGroup) && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: T.accent, textTransform: "uppercase", letterSpacing: 1, margin: "2px 4px 6px" }}>Superset</div>
                  )}
                  <EditWorkoutCard
                    w={w}
                    expanded={manageExpanded === i}
                    onToggleExpand={() => setManageExpanded(manageExpanded === i ? null : i)}
                    onDragStart={(e) => { setManageExpanded(null); startRowDrag(i, e); }}
                    isFavorite={favoriteIds.has(w.id)}
                    loggedSets={allSets[i] || []}
                    showLoggedSets={expandedSetsFor === i}
                    onToggleLoggedSets={() => setExpandedSetsFor(expandedSetsFor === i ? null : i)}
                    onDeleteSet={(j) => deleteLoggedSet(i, j)}
                    formatSet={(s) => `${formatWeight(s.weight, unit)} ${unit} × ${s.reps}${s.rir != null ? ` · RIR ${s.rir}` : ""}`}
                    onAdjustPlanned={(n) => adjustPlanned(i, n)}
                    onAdjustWarmup={(n) => adjustWarmupPlanned(i, n)}
                    restSeconds={restSecs}
                    restCustom={w.restSeconds != null}
                    onAdjustRest={(n) => adjustRest(i, n)}
                    showWarmupRest={getPrefs().warmupRestEnabled && (w.plannedWarmup || 0) > 0}
                    warmupRestSeconds={warmRestSecs}
                    warmupRestCustom={w.warmupRestSeconds != null}
                    onAdjustWarmupRest={(n) => adjustWarmupRest(i, n)}
                    onFavorite={() => toggleFavorite(w.id)}
                    onReplace={() => { setPickerFor(pickerFor === i ? null : i); setPickerSearch(""); }}
                    onSuperset={() => (w.supersetGroup != null ? unlinkSuperset(i) : toggleSupersetLink(i))}
                    inSuperset={w.supersetGroup != null}
                    linking={linkingFrom === i}
                    onRemove={() => { setManageExpanded(null); removeExercise(i); }}
                  />
                </div>
              );
            })}
            <button onClick={() => { setPickerFor("add"); setPickerSearch(""); }} style={{ marginTop: 4, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 52, border: `1px solid ${T.line}`, background: T.surface, color: T.text, fontSize: 18, fontWeight: 700, flexShrink: 0, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
              <IconPlus size={16} /> Add exercises
            </button>
          </div>
        </div>
        {typeof pickerFor === "number" && (
          <div style={{ position: "absolute", inset: 0, background: T.bg, zIndex: 20, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8 }}>
              <button onClick={closePicker} aria-label="Close" style={smallBtn}>‹</button>
              <div style={{ textAlign: "center", minWidth: 0 }}>
                <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 22, fontWeight: 700, color: T.text }}>REPLACE EXERCISE</div>
                <div style={{ fontSize: 11, color: T.dim, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Currently: {workout[pickerFor]?.short || workout[pickerFor]?.name}</div>
              </div>
              <div />
            </div>
            <div style={{ flex: 1, padding: 16, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0 }}>
              <ExercisePicker
                list={filteredLibrary(inWorkout)}
                search={pickerSearch} onSearchChange={setPickerSearch}
                muscleFilter={muscleFilter} onToggleMuscle={(m) => setMuscleFilter(muscleFilter.includes(m) ? muscleFilter.filter((x) => x !== m) : [...muscleFilter, m])} onApplySplit={applyPickerSplit}
                equipFilter={equipFilter} onToggleEquip={(eq) => setEquipFilter(equipFilter.includes(eq) ? equipFilter.filter((x) => x !== eq) : [...equipFilter, eq])}
                performedFilter={performedFilter} onSetPerformed={setPerformedFilter}
                sourceFilter={sourceFilter} onSetSource={setSourceFilter}
                showFilters={showPickerFilters} onToggleFilters={() => setShowPickerFilters(!showPickerFilters)}
                onPick={(l) => replaceExercise(pickerFor, l)}
                replaceFor={library.find((l) => l.id === workout[pickerFor]?.id) || workout[pickerFor]}
                fillHeight
                onToggleFavorite={toggleFavorite}
                onCreateCustom={() => { pendingCustomPick.current = (l) => replaceExercise(pickerFor, l); setShowCreateCustom(true); }}
              />
            </div>
            {allSets[pickerFor]?.length > 0 && (
              <div style={{ padding: "12px 16px", borderTop: `1px solid ${T.line}`, background: T.surface }}>
                <div style={{ fontSize: 12, color: T.accent, textAlign: "center" }}>
                  Replacing clears the {allSets[pickerFor].length} set{allSets[pickerFor].length > 1 ? "s" : ""} already logged today.
                </div>
              </div>
            )}
          </div>
        )}
        {pickerFor === "add" && (
          <div style={{ position: "absolute", inset: 0, background: T.bg, zIndex: 20, display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8 }}>
              <button onClick={closePicker} aria-label="Close" style={smallBtn}>‹</button>
              <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 22, fontWeight: 700, color: T.text, textAlign: "center" }}>
                ADD EXERCISES{pickerMultiSelected.length > 0 ? ` (${pickerMultiSelected.length})` : ""}
              </div>
              <div />
            </div>
            <div style={{ flex: 1, padding: 16, overflow: "hidden", display: "flex", flexDirection: "column", minHeight: 0 }}>
              <ExercisePicker
                list={list}
                search={pickerSearch} onSearchChange={setPickerSearch}
                muscleFilter={muscleFilter} onToggleMuscle={(m) => setMuscleFilter(muscleFilter.includes(m) ? muscleFilter.filter((x) => x !== m) : [...muscleFilter, m])} onApplySplit={applyPickerSplit}
                equipFilter={equipFilter} onToggleEquip={(eq) => setEquipFilter(equipFilter.includes(eq) ? equipFilter.filter((x) => x !== eq) : [...equipFilter, eq])}
                performedFilter={performedFilter} onSetPerformed={setPerformedFilter}
                sourceFilter={sourceFilter} onSetSource={setSourceFilter}
                showFilters={showPickerFilters} onToggleFilters={() => setShowPickerFilters(!showPickerFilters)}
                onPick={addExercise}
                multiSelect
                fillHeight
                selectedIds={new Set(pickerMultiSelected.map((p) => p.id))}
                onToggleSelect={togglePickerSelect}
                onToggleFavorite={toggleFavorite}
                onCreateCustom={() => { pendingCustomPick.current = (l) => togglePickerSelect(l); setShowCreateCustom(true); }}
              />
            </div>
            <div style={{ padding: 16, borderTop: `1px solid ${T.line}`, background: T.surface }}>
              <button
                onClick={addSelectedExercises}
                disabled={pickerMultiSelected.length === 0 || addingExercises}
                style={{ width: "100%", padding: "14px 0", border: "none", background: pickerMultiSelected.length === 0 || addingExercises ? T.surface2 : T.accent, color: pickerMultiSelected.length === 0 || addingExercises ? T.dim : T.bg, fontSize: 16, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
              >
                {addingExercises
                  ? "Adding…"
                  : pickerMultiSelected.length === 0
                  ? "Select exercises to add"
                  : `Add ${pickerMultiSelected.length} exercise${pickerMultiSelected.length > 1 ? "s" : ""}`}
              </button>
            </div>
          </div>
        )}
        {showCreateCustom && (
          <CustomExerciseModal
            onClose={() => setShowCreateCustom(false)}
            onCreate={handleCreateCustomExercise}
            initialName={pickerSearch}
            library={library}
            onUseExisting={(ex) => { if (pendingCustomPick.current) pendingCustomPick.current(ex); }}
          />
        )}
        {discardNewWorkoutConfirm && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 55, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
            <div style={{ width: "100%", maxWidth: 340, background: T.surface, border: `1px solid ${T.accent}`, borderRadius: 14, padding: 16 }}>
              <div style={{ color: T.danger, fontSize: 15, fontWeight: 700, marginBottom: 4 }}>Discard this workout?</div>
              <div style={{ color: T.dim, fontSize: 13, marginBottom: 14, lineHeight: 1.4 }}>
                {(() => {
                  const n = workout.length + pickerMultiSelected.length;
                  return `${n} exercise${n === 1 ? "" : "s"} added so far will be permanently deleted. This can't be undone.`;
                })()}
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setDiscardNewWorkoutConfirm(false)} style={{ flex: 1, padding: "12px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 16, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Keep going</button>
                <button onClick={handleDiscardNewWorkout} disabled={discardingNewWorkout} style={{ flex: 2, padding: "12px 0", border: "none", background: T.danger, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                  {discardingNewWorkout ? "Deleting…" : "Yes, discard it"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---------- Summary view ----------
  if (view === "summary") {
    if (!summaryCompletedAtRef.current) summaryCompletedAtRef.current = new Date().toISOString();
    const totalSets = allSets.flat().length;
    const totalWorkingSets = allSets.flat().filter((s) => !s.isWarmup).length;
    const totalWarmupSets = totalSets - totalWorkingSets;
    const totalVolume = Math.round(allSets.flat().filter((s) => !s.isWarmup).reduce((v, s) => v + s.weight * s.reps, 0));
    const durationMin = Math.max(1, Math.round((Date.now() - startTime.current) / 60000));
    const dateStr = new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

    // Gather per-exercise PR flags and the single best e1RM of the session
    // (used as the "current strength" input to the DOTS score below).
    // PRs are judged on working sets only on both sides — a warmup set's
    // lighter e1RM shouldn't mask a true PR, and a warmup set showing up
    // as last week's "final set" shouldn't set the two-for-two bar.
    let prCount = 0;
    let bestE1RMOverall = 0;
    const exerciseRows = workout.map((w, i) => {
      const exSets = allSets[i];
      // Only exercises actually worked (a working set with reps) appear.
      if (!exSets.some((x) => !x.isWarmup && (x.reps || 0) > 0)) return null;
      const workingSets = exSets.filter((s) => !s.isWarmup);
      const lastWorkingSets = w.lastWeek.filter((s) => !s.isWarmup);
      const bestToday = workingSets.reduce((m, s) => Math.max(m, e1RM(s.weight, s.reps, s.rir)), 0);
      bestE1RMOverall = Math.max(bestE1RMOverall, bestToday);
      const bestLast = lastWorkingSets.reduce((m, s) => Math.max(m, e1RM(s.weight, s.reps, s.rir)), 0);
      const hasHistory = lastWorkingSets.length > 0;
      const delta = bestToday - bestLast;
      const isPR = hasHistory && delta > 0.5;
      if (isPR) prCount++;
      const finalToday = workingSets[workingSets.length - 1];
      const finalLast = lastWorkingSets[lastWorkingSets.length - 1];
      const twoForTwo = finalToday && finalLast && finalToday.reps >= finalLast.reps + 2;
      return { w, i, exSets, bestToday, bestLast, hasHistory, delta, isPR, twoForTwo };
    });

    const bestE1RMLb = toCanonical(bestE1RMOverall, unit);
    const bodyweightLb = profile ? toCanonical(profile.weight, profile.weight_unit || unit) : null;
    const dots = profile ? computeDOTS(bestE1RMLb, bodyweightLb, profile.gender) : null;
    const band = dotsBand(dots);
    const scorePref = getPrefs().scoreDisplay;

    const facts = [];
    if (prCount > 0) facts.push(`${prCount} exercise${prCount === 1 ? "" : "s"} hit a new e1RM PR today.`);
    if (streakAfter !== null && streakAfter > 1) facts.push(`You're on a ${streakAfter}-day streak.`);
    if (totalVolume > 0) facts.push(`Total volume moved: ${totalVolume.toLocaleString()} ${unit}.`);

    return (
      <div style={outer}>
        <style>{`button { cursor: pointer; }`}</style>
        <div style={frame}>
          <div style={{ padding: "22px 16px 6px" }}>
            <div style={{ color: T.dim, fontSize: 13 }}>{dateStr}</div>
            <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 32, fontWeight: 700, color: T.text, lineHeight: 1.05 }}>Workout complete</div>
          </div>

          <div style={{ flex: 1, padding: "0 16px 16px", overflowY: "auto" }}>
            <div style={{ display: "flex", gap: 8, padding: "14px 0" }}>
              {[
                { label: "Sets", value: totalWorkingSets, sub: totalWarmupSets > 0 ? `+${totalWarmupSets} warmup` : null },
                { label: "Volume", value: `${totalVolume.toLocaleString()} ${unit}` },
                { label: "Duration", value: `${durationMin} min` },
              ].map((s) => (
                <div key={s.label} style={{ flex: 1, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: "10px 8px", textAlign: "center" }}>
                  <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 22, fontWeight: 700, color: T.text }}>{s.value}</div>
                  <div style={{ fontSize: 12, color: T.dim }}>{s.label}</div>
                  {s.sub && <div style={{ fontSize: 10, color: T.dim, marginTop: 1 }}>{s.sub}</div>}
                </div>
              ))}
            </div>

            {facts.length > 0 && (
              <div style={{ marginBottom: 14, background: "rgba(106,158,128,0.1)", border: `1px solid ${T.green}`, borderRadius: 12, padding: 12 }}>
                {facts.map((f, idx) => (
                  <div key={idx} style={{ fontSize: 13, color: tc("#82AD93"), marginBottom: idx < facts.length - 1 ? 4 : 0, display: "flex", alignItems: "center", gap: 6 }}><IconCheck size={12} /> {f}</div>
                ))}
              </div>
            )}

            {(prResults.weight.length + prResults.reps.length + prResults.volume.length) > 0 && (
              <div style={{ marginBottom: 14, background: T.surface, border: `1px solid ${tc("#D8BF83")}`, borderRadius: 12, padding: 12 }}>
                <div style={{ fontSize: 13, color: T.dim, marginBottom: 8 }}>Personal records <span style={{ fontSize: 12 }}>· tap to see</span></div>
                <div style={{ display: "flex", gap: 8 }}>
                  {[
                    { key: "weight", label: "Weight", list: prResults.weight, unit },
                    { key: "reps", label: "Reps", list: prResults.reps, unit: "reps" },
                    { key: "volume", label: "Volume", list: prResults.volume, unit },
                  ].map((cat) => (
                    <button
                      key={cat.key}
                      onClick={() => cat.list.length > 0 && setExpandedPR(expandedPR === cat.key ? null : cat.key)}
                      disabled={cat.list.length === 0}
                      style={{
                        flex: 1, background: expandedPR === cat.key ? "rgba(255,209,102,0.18)" : T.surface2,
                        border: `1px solid ${cat.list.length > 0 ? tc("#D8BF83") : T.line}`, borderRadius: 10, padding: "10px 6px", textAlign: "center",
                        opacity: cat.list.length === 0 ? 0.4 : 1,
                      }}
                    >
                      <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 22, fontWeight: 700, color: cat.list.length > 0 ? tc("#D8BF83") : T.dim }}>{cat.list.length}</div>
                      <div style={{ fontSize: 11.5, color: T.dim }}>{cat.label} PR{cat.list.length === 1 ? "" : "s"}</div>
                    </button>
                  ))}
                </div>
                {expandedPR && (
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                    {{ weight: prResults.weight, reps: prResults.reps, volume: prResults.volume }[expandedPR].map((pr, idx) => (
                      <div key={idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, padding: "4px 0", borderTop: idx > 0 ? `1px solid ${T.line}` : "none" }}>
                        <span style={{ color: T.text }}>{pr.name}</span>
                        <span style={{ color: tc("#D8BF83"), fontWeight: 700 }}>
                          {expandedPR === "reps" ? `${pr.value} reps` : `${pr.value} ${unit}`}
                          {pr.previous > 0 && <span style={{ color: T.dim, fontWeight: 400 }}> (prev {pr.previous}{expandedPR === "reps" ? "" : ` ${unit}`})</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div style={{ fontSize: 13, color: T.dim, margin: "4px 0 6px" }}>Exercises <span style={{ fontSize: 12 }}>· tap for sets</span></div>
            {exerciseRows.map((row) => {
              if (!row) return null;
              const { w, i, exSets, bestToday, delta, hasHistory, isPR, twoForTwo } = row;
              const open = summaryOpenEx.has(i);
              const deltaColor = delta > 0.5 ? T.green : delta < -0.5 ? T.accent : T.dim;
              return (
                <div key={i} style={{ background: T.surface, border: `1px solid ${isPR ? tc("#D8BF83") : T.line}`, borderRadius: 12, marginBottom: 8, overflow: "hidden" }}>
                  <button
                    onClick={() => setSummaryOpenEx((prev) => { const n = new Set(prev); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                    aria-expanded={open}
                    style={{ width: "100%", background: "none", border: "none", padding: "11px 12px", textAlign: "left", color: T.text }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <div style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 19, fontWeight: 700, color: T.text, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{w.name}</div>
                      <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                        {isPR && <span style={{ fontSize: 11, fontWeight: 700, color: tc("#D8BF83"), border: `1px solid ${tc("#D8BF83")}`, borderRadius: 999, padding: "2px 8px" }}>e1RM PR</span>}
                      {twoForTwo && <span style={{ fontSize: 11, fontWeight: 700, color: tc("#82AD93"), border: `1px solid ${T.green}`, borderRadius: 999, padding: "2px 8px" }}>Progress +2</span>}
                    
                      </div>
                    </div>
                    <div style={{ fontSize: 12.5, color: T.dim, marginTop: 3, display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <span>
                        e1RM {Math.round(bestToday)} {unit}
                        {currentDeload(w) && currentDeload(w).reason !== "heavy" ? <span style={{ color: tc("#82AD93") }}> · backing off</span> : hasHistory ? <span style={{ color: deltaColor }}> · {delta > 0 ? "+" : ""}{Math.round(delta)} vs last</span> : <span> · first session</span>}
                      </span>
                      <span style={{ whiteSpace: "nowrap" }}>{exSets.length} set{exSets.length === 1 ? "" : "s"} {open ? "▴" : "▾"}</span>
                    </div>
                  </button>
                  {open && (
                    <div style={{ padding: "0 12px 12px" }}>
                      {w.notes && <div style={{ fontSize: 12, color: T.dim, fontStyle: "italic", marginBottom: 6 }}>Note: {w.notes}</div>}
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {exSets.map((s, j) => (
                      <div key={j} style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: T.text }}>
                        <span style={{ color: s.isWarmup ? tc("#D9894A") : T.dim }}>{s.isWarmup ? setLabels(exSets)[j] : `Set ${setLabels(exSets)[j]}${j >= plannedOf(w) ? " (extra)" : ""}`}</span>
                        <span style={{ fontFamily: "'Saira Condensed', sans-serif", fontWeight: 600 }}>{s.weight} {unit} x {s.reps} <span style={{ color: T.dim, fontWeight: 400 }}>@ RIR {s.rir}</span></span>
                      </div>
                    ))}
                  </div>
                    </div>
                  )}
                </div>
              );
            })}
            {scorePref !== "none" && (
            <div style={{ background: T.surface, border: `1px dashed ${T.line}`, borderRadius: 12, padding: "10px 12px" }}>
              {scorePref === "percentile" ? (
                percentile === null ? (
                  <div style={{ fontSize: 12, color: T.dim }}>
                    Percentile needs more DeltaLog users with a completed lift and a full profile to be meaningful yet. Switch to DOTS in Settings for a formula-based score instead.
                  </div>
                ) : (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, color: T.dim }}>
                    <span>DeltaLog percentile</span>
                    <span style={{ color: T.text, fontWeight: 700 }}>
                      {percentile === undefined ? "Calculating…" : <>{percentile}<span style={{ fontSize: 11, fontWeight: 400 }}>th</span></>}
                    </span>
                  </div>
                )
              ) : dots !== null ? (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, color: T.dim }}>
                  <span>DOTS score (best lift today)</span>
                  <span style={{ color: T.text, fontWeight: 700 }}>{dots} <span style={{ color: T.dim, fontWeight: 400 }}>· {band}</span></span>
                </div>
              ) : (
                <div style={{ fontSize: 12, color: T.dim }}>
                  {profile && profile.gender === "Other"
                    ? "DOTS scoring isn't available for the gender option on your profile."
                    : "Add your gender and weight in Settings to see a DOTS strength score."}
                </div>
              )}
              <div style={{ fontSize: 10, color: T.dim, marginTop: 4 }}>
                {scorePref === "percentile"
                  ? "Computed from other DeltaLog users' all-time best lifts. Switch to DOTS in Settings for a formula-based score instead."
                  : "A rough, widely-used reference band, not a real percentile. Switch to DeltaLog Percentile in Settings to see how you rank against other users."}
              </div>
            </div>
            )}
          </div>
          <div style={{ padding: 16, borderTop: `1px solid ${T.line}`, background: T.surface, display: "flex", gap: 8 }}>
            <button onClick={() => setShowExportImage(true)} aria-label="Save as image" style={{ flex: "0 0 auto", padding: "0 16px", border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 15, fontWeight: 600, display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", ...BTN_TEXT, borderRadius: BTN_RADIUS }}><IconImage size={15} /> Image</button>
            <button onClick={onFinished} style={{ flex: 1, padding: "15px 0", border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_HERO }}>Done</button>
          </div>
        </div>
        {showExportImage && (
          <ExportWorkoutModal
            userId={user.id}
            data={{
              workoutId,
              completedAt: summaryCompletedAtRef.current,
              dateLabel: dateStr,
              unit,
              totalSets: totalWorkingSets,
              totalVolume,
              durationMin,
              bodyWeight: bodyWeightInput ? parseFloat(bodyWeightInput) : null,
              photoUrl: progressPhotoPreview || null,
              muscleMap: { primary: livePrimary, secondary: liveSecondary, nameMode: muscleNameMode },
              exercises: exerciseRows.filter(Boolean).map((row) => {
                const labels = setLabels(row.exSets);
                return {
                  exerciseId: row.w.id,
                  name: row.w.short || row.w.name,
                  muscleGroup: row.w.muscle,
                  sets: row.exSets.map((s, j) => ({ label: labels[j], weight: s.weight, reps: s.reps, rir: s.rir, isWarmup: !!s.isWarmup })),
                };
              }),
            }}
            onClose={() => setShowExportImage(false)}
          />
        )}
      </div>
    );
  }

  // ---------- Post-workout capture (body weight + notes) ----------
  if (view === "postWorkout") {
    // Check-in (v1.14.0): same three optional fields and save path as
    // before, laid out so most days it's one tap. Bodyweight shows your
    // last logged weight; the steppers start from it, and "Same as last"
    // logs it explicitly. Nothing is logged unless you touch it, so the
    // bodyweight chart doesn't fill with repeats of an old number.
    const bwUnit = (profile && profile.weight_unit) || getPrefs().units;
    const lastBw = profile && profile.weight ? Number(profile.weight) : null;
    const bwStep = bwUnit === "kg" ? 0.1 : 0.2;
    const bumpBw = (dir) => {
      const base = bodyWeightInput !== "" ? parseFloat(bodyWeightInput) : lastBw;
      if (base == null || isNaN(base)) return;
      setBodyWeightInput(String(Math.round((base + dir * bwStep) * 10) / 10));
    };
    const ciSets = allSets.flat();
    const ciVolume = Math.round(ciSets.filter((x) => !x.isWarmup).reduce((v, x) => v + x.weight * x.reps, 0));
    const ciMinutes = Math.max(1, Math.round((Date.now() - startTime.current) / 60000));
    const stepBtn = { width: 44, height: 44, borderRadius: BTN_RADIUS, border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 20, flexShrink: 0 };
    const ciRow = { width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 50, padding: "0 2px", background: "none", border: "none", borderBottom: `1px solid ${T.line}`, color: T.text, fontSize: 14.5, textAlign: "left" };
    return (
      <div style={outer}>
        <style>{`button { cursor: pointer; } input:focus, textarea:focus { border-color: ${T.accent} !important; }`}</style>
        <div style={frame}>
          <div style={{ flex: 1, padding: "24px 16px 16px", overflowY: "auto" }}>
            <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 32, fontWeight: 700, color: T.text, lineHeight: 1 }}>Nice work</div>
            <div style={{ color: T.dim, fontSize: 13.5, marginTop: 6 }}>{ciMinutes} min · {ciSets.length} set{ciSets.length === 1 ? "" : "s"} · {ciVolume.toLocaleString()} {unit}</div>

            <div style={{ marginTop: 20, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 14, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: 13, color: T.dim }}>Body weight</span>
                {lastBw != null && bodyWeightInput === "" && (
                  <button onClick={() => setBodyWeightInput(String(lastBw))} style={{ background: "none", border: "none", color: T.accent, fontSize: 12.5, fontWeight: 600, padding: 4 }}>Same as last</button>
                )}
                {bodyWeightInput !== "" && (
                  <button onClick={() => setBodyWeightInput("")} style={{ background: "none", border: "none", color: T.dim, fontSize: 12.5, padding: 4 }}>Clear</button>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                <button onClick={() => bumpBw(-1)} aria-label="Decrease body weight" style={stepBtn}>−</button>
                <input
                  inputMode="decimal"
                  value={bodyWeightInput}
                  onChange={(e) => setBodyWeightInput(e.target.value.replace(/[^0-9.]/g, ""))}
                  placeholder={lastBw != null ? String(lastBw) : "—"}
                  aria-label={`Body weight in ${bwUnit}`}
                  style={{ flex: 1, minWidth: 0, background: "none", border: `1px solid ${bodyWeightInput !== "" ? T.line : "transparent"}`, borderRadius: 10, color: T.text, fontFamily: "'Chakra Petch', sans-serif", fontSize: 38, fontWeight: 700, textAlign: "center", padding: "4px 6px", outline: "none", boxSizing: "border-box" }}
                />
                <button onClick={() => bumpBw(1)} aria-label="Increase body weight" style={stepBtn}>+</button>
              </div>
              <div style={{ fontSize: 12, color: T.dim, textAlign: "center", marginTop: 6, lineHeight: 1.4 }}>
                {bodyWeightInput !== "" ? `Logging ${bodyWeightInput} ${bwUnit} · feeds your strength score` : lastBw != null ? `Last logged ${lastBw} ${bwUnit} · not logging today` : `Optional · feeds your strength score`}
              </div>
            </div>

            <div style={{ marginTop: 10, borderTop: `1px solid ${T.line}` }}>
              <button onClick={() => setShowCiPhoto(!showCiPhoto)} style={ciRow} aria-expanded={showCiPhoto}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}><IconCamera size={15} /> Progress photo</span>
                <span style={{ color: progressPhotoPreview ? T.green : T.dim, fontSize: 13 }}>{progressPhotoPreview ? "Added" : "Add ›"}</span>
              </button>
              {(showCiPhoto || progressPhotoPreview) && (
                <div style={{ padding: "10px 0 12px", borderBottom: `1px solid ${T.line}` }}>
            {progressPhotoPreview ? (
              <div style={{ position: "relative", marginBottom: 4 }}>
                <img src={progressPhotoPreview} alt="Progress preview" style={{ width: "100%", maxHeight: 260, objectFit: "cover", borderRadius: 12, border: `1px solid ${T.line}` }} />
                <button
                  onClick={() => { setProgressPhotoFile(null); setProgressPhotoPreview(null); }}
                  aria-label="Remove photo"
                  style={{ position: "absolute", top: 8, right: 8, background: `${T.surface}CC`, border: `1px solid ${T.line}`, color: T.text, borderRadius: 999, width: 28, height: 28, fontSize: 14 }}
                ><IconX size={13} /></button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, marginBottom: 4 }}>
                <label style={{ flex: 1, display: "block", padding: "14px 0", borderRadius: 12, border: `1px dashed ${T.line}`, textAlign: "center", color: T.dim, fontSize: 13, cursor: "pointer" }}>
                  <IconCamera size={14} /> Take Photo
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setProgressPhotoFile(f);
                      setProgressPhotoPreview(URL.createObjectURL(f));
                    }}
                    style={{ display: "none" }}
                  />
                </label>
                <label style={{ flex: 1, display: "block", padding: "14px 0", borderRadius: 12, border: `1px dashed ${T.line}`, textAlign: "center", color: T.dim, fontSize: 13, cursor: "pointer" }}>
                  <IconImage size={14} /> Choose from Library
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      setProgressPhotoFile(f);
                      setProgressPhotoPreview(URL.createObjectURL(f));
                    }}
                    style={{ display: "none" }}
                  />
                </label>
              </div>
            )}
                  <div style={{ fontSize: 11.5, color: T.dim, marginTop: 6 }}>Private to you.</div>
                </div>
              )}
              <button onClick={() => setShowCiNotes(!showCiNotes)} style={ciRow} aria-expanded={showCiNotes}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}><IconPencil size={14} /> Session notes</span>
                <span style={{ color: T.dim, fontSize: 13, maxWidth: "55%", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sessionNotesInput.trim() ? sessionNotesInput.trim() : "Add ›"}</span>
              </button>
              {showCiNotes && (
                <div style={{ padding: "10px 0 12px" }}>
                  <textarea
                    autoFocus
                    value={sessionNotesInput}
                    onChange={(e) => setSessionNotesInput(e.target.value)}
                    placeholder="Anything to remember for next time?"
                    rows={4}
                    style={{ width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 10, color: T.text, fontSize: 14, padding: "10px 12px", outline: "none", boxSizing: "border-box", resize: "vertical", fontFamily: "inherit" }}
                  />
                </div>
              )}
            </div>
          </div>
          <div style={{ padding: 16, borderTop: `1px solid ${T.line}`, background: T.surface }}>
            <button onClick={handleSavePostWorkout} disabled={savingSummary} style={{ width: "100%", padding: "16px 0", border: "none", background: savingSummary ? T.surface2 : T.accent, color: savingSummary ? T.dim : T.bg, fontSize: 18, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
              {savingSummary ? "Saving…" : "See summary"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------- Templates view ----------
  if (view === "templates") {
    return (
      <div style={outer}>
        <style>{`button { cursor: pointer; }`}</style>
        <div style={frame}>
          <div style={{ padding: "18px 16px 12px", borderBottom: `1px solid ${T.line}`, display: "grid", gridTemplateColumns: "auto 1fr auto", alignItems: "center", gap: 8 }}>
            <button onClick={() => setView("workout")} aria-label="Back" style={smallBtn}>‹</button>
            <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 26, fontWeight: 700, color: T.text, textAlign: "center" }}>TEMPLATES</div>
            <div style={{ width: 26 }} />
          </div>
          <div style={{ flex: 1, padding: 16, overflowY: "auto" }}>
            {templates === null && <InlineLoading />}
            {templates !== null && templates.length === 0 && (
              <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "24px 20px", border: `1px dashed ${T.line}`, borderRadius: 12 }}>
                No templates yet. Build a workout, then use "Save as Template" from the workout menu.
              </div>
            )}
            {templates?.map((t) => (
              <div key={t.id} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 12, padding: 14, marginBottom: 10, display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 18, fontWeight: 700, color: T.text }}>{t.name}</div>
                  <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>{t.groupName ? `${t.groupName} · ` : ""}{t.exerciseCount} exercise{t.exerciseCount === 1 ? "" : "s"}</div>
                </div>
                <button onClick={() => loadTemplate(t)} disabled={loadingTemplateId === t.id} style={{ padding: "10px 16px", border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                  {loadingTemplateId === t.id ? "Loading…" : "Use"}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------- Empty workout ----------
  if (workout.length === 0) {
    return (
      <div style={outer}>
        <style>{`button { cursor: pointer; }`}</style>
        <div style={frame}>
          <div style={{ padding: "16px 16px 0" }}>
            <button onClick={() => { discardWorkout(user.id, workoutId).catch(() => {}); clearSessionState(workoutId); onFinished(); }} aria-label="Back to home" style={smallBtn}>‹</button>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: 24, textAlign: "center" }}>
            <div style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 28, fontWeight: 700, color: T.text }}>Start a workout</div>
            <div style={{ color: T.dim, fontSize: 14, marginTop: 8, lineHeight: 1.5 }}>Build it yourself or start from one of your templates.</div>
            <button onClick={() => { setManageFromScratch(true); setView("manage"); }} style={{ width: "100%", maxWidth: 280, marginTop: 24, padding: "15px 0", border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_HERO }}>Start from scratch</button>
            <button onClick={openTemplates} style={{ width: "100%", maxWidth: 280, marginTop: 10, padding: "13px 0", border: `1px solid ${T.line}`, background: "none", color: T.text, fontSize: 16, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Use a Template</button>
            <div style={{ width: "100%", maxWidth: 280, marginTop: 10, padding: "13px 0", borderRadius: 12, border: `1px solid ${T.line}`, color: T.dim, fontSize: 15, opacity: 0.6, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}><IconBolt size={14} /> Generate workout <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5, border: `1px solid ${T.line}`, borderRadius: 999, padding: "2px 7px" }}>Coming soon</span></div>
            {savedWorkout && (
              <button onClick={handleResumePreviousSaved} disabled={resumingSaved} style={{ width: "100%", maxWidth: 280, marginTop: 18, padding: "13px 0", borderRadius: 12, border: `1px dashed ${T.accent}`, background: "rgba(196,163,90,0.08)", color: T.accent, fontSize: 15, fontWeight: 600 }}>
                {resumingSaved ? "Resuming…" : "Resume previous workout"}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------- Workout view ----------
  const machineFields = ["Seat height", "Bar height", "Cable height", "Arm setting"];
  const extraSetupFields = ex.setupFields.filter((f) => !machineFields.includes(f));
  const machineSetupSummary = [
    ...machineFields.filter((f) => machineFieldValue(f)).map((f) => `${f.split(" ")[0]} ${machineFieldValue(f)}`),
    ...extraSetupFields.filter((f) => ex.setup[f]).map((f) => `${f} ${ex.setup[f]}`),
  ].join(" · ");
  // What the one-line "Setup and notes" row says: everything if it fits,
  // else the note, else the machine, else that something is saved.
  const noteLine = (ex.notes || "").trim().replace(/\s*\n\s*/g, " · ");
  const machineLine = [activeMachine, machineSetupSummary].filter(Boolean).join(" · ");
  const setupSaved = !!(noteLine || machineLine);
  const setupLine = showMachineSetup || !setupSaved
    ? ["Setup and notes"]
    : [...new Set([[machineLine, noteLine].filter(Boolean).join(" · "), noteLine, machineLine && noteLine ? `${machineLine} · note saved` : "", machineLine].filter(Boolean)), "Setup and notes saved"];
  function clearMachineSetup() {
    if (activeMachine) {
      const machines = { ...(ex.setup["_machines"] || {}) };
      machines[activeMachine] = {};
      const nextSetup = { ...ex.setup, _machines: machines };
      setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
      saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't clear setup: ${err.message}`));
      return;
    }
    const nextSetup = { ...ex.setup };
    delete nextSetup["Seat height"]; delete nextSetup["Bar height"]; delete nextSetup["Cable height"]; delete nextSetup["Arm setting"];
    machineFields.forEach((f) => delete nextSetup[`${f}__text`]);
    setWorkout(workout.map((w, k) => (k === exIdx ? { ...w, setup: nextSetup } : w)));
    saveExerciseDefaults(user.id, ex.id, nextSetup, ex.notes).catch((err) => note(`Couldn't clear setup: ${err.message}`));
  }

  return (
    <div style={outer}>
      <style>{`
        input:focus, textarea:focus { border-color: ${T.accent} !important; }
        button { cursor: pointer; }
        @keyframes slideIn { from { opacity: 0; transform: translateX(12px); } to { opacity: 1; transform: translateX(0); } }
        @keyframes sheetUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { scrollbar-width: none; -ms-overflow-style: none; }
      `}</style>
      <div style={frame}>
{showJump && (
          // Exercise jump list (v1.14.1): every exercise with its progress,
          // tap to go straight there. Supersets are grouped with a shared
          // accent edge. Names wrap in full here, never truncated.
          <div style={{ position: "absolute", inset: 0, zIndex: 10, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            <div onClick={() => setShowJump(false)} style={{ position: "absolute", inset: 0, background: "rgba(10,11,13,0.6)", animation: "fadeIn 0.18s ease" }} />
            <div style={{ position: "relative", maxHeight: "80%", overflowY: "auto", background: T.surface, borderTop: `1px solid ${T.line}`, borderRadius: "18px 18px 0 0", padding: "6px 16px calc(18px + env(safe-area-inset-bottom, 0px))", animation: "sheetUp 0.22s ease" }}>
              <button onClick={() => setShowJump(false)} aria-label="Close" style={{ display: "block", width: 64, height: 26, margin: "0 auto 2px", background: "none", border: "none", padding: 0 }}>
                <span style={{ display: "block", width: 36, height: 4, borderRadius: 4, background: T.line, margin: "0 auto" }} />
              </button>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: T.text }}>Exercises</span>
                <a href={`https://www.google.com/search?q=${encodeURIComponent(`how to ${ex.name}`)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12.5, color: T.dim, textDecoration: "none", whiteSpace: "nowrap" }}>How to do {ex.short || "this"} ↗</a>
              </div>
              {workout.map((w, i) => {
                const doneCount = allSets[i].filter((x) => !x.isWarmup).length;
                const done = plannedOf(w) > 0 && doneCount >= plannedOf(w);
                const current = i === exIdx;
                const inSuperset = w.supersetGroup != null;
                const prevSame = inSuperset && i > 0 && workout[i - 1].supersetGroup === w.supersetGroup;
                return (
                  <button
                    key={i}
                    onClick={() => { setShowJump(false); goTo(i); }}
                    style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, minHeight: 52, padding: "8px 2px 8px 10px", background: current ? "rgba(196,163,90,0.08)" : "none", border: "none", borderBottom: `1px solid ${T.line}`, borderLeft: `3px solid ${inSuperset ? "#5B8DEF" : "transparent"}`, borderRadius: current ? 8 : 0, textAlign: "left", color: T.text }}
                  >
                    <span style={{ width: 9, height: 9, borderRadius: 999, flexShrink: 0, background: done ? T.green : current ? T.accent : doneCount > 0 ? tc("#5A606B") : T.line }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14.5, fontWeight: current ? 700 : 500, color: current ? T.accent : T.text, lineHeight: 1.3 }}>{w.name}</span>
                      {inSuperset && !prevSame && <span style={{ display: "block", fontSize: 11.5, color: "#5B8DEF", marginTop: 2 }}>Superset</span>}
                    </span>
                    <span style={{ fontSize: 13, color: done ? T.green : T.dim, whiteSpace: "nowrap", flexShrink: 0 }}>{doneCount}/{plannedOf(w)}{done ? " ✓" : ""}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {showMenu && (() => {
          // Workout menu as a bottom sheet over the live workout (v1.13.7).
          // Thumb-zone layout: Pause/Finish sit at the very bottom and never
          // move (Resume takes Pause's spot). Destructive Discard lives in
          // the top corner, out of thumb reach, and needs a press-and-hold.
          // The muscle map is a thumbnail beside the timer; tapping it grows
          // the full map in place of the list. Edit Workout is the header
          // pencil (1.13.5); settings are one Training preferences shortcut.
          const closeMenu = () => { setShowMenu(false); setFinishConfirm(false); setCancelConfirm(false); setShowMenuHeatmap(false); };
          const working = allSets.flat().filter((x) => !x.isWarmup);
          const totalSets = allSets.flat().length;
          const totalVolume = Math.round(working.reduce((a, x) => a + x.weight * x.reps, 0));
          const hasMuscleData = Object.keys(livePrimary).length > 0 || Object.keys(liveSecondary).length > 0;
          const hasPlanData = Object.keys(planPrimary).length > 0 || Object.keys(planSecondary).length > 0 || planFullBodySets > 0;
          const totalPlannedSets = planVolumeEntries.reduce((n, e) => n + e.sets.length, 0);
          const loggedWorkingSets = liveVolumeEntries.reduce((n, e) => n + e.sets.length, 0);
          const thumbCounts = computeMuscleSetCounts(liveVolumeEntries, "detailed");
          const rowStyle = { width: "100%", minHeight: 46, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "0 2px", background: "none", border: "none", borderBottom: `1px solid ${T.line}`, color: T.text, fontSize: 14, textAlign: "left" };
          const rowValue = { color: T.dim, fontSize: 13, whiteSpace: "nowrap" };
          const cornerBtn = { height: 32, display: "flex", alignItems: "center", gap: 5, padding: "0 4px", background: "none", border: "none", color: T.dim, fontSize: 12.5, whiteSpace: "nowrap" };
          return (
          <div style={{ position: "absolute", inset: 0, zIndex: 10, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
            <div onClick={closeMenu} style={{ position: "absolute", inset: 0, background: "rgba(10,11,13,0.6)", animation: "fadeIn 0.18s ease" }} />
            <div style={{ position: "relative", maxHeight: "92%", overflowY: "auto", background: T.surface, borderTop: `1px solid ${T.line}`, borderRadius: "18px 18px 0 0", padding: "6px 16px calc(18px + env(safe-area-inset-bottom, 0px))", animation: "sheetUp 0.22s ease" }}>
              {cancelConfirm ? (
                <>
                  <button onClick={() => setCancelConfirm(false)} aria-label="Back to menu" style={{ display: "block", width: 64, height: 22, margin: "0 auto 8px", background: "none", border: "none", padding: 0 }}>
                    <span style={{ display: "block", width: 36, height: 4, borderRadius: 4, background: T.line, margin: "0 auto" }} />
                  </button>
                  <div style={{ fontSize: 16, fontWeight: 700, color: T.danger }}>Discard this workout?</div>
                  <div style={{ fontSize: 13.5, color: T.dim, marginTop: 6, lineHeight: 1.5 }}>
                    {totalSets} set{totalSets === 1 ? "" : "s"} logged today will be deleted. This can't be undone.
                  </div>
                  <div style={{ marginTop: 18 }}>
                    <HoldToConfirm label={cancelling ? "Discarding…" : "Hold to discard"} onConfirm={handleConfirmCancel} disabled={cancelling} />
                  </div>
                  <button onClick={() => setCancelConfirm(false)} style={{ width: "100%", marginTop: 10, padding: "15px 0", borderRadius: 12, border: "none", background: T.green, color: T.bg, fontSize: 15, fontWeight: 700 }}>Keep going</button>
                </>
              ) : (
              <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center" }}>
                <button onClick={onGoHome} aria-label="Home" title="Back to home, your workout stays active" style={{ ...cornerBtn, justifySelf: "start" }}><IconHome size={17} /></button>
                <button onClick={closeMenu} aria-label="Close menu" style={{ width: 64, height: 32, background: "none", border: "none", padding: 0 }}>
                  <span style={{ display: "block", width: 36, height: 4, borderRadius: 4, background: T.line, margin: "0 auto" }} />
                </button>
                <button onClick={() => { setCancelConfirm(true); setFinishConfirm(false); }} style={{ ...cornerBtn, justifySelf: "end" }}><IconTrash size={13} /> Discard</button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontFamily: "'Chakra Petch', sans-serif", fontSize: 36, fontWeight: 700, lineHeight: 1, color: isPaused ? T.dim : T.text }}>{hhmmss(elapsedSec)}</span>
                    {isPaused && <span style={{ fontSize: 12, fontWeight: 700, color: T.accent, whiteSpace: "nowrap" }}>Paused</span>}
                  </div>
                  <div style={{ fontSize: 12.5, color: T.dim, marginTop: 6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {totalSets} set{totalSets === 1 ? "" : "s"} · {totalVolume.toLocaleString()} {unit}
                  </div>
                </div>
                {!showMenuHeatmap && (
                  <button onClick={() => setShowMenuHeatmap(true)} aria-label="Show muscle map" style={{ flexShrink: 0, width: 84, padding: 6, borderRadius: 10, border: `1px solid ${T.line}`, background: T.surface2, opacity: isPaused ? 0.6 : 1 }}>
                    <div style={{ pointerEvents: "none" }}>
                      <BodyMap primary={thumbCounts.primary} secondary={thumbCounts.secondary} nameMode={muscleNameMode} maxWidth={34} showLegend={false} />
                    </div>
                  </button>
                )}
              </div>

              {showMenuHeatmap ? (
                <div style={{ marginTop: 14, background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 12, padding: "10px 12px 12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <div role="tablist" aria-label="Muscle map view" style={{ display: "flex", padding: 3, borderRadius: 9, background: T.bg, border: `1px solid ${T.line}` }}>
                      {[["done", "Done"], ["plan", "Full plan"]].map(([key, label]) => (
                        <button key={key} role="tab" aria-selected={menuHeatmapMode === key} onClick={() => setMenuHeatmapMode(key)} style={{ height: 28, padding: "0 12px", borderRadius: 7, border: "none", background: menuHeatmapMode === key ? T.surface2 : "transparent", color: menuHeatmapMode === key ? T.text : T.dim, fontSize: 13, fontWeight: menuHeatmapMode === key ? 700 : 500, whiteSpace: "nowrap" }}>{label}</button>
                      ))}
                    </div>
                    <button onClick={() => setShowMenuHeatmap(false)} aria-label="Hide muscle map" style={{ width: 32, height: 32, borderRadius: 8, border: "none", background: "none", color: T.dim, display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}><IconX size={16} /></button>
                  </div>
                  <div style={{ fontSize: 12, color: T.dim, marginBottom: 8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {menuHeatmapMode === "plan" ? `If you finish all ${totalPlannedSets} planned set${totalPlannedSets === 1 ? "" : "s"}` : `From the ${loggedWorkingSets} working set${loggedWorkingSets === 1 ? "" : "s"} logged so far`}
                  </div>
                  {/* Coverage bars (v1.22.0) show logged sets solid and
                      the rest of the plan faded in both views; only the
                      body map changes between Done and Full plan. */}
                  {menuHeatmapMode === "plan" ? (
                    hasPlanData ? (
                      <BodyHeatmap primary={livePrimary} secondary={liveSecondary} fullBodySets={planFullBodySets} entries={planVolumeEntries} planned={{ primary: planPrimary, secondary: planSecondary }} />
                    ) : (
                      <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "16px 0" }}>Add exercises to see what this workout will cover.</div>
                    )
                  ) : hasMuscleData || hasPlanData ? (
                    <BodyHeatmap primary={livePrimary} secondary={liveSecondary} fullBodySets={liveFullBodySets} entries={liveVolumeEntries} planned={{ primary: planPrimary, secondary: planSecondary }} />
                  ) : (
                    <div style={{ color: T.dim, fontSize: 13, textAlign: "center", padding: "16px 0" }}>Log a set to see it light up here.</div>
                  )}
                </div>
              ) : (
              <div style={{ marginTop: 14, borderTop: `1px solid ${T.line}` }}>
                <button onClick={handleSaveForLater} style={rowStyle}>
                  <span style={{ whiteSpace: "nowrap" }}>Save for later</span>
                  <span style={rowValue}>{isPaused ? "Go home" : "Pause and go home"} ›</span>
                </button>
              {!showSaveTemplate ? (
                <button onClick={() => { setShowSaveTemplate(true); setTemplateSaved(false); }} style={rowStyle}>
                  <span style={{ whiteSpace: "nowrap", color: templateSaved ? tc("#82AD93") : T.text }}>{templateSaved ? "Saved as template" : "Save as template"}</span>
                  <span style={rowValue}>{templateSaved ? <IconCheck size={13} /> : "›"}</span>
                </button>
              ) : (
                <div style={{ background: T.surface2, border: `1px solid ${T.accent}`, borderRadius: 14, padding: 14, marginTop: 10 }}>
                  <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Template name</div>
                  <input
                    autoFocus
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="e.g. Push Day A"
                    style={{ width: "100%", background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 14, padding: "8px 10px", outline: "none", boxSizing: "border-box", marginBottom: 10 }}
                  />
                  <button onClick={() => setTemplateIncludeDetails(!templateIncludeDetails)} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", padding: 0, marginBottom: 12, textAlign: "left", width: "100%" }}>
                    <div style={{ width: 18, height: 18, borderRadius: 5, border: `1px solid ${templateIncludeDetails ? T.accent : T.line}`, background: templateIncludeDetails ? T.accent : "none", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", color: T.bg, fontSize: 12 }}>
                      {templateIncludeDetails && <IconCheck size={11} />}
                    </div>
                    <span style={{ fontSize: 13, color: T.text }}>Include current notes & setup for each exercise</span>
                  </button>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => { setShowSaveTemplate(false); setTemplateName(""); }} style={{ flex: 1, padding: "10px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 15, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Cancel</button>
                    <button onClick={handleSaveTemplate} disabled={!templateName.trim() || savingTemplate} style={{ flex: 2, padding: "10px 0", border: "none", background: !templateName.trim() || savingTemplate ? T.surface2 : T.accent, color: !templateName.trim() || savingTemplate ? T.dim : T.bg, fontSize: 15, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                      {savingTemplate ? "Saving…" : "Save Template"}
                    </button>
                  </div>
                </div>
              )}
                <button onClick={() => { trainingPrefsIdeologyRef.current = getPrefs().trainingIdeology; setShowTrainingPrefs(true); }} style={{ ...rowStyle, borderBottom: "none" }}>
                  <span style={{ whiteSpace: "nowrap" }}>Training preferences</span>
                  <span style={rowValue}>Focus, timers, alerts ›</span>
                </button>
              </div>
              )}

              {outlierReview && outlierReview.length > 0 && (
                <div style={{ marginTop: 12, background: T.surface2, border: `1px solid ${T.accent}`, borderRadius: 14, padding: 14 }}>
                  <div style={{ color: T.text, fontSize: 14, fontWeight: 700, marginBottom: 4 }}>Double-check these sets</div>
                  <div style={{ color: T.dim, fontSize: 12.5, marginBottom: 10, lineHeight: 1.4 }}>
                    {outlierReview.length} set{outlierReview.length === 1 ? "" : "s"} logged {outlierReview.some((f) => f.direction === "high") && outlierReview.some((f) => f.direction === "low") ? "far off" : outlierReview[0].direction === "high" ? "much heavier than" : "much lighter than"} your other sets on that exercise — worth a quick look in case it's a typo or the wrong plates.
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
                    {outlierReview.map((f, idx) => (
                      <div key={idx} style={{ background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 10, padding: 10 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 2 }}>{f.name} · Set {f.setIdx + 1}</div>
                        <div style={{ fontSize: 12, color: T.dim, marginBottom: 8 }}>
                          Logged <b style={{ color: T.text }}>{f.weight} {unit} × {f.reps}</b>, {f.direction === "high" ? "well above" : "well below"} your usual ~{f.avg} {unit}
                        </div>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button onClick={() => dismissFlag(f)} style={{ flex: 1, padding: "7px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 13.5, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Looks right</button>
                          <button onClick={() => editFlaggedSet(f)} style={{ flex: 1, padding: "7px 0", border: `1px solid ${T.accent}`, background: "rgba(196,163,90,0.1)", color: T.accent, fontSize: 13.5, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Edit set</button>
                          <button onClick={() => deleteFlaggedSet(f)} aria-label="Delete set" title="Delete set" style={{ padding: "7px 10px", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 12.5, borderRadius: BTN_RADIUS }}><IconTrash size={13} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <button onClick={handleConfirmFinish} style={{ width: "100%", padding: "12px 0", border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                    Finish workout anyway
                  </button>
                </div>
              )}

              {!finishConfirm ? (
                <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                  {isPaused ? (
                    <button onClick={handleResumeFromPause} style={{ flex: 1, padding: "15px 0", border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Resume</button>
                  ) : (
                    <button onClick={handlePause} style={{ flex: 1, padding: "15px 0", border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 16, fontWeight: 600, whiteSpace: "nowrap", ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Pause</button>
                  )}
                  <button onClick={() => { setFinishConfirm(true); setCancelConfirm(false); }} style={{ flex: 1.3, padding: "15px 0", borderRadius: 12, border: "none", background: T.green, color: T.bg, fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>Finish</button>
                </div>
              ) : (
                <div style={{ background: T.surface2, border: `1px solid ${T.accent}`, borderRadius: 14, padding: 14, marginTop: 14 }}>
                  <div style={{ color: T.text, fontSize: 14, fontWeight: 700, marginBottom: 4 }}>End this workout?</div>
                  <div style={{ color: T.dim, fontSize: 13, marginBottom: 12 }}>
                    {allSets.flat().length} set{allSets.flat().length === 1 ? "" : "s"} logged. You can still review it after, but it'll be marked complete.
                  </div>
                  <div style={{ display: "flex", gap: 10 }}>
                    <button onClick={() => { setFinishConfirm(false); setOutlierReview(null); }} style={{ flex: 1, padding: "12px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 16, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Cancel</button>
                    <button onClick={handleFinishClick} style={{ flex: 2, padding: "12px 0", border: "none", background: T.accent, color: T.bg, fontSize: 15, fontWeight: 700, ...BTN_HERO }}>Yes, finish</button>
                  </div>
                </div>
              )}
              </>
              )}
            </div>
          </div>
          );
        })()}
        {showTrainingPrefs && (
          <Preferences
            user={user}
            initialScreen="training"
            onExit={() => {
              setShowTrainingPrefs(false);
              // A changed default focus applies to the rest of this workout;
              // per-exercise overrides are untouched.
              const next = getPrefs().trainingIdeology;
              if (next && next !== trainingPrefsIdeologyRef.current) setGlobalIdeology(next);
            }}
          />
        )}
        {/* Top bar (v1.14.1): workout clock, edit, menu. The scrolling
            exercise chips are gone -- the arrows step through exercises,
            and the progress bar / title open a jump list for skipping
            ahead. */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "12px 16px 0" }}>
          <span style={{ flex: 1, fontSize: 12.5, color: isPaused ? T.accent : T.dim, fontVariantNumeric: "tabular-nums" }}>{hhmmss(elapsedSec)}{isPaused ? " · paused" : ""}</span>
          <button onClick={() => { setManageFromScratch(false); setView("manage"); }} aria-label="Edit workout" title="Edit workout" style={{ width: 32, height: 32, borderRadius: 999, border: `1px solid ${T.line}`, background: T.surface, color: T.dim, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}><IconPencil size={15} /></button>
          <button onClick={() => setShowMenu(true)} aria-label="Workout menu" title="Timer, muscle map, finish workout" style={{ width: 32, height: 32, borderRadius: 999, border: `1px solid ${T.line}`, background: T.surface, color: T.dim, fontSize: 14, flexShrink: 0 }}><IconMenu size={16} /></button>
        </div>

        {/* Progress bar: one segment per exercise, filled by working sets
            logged vs planned. Green when done, accent for the current one. */}
        <button onClick={() => setShowJump(true)} aria-label="Show all exercises" style={{ display: "flex", gap: 3, padding: "10px 16px 0", background: "none", border: "none", width: "100%" }}>
          {workout.map((w, i) => {
            const doneCount = allSets[i].filter((x) => !x.isWarmup).length;
            const pct = plannedOf(w) > 0 ? Math.min(100, (doneCount / plannedOf(w)) * 100) : 0;
            const color = pct >= 100 ? T.green : i === exIdx ? T.accent : tc("#5A606B");
            return (
              <span key={i} style={{ flex: 1, height: 5, borderRadius: 3, background: T.line, overflow: "hidden", outline: i === exIdx ? `1px solid ${T.accent}` : "none", outlineOffset: 1 }}>
                <span style={{ display: "block", height: "100%", width: `${pct}%`, background: color }} />
              </span>
            );
          })}
        </button>

        {/* Header */}
        <div style={{ padding: `10px 16px ${wizardOpen ? 12 : 4}px`, borderBottom: `1px solid ${T.line}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button onClick={() => goTo(exIdx - 1)} style={arrowBtn(exIdx === 0)} aria-label="Previous exercise">‹</button>
            <button onClick={() => setShowJump(true)} aria-label={`${ex.name}. Show all exercises`} style={{ flex: 1, minWidth: 0, background: "none", border: "none", padding: 0, textAlign: "center", color: T.text }}>
              <FitTitle text={ex.name} max={24} min={15} style={{ fontFamily: "'Saira Condensed', sans-serif", fontWeight: 700, letterSpacing: 0.3, color: T.text }} />
              <div style={{ color: T.dim, fontSize: 12, marginTop: 3 }}>
                Exercise {exIdx + 1} of {workout.length} · {exDone ? `${sets.filter((x) => !x.isWarmup).length}/${planned} sets done` : `set ${setNum} of ${planned}`} <span style={{ color: T.accent }}>▾</span>
              </div>
            </button>
            <button onClick={() => goTo(exIdx + 1)} style={arrowBtn(exIdx === workout.length - 1)} aria-label="Next exercise">›</button>
          </div>

          {!wizardOpen && (
          <>
          {/* Target and training focus in one bar (v1.33.0). */}
          <div style={{ display: "flex", height: 44, marginTop: 10, boxSizing: "border-box", border: `1px solid ${nextWarmupIndex != null ? tc("#D9894A") : T.accentDeep}`, borderRadius: BTN_RADIUS, overflow: "hidden" }}>
            <button
              onClick={() => { setShowTargetInfo(!showTargetInfo); setShowIdeology(false); setShowMachineSetup(false); }}
              aria-expanded={showTargetInfo}
              style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "0 8px", border: "none", background: nextWarmupIndex != null ? "rgba(217,137,74,0.12)" : "rgba(196,163,90,0.10)", color: T.text, whiteSpace: "nowrap" }}
            >
              <FirstThatFits
                options={nextWarmupIndex != null ? [`Warmup ${nextWarmupIndex + 1} of ${ex.plannedWarmup}`, `W${nextWarmupIndex + 1}`] : ["Target", ""]}
                style={{ ...BTN_TEXT, flex: "0 1 auto", fontSize: 12.5, color: nextWarmupIndex != null ? tc("#D9894A") : T.dim }}
              />
              <span style={{ flexShrink: 0, fontFamily: "'Chakra Petch', sans-serif", fontSize: 19, fontWeight: 700, color: nextWarmupIndex != null ? tc("#D9894A") : T.text }}>
                {nextWarmupIndex == null && target.body > 0 && !target.weight ? "BW" : `${nextWarmupIndex != null ? nextWarmupWeight : target.weight} ${unit}`} × {target.reps}
              </span>
              <span aria-hidden="true" style={{ flexShrink: 0, fontSize: 11, color: T.dim }}>ⓘ</span>
            </button>
            <button
              onClick={() => { setShowIdeology(!showIdeology); setShowTargetInfo(false); setShowMachineSetup(false); }}
              aria-expanded={showIdeology}
              aria-label="Training focus and rep targets"
              style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 5, padding: "0 10px", border: "none", borderLeft: `1px solid ${nextWarmupIndex != null ? tc("#D9894A") : T.accentDeep}`, background: T.surface, color: T.text, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap", ...BTN_TEXT, borderRadius: 0 }}
            >
              {hasScheme ? <>Set {setNum} · {formatRange(setRange)}</> : <>{effIdeology} {ideo.low}-{ideo.high}</>}
              {(ex.ideology || hasScheme) && <span style={{ width: 5, height: 5, borderRadius: 3, background: T.accent, display: "inline-block" }} title="Set for this exercise only" />}
              <span aria-hidden="true" style={{ fontSize: 9, color: T.dim }}>▾</span>
            </button>
          </div>

          {backedOff && !headerPanelOpen && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, padding: "6px 6px 6px 12px", border: `1px solid ${tc("#3F6E55")}`, borderRadius: 8, background: tc("#1F3329") }}>
              <div style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap" }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text, lineHeight: 1.3 }}>Backing off: {deloadReason(backedOff.reason).title}</div>
                <div style={{ fontSize: 12, color: tc("#82AD93"), lineHeight: 1.35 }}>
                  {backedOff.reason === "heavy" ? "Climbs again as you hit your reps"
                    : backedOff.reason === "worn" ? `Stop 3 to 4 reps short · until ${new Date(backedOff.endsAt).toLocaleDateString(undefined, { month: "numeric", day: "numeric" })}`
                    : backedOff.reason === "form" ? "Stop about 3 reps short of failure"
                    : "Stop if it gets worse"}
                </div>
              </div>
              <button onClick={endBackOff} style={{ flexShrink: 0, height: 36, padding: "0 12px", border: `1px solid ${T.green}`, background: "none", color: T.text, fontSize: 14, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{backedOff.reason === "heavy" ? "Undo" : "End now"}</button>
            </div>
          )}

          {showTargetInfo && (
            <div style={{ marginTop: 10, background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 12, padding: "10px 12px", fontSize: 12, color: T.dim, lineHeight: 1.5 }}>
              {nextWarmupIndex != null ? (
                <>This is warmup set <b style={{ color: T.text }}>{nextWarmupIndex + 1} of {ex.plannedWarmup}</b> for this exercise, set at <b style={{ color: T.text }}>{getWarmupPercents(ex.plannedWarmup, getPrefs().warmupPercentSchemes)[nextWarmupIndex]}%</b> of your {target.weight} {unit} working target, rounded to the nearest loadable increment. Adjust these percentages anytime in Settings → Training Preferences → Warmup Set Weights.</>
              ) : target.deload ? (
                <><b style={{ color: T.text }}>Backing off: {deloadReason(target.deload).title}.</b> {deloadReason(target.deload).effort} {deloadReason(target.deload).why}</>
              ) : target.fromProgram ? (
                <><b style={{ color: T.text }}>Program coach:</b> {target.reasonText}</>
              ) : target.backoff ? (
                target.backoff.reason === "fatigue" ? (
                <><b style={{ color: T.text }}>Adjusted for today.</b> {fatigueNote(target.next)} At {target.backoff.from} {unit} you'd likely fall under {formatRange(setRange)} reps, so this set comes down to <b style={{ color: T.text }}>{target.weight} {unit}</b>.</>
                ) : target.backoff.reason === "missed" ? (
                <><b style={{ color: T.text }}>Adjusted for today.</b> Your last set ({target.backoff.source.weight} {unit} x {target.backoff.source.reps} @ RIR {target.backoff.source.rir ?? "?"}) came in under the {formatRange(setRange)} range, which puts your estimated 1RM at {target.backoff.e1rm} {unit} right now. This set comes down from {target.backoff.from} to <b style={{ color: T.text }}>{target.weight} {unit}</b> to get you back into the range.</>
                ) : (
                <><b style={{ color: T.text }}>Adjusted for today.</b> Set {setNum} moves to a {formatRange(setRange)} rep target. Your normal suggestion would be {target.backoff.from} {unit}, but your last set today ({target.backoff.source.weight} {unit} x {target.backoff.source.reps} @ RIR {target.backoff.source.rir ?? "?"}) puts your estimated 1RM at {target.backoff.e1rm} {unit} right now, so this set comes down to <b style={{ color: T.text }}>{target.weight} {unit}</b> for {target.reps} reps.</>
                )
              ) : target.heldToday ? (
                <>Double progression holds one weight and builds reps. This stays at today's <b style={{ color: T.text }}>{target.weight} {unit}</b>, since last session's weight left you under {formatRange(setRange)}. Work toward {setRange.high}.</>
              ) : target.missedLast ? (
                <>Last session, {target.source.weight} {unit} x {target.source.reps} @ RIR {target.source.rir ?? "?"} came in under {formatRange(setRange)} with nothing left. Repeating that weight would likely miss again, so this comes down to <b style={{ color: T.text }}>{target.weight} {unit} x {target.reps}</b>, which that set says you can do. Hit it and the weight climbs back.</>
              ) : target.perSet ? (
                <>Double progression for set {setNum}: last session you did {target.source.weight} {unit} x {target.source.reps} on this set. {target.source.reps >= setRange.high ? "You hit the top of the range, so the weight goes up and reps reset." : `Same weight, aim for ${setRange.high} reps.`}</>
              ) : target.anchored && target.fromToday && target.next ? (
                <>Your last set, {target.source.weight} {unit} x {target.source.reps} @ RIR {target.source.rir ?? "?"}, puts your estimated 1RM at {Math.round(target.next.lastE1RM)} {unit}. {fatigueNote(target.next)} That makes <b style={{ color: T.text }}>{target.weight} {unit} x {target.reps}</b> the best fit for {rangeLabel}.</>
              ) : target.anchored && target.sessionsAveraged > 1 ? (
                <>Averaged from your last {target.sessionsAveraged} sessions, newest counting most: estimated 1RM <b style={{ color: T.text }}>{target.baseE1RM} {unit}</b>. Best set last time was {target.source.weight} {unit} x {target.source.reps} @ RIR {target.source.rir ?? "?"}. One great or rough day won't swing it, since even tested maxes vary about 4% between attempts (Grgic et al. 2020). Scaled to {rangeLabel} using {target.reps} reps.</>
              ) : target.anchored ? (
                <>Based on your best set last session, {target.source.weight} {unit} x {target.source.reps} @ RIR {target.source.rir ?? "?"}, an estimated 1RM of <b style={{ color: T.text }}>{target.baseE1RM} {unit}</b>. Scaled to {rangeLabel} using {target.reps} reps as the working target.</>
              ) : (
                <>No session history yet, so this starts from the library default of {ex.targetWeight} {unit}, treated as a moderate hypertrophy effort (~{target.baseE1RM} {unit} estimated 1RM). Scaled to {rangeLabel}. Log a session and this becomes personalized.</>
              )}
              {nextWarmupIndex == null && target.light && (
                <> The next weight up would likely leave you under {formatRange(setRange)}, so this stays lighter. Stop at {target.reps}, even if you have more in you.</>
              )}
              {nextWarmupIndex == null && target.half && (
                <> A full {target.step} {unit} jump is a lot at this weight, so this uses a half step. If your gym doesn't have it, take the next one up and stop when you're out of clean reps.</>
              )}
              {nextWarmupIndex == null && !target.fromProgram && target.body > 0 && (
                <> This lift moves {Math.round(target.body)} {unit} of your body weight too, so the 1RM here counts it. The target is only what you add{target.weight ? "" : ", and today that's nothing"}.</>
              )}
              {nextWarmupIndex == null && !target.fromProgram && !bodyWeightNow && bodyShare(ex.name) > 0 && (
                <> <b style={{ color: T.text }}>Add your body weight in your profile</b> for a better target. This lift moves it too, and right now only the added weight is counted.</>
              )}
              {!target.fromProgram && isFineStep(target.step, unit) && (
                <> Rounded to <b style={{ color: T.text }}>{target.step} {unit}</b> steps, since you've logged {target.step} {unit} increments on this exercise.</>
              )}
              {!backedOff && !target.fromProgram && target.weight > target.step && (
                <button onClick={() => setShowBackOff(true)} style={{ display: "block", width: "100%", height: 44, marginTop: 10, border: `1px solid ${tc("#4A4F57")}`, background: T.surface, color: T.text, fontSize: 16, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Back off this exercise</button>
              )}
            </div>
          )}

          {showIdeology && (
            <div style={{ marginTop: 10, background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 12, padding: 8 }}>
              {Object.entries(IDEOLOGIES).map(([name, v]) => {
                const selected = effIdeology === name;
                return (
                  <button key={name} onClick={() => setExerciseIdeology(name)} style={{ display: "block", width: "100%", textAlign: "left", background: selected ? "rgba(196,163,90,0.12)" : "none", border: `1px solid ${selected ? T.accent : "transparent"}`, borderRadius: 8, padding: "8px 10px", marginBottom: 4 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{name} <span style={{ color: T.dim, fontWeight: 400 }}>· {v.low}-{v.high} reps</span></div>
                    <div style={{ fontSize: 12, color: T.dim, lineHeight: 1.4, marginTop: 2 }}>{v.desc}</div>
                  </button>
                );
              })}
              <div style={{ fontSize: 11, color: T.dim, padding: "4px 10px 2px", lineHeight: 1.4 }}>
                Applies to {ex.short} only, and sticks in future workouts until you change it back. App default stays {globalIdeology}; change that in Preferences. Targets recalculate from your estimated 1RM either way.
              </div>
              <div style={{ height: 1, background: T.line, margin: "10px 4px" }} />
              <div style={{ padding: "0 6px 6px" }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 8 }}>Rep targets per set</div>
                <RepSchemeEditor
                  planned={ex.planned}
                  scheme={ex.repScheme}
                  fallback={{ low: ideo.low, high: ideo.high }}
                  focusLabel={effIdeology}
                  onChange={setExerciseRepScheme}
                />
              </div>
            </div>
          )}

          {/* Setup and notes: one line, one panel (v1.33.0). */}
          <button
            onClick={() => { setShowMachineSetup(!showMachineSetup); setShowTargetInfo(false); setShowIdeology(false); }}
            aria-expanded={showMachineSetup}
            style={{ width: "100%", height: 36, marginTop: 2, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "0 4px", background: "none", border: "none", color: T.dim, fontSize: 13 }}
          >
            <IconGear size={13} style={{ flexShrink: 0 }} />
            <FirstThatFits options={setupLine} style={{ flex: "0 1 auto" }} />
            <span aria-hidden="true" style={{ flexShrink: 0, fontSize: 9 }}>{showMachineSetup ? "▴" : "▾"}</span>
          </button>

          {showMachineSetup && (
              <div style={{ background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 10, padding: 12, marginBottom: 8 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                  <button onClick={() => setActiveMachine("")} style={{ fontSize: 12, fontWeight: 600, padding: "4px 10px", border: `1px solid ${!activeMachine ? T.accent : T.line}`, background: !activeMachine ? "rgba(196,163,90,0.12)" : T.surface, color: !activeMachine ? T.text : T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Default</button>
                  {savedMachines.map((m) =>
                    renamingMachine === m ? (
                      <div key={m} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                        <input
                          autoFocus
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && renameDraft.trim()) { renameMachine(m, renameDraft); setRenamingMachine(null); }
                            if (e.key === "Escape") setRenamingMachine(null);
                          }}
                          style={{ width: 110, background: T.surface2, border: `1px solid ${T.accent}`, borderRadius: 999, color: T.text, fontSize: 11, padding: "4px 8px", outline: "none" }}
                        />
                        <button onClick={() => { if (renameDraft.trim()) { renameMachine(m, renameDraft); } setRenamingMachine(null); }} aria-label="Save name" style={{ background: "none", border: "none", color: T.accent, fontSize: 11 }}><IconCheck size={11} /></button>
                      </div>
                    ) : (
                      <button key={m} onClick={() => setActiveMachine(m)} onDoubleClick={() => { setRenamingMachine(m); setRenameDraft(m); }} title="Double-tap to rename" style={{ fontSize: 12, fontWeight: 600, padding: "4px 10px", border: `1px solid ${activeMachine === m ? T.accent : T.line}`, background: activeMachine === m ? "rgba(196,163,90,0.12)" : T.surface, color: activeMachine === m ? T.text : T.dim, display: "flex", alignItems: "center", gap: 5, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                        {m}
                        <span onClick={(e) => { e.stopPropagation(); removeMachine(m); }} role="button" aria-label={`Remove ${m}`} style={{ color: T.dim, fontSize: 10 }}>✕</span>
                      </button>
                    )
                  )}
                  {!addingMachine ? (
                    <button
                      onClick={() => { setAddingMachine(true); setNewMachineName(""); }}
                      style={{ fontSize: 12, fontWeight: 600, padding: "4px 10px", border: `1px dashed ${tc("#4A4F57")}`, background: "none", color: T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
                    >+ Machine</button>
                  ) : null}
                </div>
                {addingMachine && (
                  <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 10, padding: 10, marginBottom: 10 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        autoFocus
                        value={newMachineName}
                        onChange={(e) => setNewMachineName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter" && newMachineName.trim()) { addMachine(newMachineName); setAddingMachine(false); } if (e.key === "Escape") setAddingMachine(false); }}
                        placeholder="e.g. Hammer Strength, Life Fitness"
                        style={{ flex: 1, background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 8, color: T.text, fontSize: 13, padding: "7px 10px", outline: "none", boxSizing: "border-box" }}
                      />
                      <button
                        onClick={() => { if (newMachineName.trim()) { addMachine(newMachineName); setAddingMachine(false); } }}
                        disabled={!newMachineName.trim()}
                        style={{ padding: "0 14px", border: "none", background: newMachineName.trim() ? T.accent : T.surface2, color: newMachineName.trim() ? T.bg : T.dim, fontSize: 14, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
                      >Add</button>
                      <button onClick={() => setAddingMachine(false)} aria-label="Cancel" style={{ padding: "0 10px", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 13, borderRadius: BTN_RADIUS }}>✕</button>
                    </div>
                    {knownMachineNames.filter((n) => !savedMachines.includes(n) && n.toLowerCase().includes(newMachineName.trim().toLowerCase())).length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <div style={{ fontSize: 10, color: T.dim, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 5 }}>Previously used</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {knownMachineNames.filter((n) => !savedMachines.includes(n) && n.toLowerCase().includes(newMachineName.trim().toLowerCase())).map((n) => (
                            <button key={n} onClick={() => { addMachine(n); setAddingMachine(false); }} style={{ fontSize: 12, padding: "4px 10px", border: `1px solid ${T.line}`, background: T.surface2, color: T.text, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{n}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "8px 14px" }}>
                  {machineFields.map((f) => (
                    <div key={f} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <div style={{ fontSize: 13, color: T.text, flex: 1, minWidth: 0, whiteSpace: "nowrap" }}>{f.split(" ")[0]}</div>
                      {heightField(f)}
                    </div>
                  ))}
                </div>
                {extraSetupFields.map((f) => (
                  <div key={f} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <div style={{ fontSize: 13, color: T.text, flex: 1, minWidth: 0 }}>{f}</div>
                    <input value={ex.setup[f] || ""} onChange={(e) => updateSetup(f, e.target.value)} placeholder="–" style={{ width: 110, height: 34, background: T.surface, border: `1px solid ${T.line}`, borderRadius: BTN_RADIUS, color: T.text, fontSize: 14, padding: "0 8px", outline: "none", textAlign: "center", boxSizing: "border-box" }} />
                  </div>
                ))}
                <textarea
                  value={ex.notes}
                  onChange={(e) => updateNotes(e.target.value)}
                  onBlur={flushNote}
                  aria-label="Notes"
                  placeholder="Notes: cues, tempo, pin position, attachment"
                  rows={Math.max(2, Math.min(6, ex.notes.split("\n").reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 38)), 0)))}
                  style={{ display: "block", width: "100%", background: T.surface, border: `1px solid ${T.line}`, borderRadius: BTN_RADIUS, color: T.text, fontSize: 14, lineHeight: 1.4, padding: "8px 10px", outline: "none", resize: "none", boxSizing: "border-box", fontFamily: "inherit", marginTop: 10 }}
                />
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  {machineSetupSummary && <button onClick={clearMachineSetup} style={{ flexShrink: 0, height: 40, padding: "0 14px", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 14, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Clear setup</button>}
                  <button onClick={() => setShowMachineSetup(false)} style={{ flex: 1, height: 40, border: `1px solid ${tc("#4A4F57")}`, background: T.surface, color: T.text, fontSize: 15, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Done</button>
                </div>
              </div>
          )}
          </>
          )}
        </div>

        {!wizardOpen && (
        <div key={exIdx} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ flex: 1, padding: "6px 16px 0", animation: "slideIn 0.18s ease", display: "flex", flexDirection: "column", minHeight: 0 }}>
          {(() => {
            // One list of paired rows (see pairRows and PairedSetRow). While
            // worn down, last session's extra sets are left off so the
            // shorter plan is what you see.
            const paired = pairRows(sets, lastWeek, ex.plannedWarmup || 0, planned, !!backedOff && backedOff.reason === "worn");
            const lastAt = lastWeek[0] && lastWeek[0].completedAt;
            const lastDateLabel = lastAt ? new Date(lastAt).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" }) : "Last time";
            const lastStats = sessionStats(lastWeek);
            const todayStats = sessionStats(sets);
            const quiet = !!(backedOff && backedOff.reason !== "heavy");
            return (
          <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
            <div style={{ display: "grid", gridTemplateColumns: PAIR_COLUMNS(), columnGap: 8, padding: "0 11px", height: 24, alignItems: "center", fontSize: 12, whiteSpace: "nowrap" }}>
              <span />
              <span style={{ color: T.dim }}>{lastWeek.length > 0 ? lastDateLabel : "First time"}</span>
              <span />
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6 }}>
                <span style={{ color: T.accent, fontWeight: 700 }}>Today</span>
                {todayStats.totalVolume > 0 && (
                  <span title="Working volume today, and the difference from last session" style={{ fontFamily: "'Saira Condensed', sans-serif", fontSize: 13, color: T.dim }}>{Math.round(todayStats.totalVolume).toLocaleString()} {unit} {lastWeek.length > 0 && !quiet && diffLabel(todayStats.totalVolume - lastStats.totalVolume)}</span>
                )}
              </span>
            </div>
            <div ref={todayRowsRef} className="no-scrollbar" style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: ROW_GAP }}>
              {paired.map(({ label, isWarmup, last }, i) => {
                const today = sets[i];
                const state = today ? "logged" : i === sets.length ? "next" : "upcoming";
                return (
                  <PairedSetRow
                    key={i}
                    state={state}
                    label={label}
                    warmup={isWarmup}
                    last={last}
                    today={today}
                    unit={unit}
                    h={rowH}
                    quiet={quiet}
                    onToggleWarmup={() => toggleSetWarmup(exIdx, i)}
                    onRowTap={() => openWizard(today, i)}
                    onLogNext={() => openWizard()}
                  />
                );
              })}
            </div>
            {groupSessionId && ex && (
              <GroupLiftRow
                userId={user.id}
                members={group.members}
                lifts={group.lifts}
                exerciseId={ex.id}
                mySnapshot={myGroupLifts[ex.id]}
                unit={unit}
                onOpen={() => setGroupViewFor(ex.id)}
              />
            )}
          </div>
            );
          })()}
        </div>
        )}

        {!wizardOpen && (() => {
          // One fixed-height slot at the bottom (v1.33.0): the rest timer,
          // joined by Next exercise or Finish workout once this exercise's
          // planned sets are in. Always the same height, so the set rows
          // above never resize mid-workout.
          const running = restEndsAt !== null;
          const over = running && restOverSec > 0;
          const total = restTotalRef.current || 0;
          const frac = !running || over || !total ? 0 : Math.max(0, Math.min(1, (restLeft * 1000) / total));
          const restMs = (getPrefs().warmupRestEnabled && nextWarmupIndex != null ? (ex.warmupRestSeconds || getPrefs().warmupRestSeconds) : (ex.restSeconds || getPrefs().restSeconds)) * 1000;
          const nextIdx = exDone && !workoutDone ? workout.findIndex((w, i) => allSets[i].filter((s) => !s.isWarmup).length < plannedOf(w)) : -1;
          const action = exDone && workoutDone ? "finish" : nextIdx !== -1 ? "next" : null;
          // Buttons fill the slot's full height for an easy tap even though
          // the bar drawn behind them is slimmer.
          const barBtn = { position: "relative", height: FOOTER_H, padding: "0 10px", background: "none", border: "none", fontSize: 13, fontWeight: 600, whiteSpace: "nowrap" };
          return (
            <div style={{ position: "relative", padding: "6px 16px max(8px, calc(env(safe-area-inset-bottom, 0px) - 6px))" }}>
              {(undoDelete || flash) && (
                <div role="status" style={{ position: "absolute", left: 16, right: 16, bottom: "100%", zIndex: 5, display: "flex", alignItems: "center", gap: 10, minHeight: 44, boxSizing: "border-box", padding: undoDelete ? "0 4px 0 14px" : "10px 14px", borderRadius: 8, fontSize: 13, lineHeight: 1.4, background: T.surface2, border: `1px solid ${flash && !undoDelete && flash.type === "progress" ? T.green : tc("#4A4F57")}`, color: T.text, boxShadow: "0 6px 20px rgba(0,0,0,0.35)", animation: "fadeIn 0.15s ease" }}>
                  <span style={{ flex: 1 }}>{undoDelete ? `Set ${undoDelete.label} deleted` : flash.msg}</span>
                  {undoDelete && <button onClick={undoDeleteSet} style={{ height: 40, padding: "0 14px", border: "none", background: "none", color: T.accent, fontSize: 15, fontWeight: 700, ...BTN_TEXT }}>Undo</button>}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, height: FOOTER_H, alignItems: "center" }}>
                <div
                  onClick={over ? () => setRestEndsAt(null) : undefined}
                  role={over ? "button" : undefined}
                  aria-label={over ? "Dismiss rest timer" : undefined}
                  style={{ position: "relative", flex: action ? "0 0 auto" : 1, minWidth: 0, height: FOOTER_H, display: "flex", alignItems: "center", paddingLeft: 12, cursor: over ? "pointer" : "default" }}
                >
                  <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, top: 4, height: 32, boxSizing: "border-box", borderRadius: BTN_RADIUS, overflow: "hidden", background: running ? T.surface2 : "none", border: `1px solid ${over ? T.accent : T.line}` }}>
                    <div style={{ height: "100%", width: `${frac * 100}%`, background: "rgba(196,163,90,0.2)", transition: "width 1s linear" }} />
                  </div>
                  <span style={{ position: "relative", fontFamily: "'Chakra Petch', sans-serif", fontSize: 16, fontWeight: 700, color: running ? T.text : T.dim, fontVariantNumeric: "tabular-nums" }}>
                    {over ? `+${mmss(restOverSec)}` : mmss(running ? restLeft : Math.round(restMs / 1000))}
                  </span>
                  {!action && <span style={{ position: "relative", flex: 1, paddingLeft: 8, fontSize: 12.5, color: over ? T.accent : T.dim, whiteSpace: "nowrap" }}>{over ? "Rest's up, tap to clear" : isPaused && running ? "Rest, paused" : "Rest"}</span>}
                  {running && !over && !action && <button onClick={() => { restTotalRef.current += 15000; setRestEndsAt(restEndsAt + 15000); }} style={{ ...barBtn, color: T.dim }}>+15s</button>}
                  {running && !over && <button onClick={() => setRestEndsAt(null)} style={{ ...barBtn, color: T.text }}>Skip</button>}
                  {over && action && <span style={{ position: "relative", width: 12 }} />}
                  {!running && <button onClick={() => { restTotalRef.current = restMs; setRestEndsAt(Date.now() + restMs); }} disabled={isPaused} style={{ ...barBtn, color: T.dim }}>Start</button>}
                </div>
                {action === "next" && (
                  <button onClick={() => goTo(nextIdx)} style={{ flex: 1, minWidth: 0, height: FOOTER_H, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 10px", border: "none", background: T.green, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                    <FirstThatFits options={[`Next: ${workout[nextIdx].name}`, `Next: ${workout[nextIdx].short}`, "Next exercise"]} />
                  </button>
                )}
                {action === "finish" && (
                  <button onClick={() => { setShowMenu(true); setFinishConfirm(true); }} style={{ flex: 1, minWidth: 0, height: FOOTER_H, border: "none", background: T.green, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Finish workout</button>
                )}
              </div>
            </div>
          );
        })()}

        {wizardOpen && (
        <div style={{ borderTop: `1px solid ${T.line}`, background: T.surface, padding: 16, flex: 1, overflowY: "auto", minHeight: 0 }}>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <button onClick={() => { stashDraft(); setWizardOpen(false); setShowCalc(false); setEditIndex(null); }} aria-label="Back" title="Back (keeps what you've entered)" style={{ width: 32, height: 32, marginLeft: -6, borderRadius: 8, border: "none", background: "none", color: T.text, display: "flex", alignItems: "center", justifyContent: "center", padding: 0, flexShrink: 0 }}><IconChevronLeft size={20} /></button>
                  <div style={{ fontSize: 13, fontWeight: 700, color: T.text, whiteSpace: "nowrap" }}>{editIndex !== null ? `Editing set ${setLabels(sets)[editIndex] || editIndex + 1}` : nextWarmupIndex != null ? `Warmup ${nextWarmupIndex + 1}` : `Set ${setNum}`}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, fontSize: 12.5, color: T.dim, whiteSpace: "nowrap" }}>
                  {restEndsAt !== null && (
                    <span style={{ display: "flex", alignItems: "center", gap: 5, color: restOverSec > 0 ? T.accent : T.dim }}>
                      <span style={{ width: 6, height: 6, borderRadius: 999, background: T.accent }} />
                      <span style={{ fontVariantNumeric: "tabular-nums" }}>{restOverSec > 0 ? `+${mmss(restOverSec)}` : mmss(restLeft)}</span>
                    </span>
                  )}
                  {target && editIndex === null && <span>Target <b style={{ color: T.text, fontWeight: 600 }}>{target.weight} × {target.reps}</b></span>}
                </div>
              </div>
              {editIndex === null && (target || lastLogged) && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8, marginBottom: 12 }}>
                  {[
                    target && { key: "target", label: "Target", w: target.weight, r: target.reps, fill: () => { setWeight(String(target.weight)); setReps(String(target.reps)); } },
                    lastLogged && { key: "prev", label: "Previous set", w: lastLogged.weight, r: lastLogged.reps, fill: () => fillFrom(lastLogged) },
                  ].filter(Boolean).map((o) => (
                    <button key={o.key} onClick={o.fill} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minWidth: 0, height: 40, padding: "0 12px", background: T.surface2, border: `1px solid ${o.key === "target" ? T.accentDeep : T.line}`, borderRadius: 10, color: T.dim, fontSize: 12, whiteSpace: "nowrap" }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{o.label}</span>
                      <b style={{ color: o.key === "target" ? T.accent : T.text, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{o.w}×{o.r}</b>
                    </button>
                  ))}
                </div>
              )}
              {(() => {
                // Small/big step sizes per unit -- matches the plate sizes
                // people actually load (2.5/5 lb, 1.25/2.5 kg), so a tap
                // moves the number by an amount that corresponds to a real
                // plate change rather than an arbitrary round number.
                const weightSteps = unit === "kg" ? [1.25, 2.5] : [2.5, 5];
                function bumpWeight(delta) {
                  const cur = parseFloat(weight) || 0;
                  setWeight(String(Math.max(0, Math.round((cur + delta) * 100) / 100)));
                }
                function bumpReps(delta) {
                  const cur = parseInt(reps, 10) || 0;
                  setReps(String(Math.max(0, cur + delta)));
                }
                // Set entry restyle (v1.14.0): weight and reps as big numbers
                // you can read at arm's length. Tapping a number opens the
                // keypad (auto-replace, v1.13.5); steppers sit around it at
                // full 44px touch size.
                const stepBtn = { flex: 1, minWidth: 0, height: 44, borderRadius: BTN_RADIUS, border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 14, fontWeight: 700 };
                const roundBtn = { width: 48, height: 48, borderRadius: BTN_RADIUS, border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 22, fontWeight: 500, flexShrink: 0 };
                const bigNum = (missing) => ({ width: "100%", background: "none", border: `1px solid ${missing ? T.accent : "transparent"}`, borderRadius: 12, color: T.text, fontFamily: "'Chakra Petch', sans-serif", fontSize: 52, fontWeight: 700, lineHeight: 1.05, textAlign: "center", padding: "2px 0", cursor: "pointer", outline: "none", boxShadow: missing ? "0 0 0 2px rgba(196,163,90,0.25)" : "none" });
                return (
                  <>
                    <div style={{ marginBottom: 14 }}>
                      <div style={{ position: "relative" }}>
                        <input
                          ref={weightRef}
                          readOnly
                          inputMode="none"
                          value={weight}
                          placeholder="0"
                          aria-label={`Weight in ${unit}`}
                          onClick={(e) => { e.target.blur(); setExactEntryDraft(weight); setExactEntryFresh(true); setExactEntryField("weight"); }}
                          style={bigNum(highlightMissing.weight)}
                        />
                        <span style={{ position: "absolute", right: 14, bottom: 12, fontSize: 14, color: T.dim, pointerEvents: "none" }}>{unit}</span>
                      </div>
                      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                        <button onClick={() => bumpWeight(-weightSteps[1])} style={stepBtn}>−{weightSteps[1]}</button>
                        <button onClick={() => bumpWeight(-weightSteps[0])} style={stepBtn}>−{weightSteps[0]}</button>
                        <button onClick={() => bumpWeight(weightSteps[0])} style={stepBtn}>+{weightSteps[0]}</button>
                        <button onClick={() => bumpWeight(weightSteps[1])} style={stepBtn}>+{weightSteps[1]}</button>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <button onClick={() => bumpReps(-1)} aria-label="One less rep" style={roundBtn}>−</button>
                      <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
                        <input
                          ref={repsRef}
                          readOnly
                          inputMode="none"
                          value={reps}
                          placeholder="0"
                          aria-label="Reps"
                          onClick={(e) => { e.target.blur(); setExactEntryDraft(reps); setExactEntryFresh(true); setExactEntryField("reps"); }}
                          style={{ ...bigNum(highlightMissing.reps), fontSize: 44 }}
                        />
                        <span style={{ position: "absolute", right: 10, bottom: 10, fontSize: 14, color: T.dim, pointerEvents: "none" }}>reps</span>
                      </div>
                      <button onClick={() => bumpReps(1)} aria-label="One more rep" style={roundBtn}>+</button>
                    </div>
                  </>
                );
              })()}
              {exactEntryField && (() => {
                const isWeight = exactEntryField === "weight";
                const commit = () => {
                  if (isWeight) setWeight(exactEntryDraft || "0");
                  else setReps(exactEntryDraft || "0");
                  setExactEntryField(null);
                };
                const digit = (d) => {
                  if (d === "." && !isWeight) return;
                  if (exactEntryFresh) {
                    setExactEntryFresh(false);
                    setExactEntryDraft(d === "." ? "0." : d);
                    return;
                  }
                  if (d === "." && exactEntryDraft.includes(".")) return;
                  setExactEntryDraft((prev) => (prev === "0" && d !== "." ? d : prev + d));
                };
                const backspace = () => {
                  if (exactEntryFresh) { setExactEntryFresh(false); setExactEntryDraft(""); return; }
                  setExactEntryDraft((prev) => prev.slice(0, -1));
                };
                const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", isWeight ? "." : "", "0", "⌫"];
                return (
                  <div style={{ position: "fixed", inset: 0, background: "rgba(10,11,13,0.85)", zIndex: 70, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
                    <div style={{ width: "100%", maxWidth: 400, background: T.bg, borderTop: `1px solid ${T.line}`, borderRadius: "16px 16px 0 0", padding: "16px 16px calc(16px + env(safe-area-inset-bottom, 0px))", boxSizing: "border-box" }}>
                      <div style={{ fontSize: 11, color: T.dim, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>{isWeight ? `Weight (${unit})` : "Reps"}</div>
                      <div style={{ background: T.surface2, border: `1px solid ${T.accent}`, borderRadius: 10, color: T.text, fontFamily: "'Chakra Petch', sans-serif", fontSize: 30, fontWeight: 700, textAlign: "center", padding: "8px 0", marginBottom: 10 }}>
                        <span style={exactEntryFresh && exactEntryDraft ? { background: "rgba(196,163,90,0.35)", borderRadius: 4, padding: "0 4px" } : undefined}>{exactEntryDraft || "0"}</span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 10 }}>
                        {keys.map((k, i) => k === "" ? (
                          <div key={i} />
                        ) : (
                          <button
                            key={i}
                            onClick={() => (k === "⌫" ? backspace() : digit(k))}
                            style={{ padding: "13px 0", border: `1px solid ${T.line}`, background: T.surface2, color: T.text, fontSize: 19, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button onClick={() => setExactEntryField(null)} style={{ flex: 1, padding: "12px 0", border: `1px solid ${T.line}`, background: "none", color: T.dim, fontSize: 15, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Cancel</button>
                        <button onClick={commit} style={{ flex: 2, padding: "12px 0", border: "none", background: T.accent, color: T.bg, fontSize: 16, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Done</button>
                      </div>
                    </div>
                  </div>
                );
              })()}
              <button onClick={togglePlateCalc} aria-expanded={showCalc} style={{ marginTop: 14, width: "100%", minHeight: 46, padding: "0 2px", border: "none", borderTop: `1px solid ${T.line}`, borderBottom: showCalc ? "none" : `1px solid ${T.line}`, background: "none", color: T.text, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}><IconBarbell size={15} /> Plates</span>
                <span style={{ color: T.dim, fontSize: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {showCalc ? "Hide ▴" : (() => {
                    const g = greedyPerSide(parseFloat(weight) || 0, barWeight, unit, ex && ex.muscle, plateSides);
                    return g.stack.length ? `${g.stack.join(" + ")}${plateSides === 1 ? "" : " per side"} ›` : "Show ›";
                  })()}
                </span>
              </button>
              {showCalc && (
                <div style={{ marginTop: 10, background: T.surface2, border: `1px solid ${T.line}`, borderRadius: 12, padding: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10, flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <div style={{ fontSize: 12, color: T.dim }}>Starting weight</div>
                      <button onClick={() => setShowBarInfo(!showBarInfo)} aria-label="What's starting weight?" style={{ width: 16, height: 16, borderRadius: 999, border: `1px solid ${T.dim}`, background: "none", color: T.dim, fontSize: 10, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 0, flexShrink: 0 }}>i</button>
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      {BAR_PRESETS[unit].map((b) => (
                        <button key={b} onClick={() => { setBarMode(b); setWeight(String(b + plateSides * stackSum)); saveStartingWeight(b); }} style={{ padding: "4px 12px", fontSize: 13, border: `1px solid ${barMode === b ? T.accent : T.line}`, background: barMode === b ? "rgba(196,163,90,0.12)" : "none", color: barMode === b ? T.text : T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{b} {unit}</button>
                      ))}
                      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                        <input inputMode="decimal" placeholder="Custom" value={customBar}
                          onFocus={() => { setBarMode("custom"); const nb = parseFloat(customBar) || 0; setWeight(String(nb + plateSides * stackSum)); }}
                          onChange={(e) => { const v = e.target.value.replace(/[^0-9.]/g, ""); setCustomBar(v); setBarMode("custom"); const nb = parseFloat(v) || 0; setWeight(String(nb + plateSides * stackSum)); }}
                          onBlur={() => saveStartingWeight(parseFloat(customBar) || 0)}
                          style={{ width: 62, padding: "4px 8px", borderRadius: 8, fontSize: 12, border: `1px solid ${barMode === "custom" ? T.accent : T.line}`, background: barMode === "custom" ? "rgba(196,163,90,0.12)" : "none", color: T.text, outline: "none", textAlign: "center", boxSizing: "border-box" }} />
                        {customBar && <span style={{ fontSize: 11, color: T.dim }}>{unit}</span>}
                      </div>
                    </div>
                  </div>
                  {showBarInfo && (
                    <div style={{ fontSize: 12, color: T.dim, lineHeight: 1.5, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 8, padding: "8px 10px", marginBottom: 10 }}>
                      Starting weight is the empty weight of whatever you're loading: the bar, both machine arms combined, a trap bar, or an EZ curl bar. Use 0 for plate-loaded machines with no bar weight of their own. The plates shown follow the weight above, loaded with the fewest plates. Pick One side for a T-bar, a landmine or a plate on a belt. Your choice is saved for this exercise. Tap a plate to remove it or add your own below; the weight updates to match.
                    </div>
                  )}
                  <div role="group" aria-label="Where plates go" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, color: T.dim }}>Plates go on</span>
                    <span style={{ display: "flex", gap: 6 }}>
                      {[[2, "Both sides"], [1, "One side"]].map(([n, label]) => (
                        <button key={n} aria-pressed={plateSides === n} onClick={() => updateSetup("_plateSides", String(n))} style={{ minHeight: 36, padding: "4px 14px", fontSize: 13, border: `1px solid ${plateSides === n ? T.accent : T.line}`, background: plateSides === n ? "rgba(196,163,90,0.12)" : "none", color: plateSides === n ? T.text : T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{label}</button>
                      ))}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", height: 104, marginBottom: 8 }}>
                    {/* Left half — mirrors the right, outermost plate furthest from center. Loaded on one side, there isn't one. */}
                    {plateSides === 2 && <div style={{ display: "flex", alignItems: "center", flex: 1, justifyContent: "flex-end" }}>
                      <div style={{ height: 8, width: 24, background: tc("#575B61"), borderRadius: 2 }} />
                      {[...loaded].reverse().map((v, i) => { const p = plateByValue(unit, v); return <div key={i} onClick={() => removePlate(loaded.length - 1 - i)} title={`${v} ${unit} — tap to remove`} style={{ height: p.h, width: p.w, background: p.color, borderRadius: 3, marginRight: 2, border: p.dark ? `1px solid ${tc("#3B4049")}` : "none", cursor: "pointer" }} />; })}
                      <div style={{ height: 26, width: 8, background: tc("#575B61"), borderRadius: 2, marginRight: 2 }} />
                    </div>}
                    {/* Center grip */}
                    <div style={{ height: 10, width: plateSides === 1 ? 90 : 46, background: tc("#3B4049"), borderRadius: 2, flexShrink: 0 }} />
                    {/* Right half */}
                    <div style={{ display: "flex", alignItems: "center", flex: 1 }}>
                      <div style={{ height: 26, width: 8, background: tc("#575B61"), borderRadius: 2, marginLeft: 2 }} />
                      {loaded.map((v, i) => { const p = plateByValue(unit, v); return <div key={i} onClick={() => removePlate(i)} title={`${v} ${unit} — tap to remove`} style={{ height: p.h, width: p.w, background: p.color, borderRadius: 3, marginLeft: 2, border: p.dark ? `1px solid ${tc("#3B4049")}` : "none", cursor: "pointer" }} />; })}
                      <div style={{ height: 8, width: 24, background: tc("#575B61"), borderRadius: 2, marginLeft: 2 }} />
                    </div>
                  </div>
                  <div style={{ fontSize: 13, color: T.text, minHeight: 18, textAlign: "center" }}>
                    {loaded.length > 0 ? <>{plateSides === 1 ? "One side" : "Per side"}: {loaded.join(" + ")} · Total <b>{barWeight + plateSides * stackSum} {unit}</b></> : (parseFloat(weight) || 0) < barWeight ? <span style={{ color: T.dim }}>Below the {barWeight} {unit} starting weight</span> : <span style={{ color: T.dim }}>Empty · starting weight {barWeight} {unit}</span>}
                    {plateLeftover > 0 && <div style={{ fontSize: 11.5, color: tc("#D9894A"), marginTop: 2 }}>{+plateLeftover.toFixed(2)} {unit}{plateSides === 1 ? "" : " per side"} can't be loaded with your plates</div>}
                  </div>
                  <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap", justifyContent: "center" }}>
                    {availablePlates(unit, ex && ex.muscle).map((p) => (
                      <button key={p.value} onClick={() => addPlate(p.value)} style={{ padding: "5px 10px", borderRadius: 8, fontSize: 12, fontWeight: 600, border: p.dark ? `1px solid ${tc("#3B4049")}` : "none", background: p.color, color: p.dark ? T.text : (unit === "lb" && p.value === 35) || (unit === "kg" && p.value === 15) ? tc("#1B1E23") : T.bg }}>+{p.value}</button>
                    ))}
                    <button onClick={clearPlates} style={smallBtn}>Clear</button>
                  </div>
                </div>
              )}
              <div style={{ position: "sticky", bottom: -16, margin: "14px -16px -16px", padding: "12px 16px max(16px, env(safe-area-inset-bottom, 0px))", background: T.surface, borderTop: `1px solid ${T.line}`, zIndex: 1 }}>
              <div style={{ ...(highlightMissing.rir ? { background: "rgba(196,163,90,0.1)", borderRadius: 12, padding: 8, margin: "0 -8px" } : {}) }}>
                <div style={{ fontSize: 12.5, color: highlightMissing.rir ? T.accent : T.dim, marginBottom: 6, fontWeight: highlightMissing.rir ? 700 : 400 }}>
                  Reps in reserve{highlightMissing.rir ? " — pick one" : ""}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {[0, 1, 2, 3, 4].map((v) => (
                    <button key={v} onClick={() => { setRir(v); setHighlightMissing((h) => ({ ...h, rir: false })); }} style={{ flex: 1, padding: "12px 0", fontSize: 18, fontWeight: 700, border: `1px solid ${rir === v ? T.accent : (highlightMissing.rir ? T.accent : T.line)}`, background: rir === v ? "rgba(196,163,90,0.15)" : T.surface2, color: rir === v ? T.text : T.dim, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>{v === 4 ? "4+" : v}</button>
                  ))}
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
                {editIndex !== null && (
                  <button onClick={() => { const at = editIndex; setWizardOpen(false); setShowCalc(false); setEditIndex(null); deleteLoggedSet(exIdx, at); }} style={{ flexShrink: 0, padding: "15px 18px", border: `1px solid ${T.danger}`, background: "none", color: T.danger, fontSize: 17, fontWeight: 600, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>Delete set</button>
                )}
                <button onClick={saveSet} style={{ flex: 1, padding: "15px 0", border: "none", background: T.accent, color: T.bg, fontSize: 17, fontWeight: 700, ...BTN_TEXT, borderRadius: BTN_RADIUS }}>
                  {editIndex !== null ? "Save changes" : "Log set"}
                </button>
              </div>
              </div>
            </div>
        </div>
        )}
        {showBackOff && target && (() => {
          const basis = backOffBasis();
          return <BackOffSheet exerciseName={ex.short || ex.name} target={basis.target} planned={ex.planned} range={basis.range} unit={unit} step={basis.step} current={basis.current} onConfirm={confirmBackOff} onClose={() => setShowBackOff(false)} />;
        })()}
      </div>
      {groupSessionId && groupViewFor && (
        <GroupLiftView
          userId={user.id}
          members={group.members}
          lifts={group.lifts}
          myLifts={myGroupLifts}
          exercises={workout.filter((w, i, arr) => arr.findIndex((o) => o.id === w.id) === i).map((w) => ({ id: w.id, name: w.short || w.name }))}
          nameFor={(id) => { const l = library.find((x) => x.id === id); return l ? (l.short || l.name) : null; }}
          initialExerciseId={groupViewFor}
          unit={unit}
          onClose={() => setGroupViewFor(null)}
          onLeave={() => leaveGroup("finished")}
        />
      )}
    </div>
  );
}
