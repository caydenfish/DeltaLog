// "Build from my most-used" and the set guide in the template builder
// (v1.36.0). Pure logic, no network.
//
// Targets:
//  - The low end of the weekly range for the person's training focus (10
//    for growth, 6 for strength; see FOCUS_RANGES in WeeklyVolume.jsx for
//    the sources), split across the times you'll run the template.
//  - No more than 11 per muscle in one session: past about that point
//    extra sets stopped showing a detectable benefit (Remmert et al., 2025).
// Sets are counted the way the rest of the app does it (lib/volume.js):
// 1 for a main muscle, half for an assisting one. What each day should
// cover (an incline press, a leg curl) is standard programming practice,
// not a number from a study.
import { resolveMuscle } from "./muscleTaxonomy";
import { SECONDARY_SET_WEIGHT } from "./volume";

export const SESSION_MAX = 11;
const USUAL_MAX = 4; // sets of one exercise; a 5th only to close a gap of one
const MAX_SESSION_SETS = 24;

// regions: which muscle regions count toward it. `find` picks sensible
// suggestions from the library when nothing has been logged for it.
// `also` is a part that's easy to miss even when the total looks fine.
const M = {
  chest: { label: "Chest", regions: ["Upper Chest", "Mid Chest", "Lower Chest"], find: /bench press|chest press|flat press/i, also: { label: "Upper chest", regions: ["Upper Chest"], find: /incline.*(press|fly)/i } },
  sideDelts: { label: "Side delts", regions: ["Side Delts"], find: /lateral raise/i },
  rearDelts: { label: "Rear delts", regions: ["Rear Delts"], find: /rear delt|reverse.*fly|face pull/i },
  triceps: { label: "Triceps", regions: ["Triceps"], find: /pushdown|tricep.*extension|skull/i },
  lats: { label: "Lats", regions: ["Lats"], find: /pulldown|pull-?up|chin-?up/i },
  upperBack: { label: "Upper back", regions: ["Mid Traps", "Rhomboids", "Upper Traps"], find: /\brow\b/i },
  biceps: { label: "Biceps", regions: ["Biceps", "Brachialis"], find: /(bicep|hammer|preacher|dumbbell|ez.?bar).*curl/i },
  quads: { label: "Quads", regions: ["Quads"], find: /leg press|hack squat|leg extension|back squat/i },
  hamstrings: { label: "Hamstrings", regions: ["Hamstrings"], find: /leg curl|romanian|hamstring curl/i },
  glutes: { label: "Glutes", regions: ["Glutes"], find: /hip thrust|glute bridge|split squat/i },
  calves: { label: "Calves", regions: ["Calves"], find: /calf raise/i },
  abs: { label: "Abs", regions: ["Abs"], find: /crunch|leg raise/i },
  obliques: { label: "Obliques", regions: ["Obliques"], find: /woodchop|side plank|russian twist|side bend/i },
};
export const GUIDE_DAYS = [
  { key: "push", label: "Push", muscles: ["chest", "sideDelts", "triceps"] },
  { key: "pull", label: "Pull", muscles: ["lats", "upperBack", "rearDelts", "biceps"] },
  { key: "legs", label: "Legs", muscles: ["quads", "hamstrings", "glutes", "calves"] },
  { key: "upper", label: "Upper", muscles: ["chest", "lats", "upperBack", "sideDelts", "biceps", "triceps"] },
  { key: "full", label: "Full body", muscles: ["quads", "hamstrings", "chest", "lats", "upperBack", "sideDelts"] },
  { key: "core", label: "Core", muscles: ["abs", "obliques"] },
];
const dayOf = (key) => GUIDE_DAYS.find((d) => d.key === key);
export const sessionTarget = ({ perWeek, weekly }) => Math.min(SESSION_MAX, Math.ceil(weekly / Math.max(1, perWeek)));

const regionsOf = (list) => (list || []).map((raw) => resolveMuscle(raw)?.detailed).filter(Boolean);
// 1 if the exercise trains it directly, half if it assists, else 0.
function credit(ex, regions) {
  if (regionsOf(ex.rawPrimaryMuscles?.length ? ex.rawPrimaryMuscles : ex.primaryMuscles).some((r) => regions.includes(r))) return 1;
  if (regionsOf(ex.rawSecondaryMuscles?.length ? ex.rawSecondaryMuscles : ex.secondaryMuscles).some((r) => regions.includes(r))) return SECONDARY_SET_WEIGHT;
  return 0;
}
const setsFor = (picks, regions) => picks.reduce((n, p) => n + p.planned * credit(p, regions), 0);
const hits = (ex, regions) => credit(ex, regions) === 1;
const isCompound = (ex) => (ex.mechanism ? /compound/i.test(ex.mechanism) : ["squat", "hinge", "lunge", "press", "row"].includes(ex.pattern));

// The exercise with room for another set, if that's the simplest fix.
function roomFor(picks, regions, gap) {
  return picks.filter((p) => hits(p, regions) && (p.planned < USUAL_MAX || (gap <= 1 && p.planned === USUAL_MAX)))
    .sort((a, b) => a.planned - b.planned)[0] || null;
}

// Best library match for a gap: something you've done, then a favorite,
// then a common machine or dumbbell version.
function suggestFor(muscle, library, picks) {
  const have = new Set(picks.map((p) => p.id));
  const options = library.filter((l) => !have.has(l.id) && hits(l, muscle.regions));
  const score = (l) => (l.sessions || 0) * 10 + (l.isFavorite ? 5 : 0) + (muscle.find.test(l.name) ? 4 : 0) + (["Machine", "Cable", "Dumbbell"].includes(l.equipment) ? 1 : 0) - l.name.length / 100;
  return options.sort((a, b) => score(b) - score(a))[0] || null;
}

// Rows for the guide panel. Works for any template, not just built ones.
export function guideFor(picks, plan, library = []) {
  const target = sessionTarget(plan);
  return dayOf(plan.day).muscles.flatMap((key) => {
    const m = M[key];
    const sets = setsFor(picks, m.regions);
    const direct = picks.filter((p) => hits(p, m.regions));
    const row = { key, label: m.label, sets, target, status: sets >= target ? (sets > SESSION_MAX ? "high" : "ok") : "low", suggestion: null, raise: null };
    if (row.status === "low") {
      row.raise = roomFor(picks, m.regions, target - sets);
      if (!row.raise) row.suggestion = suggestFor(m, library, picks);
    }
    const rows = [row];
    if (m.also && direct.length && !picks.some((p) => hits(p, m.also.regions))) {
      rows.push({ key: `${key}-also`, label: m.also.label, status: "missing", suggestion: suggestFor(m.also, library, picks) });
    }
    return rows;
  });
}

// Picks your most-logged exercise for each muscle the day needs, then adds
// sets (or your next most-logged exercise) until each reaches its target.
// Only ever uses exercises you've done; gaps are left for the guide.
export function buildFromHistory(library, plan, newPick, baseSets = 3) {
  const target = sessionTarget(plan);
  const used = library.filter((l) => l.sessions > 0).sort((a, b) => b.sessions - a.sessions || (b.lastPerformedAt || "").localeCompare(a.lastPerformedAt || ""));
  const picks = [];
  const total = () => picks.reduce((n, p) => n + p.planned, 0);
  const add = (regions, sets) => {
    const ex = used.find((l) => hits(l, regions) && !picks.some((p) => p.id === l.id));
    const planned = Math.min(sets, MAX_SESSION_SETS - total());
    if (!ex || planned < 2) return false;
    picks.push({ ...newPick(ex), planned, mechanism: ex.mechanism, pattern: ex.pattern, sessions: ex.sessions });
    return true;
  };
  const muscles = dayOf(plan.day).muscles.map((k) => M[k]);
  // One exercise per muscle first, so nothing is crowded out.
  const start = Math.min(baseSets, target);
  for (const m of muscles) if (!picks.some((p) => hits(p, m.regions))) add(m.regions, start);
  for (const m of muscles) if (m.also && !picks.some((p) => hits(p, m.also.regions))) add(m.also.regions, start);
  // Then top up whichever muscle is furthest from its target, so the
  // session cap doesn't always short the last ones on the list.
  const stuck = new Set();
  while (total() < MAX_SESSION_SETS) {
    const next = muscles.map((m) => ({ m, sets: setsFor(picks, m.regions) }))
      .filter((x) => x.sets < target && !stuck.has(x.m)).sort((a, b) => a.sets - b.sets)[0];
    if (!next) break;
    // A second movement you already do beats a 5th set of the first.
    const room = roomFor(picks, next.m.regions, Infinity);
    if (room) { room.planned += 1; continue; }
    if (add(next.m.regions, 2)) continue;
    const last = roomFor(picks, next.m.regions, target - next.sets);
    if (last) last.planned += 1;
    else stuck.add(next.m);
  }
  // Big lifts first, while fresh.
  return picks.map((p, i) => ({ p, i })).sort((a, b) => isCompound(b.p) - isCompound(a.p) || a.i - b.i)
    .map(({ p: { mechanism, pattern, sessions, ...pick } }) => pick);
}

// The day an existing template looks most like: the one whose muscles it
// covers most completely.
export function guessDay(picks) {
  if (!picks.length) return "push";
  const score = (d) => {
    const covered = d.muscles.filter((k) => setsFor(picks, M[k].regions) >= 1).length;
    const inside = picks.filter((p) => d.muscles.some((k) => hits(p, M[k].regions))).length;
    return covered / d.muscles.length + inside / picks.length;
  };
  return [...GUIDE_DAYS].sort((a, b) => score(b) - score(a))[0].key;
}
