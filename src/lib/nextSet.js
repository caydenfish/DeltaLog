// What to load for the next set, given what's been logged today
// (v1.33.2). Pure functions only, same split as programEngine.js.
//
// Evidence:
//   - Taking 10RM sets to failure at a fixed weight, reps fall below 8-12
//     on most later sets. Dropping the load 5-10% per set kept most sets
//     in range; 0% and 15% did not ("Planned intensity reduction to
//     maintain repetitions within recommended hypertrophy range", PubMed
//     23170750; similar 10-15% in Willardson et al. 2012, 1 min rest).
//   - Reps still fall with 3 and 5 minutes of rest, just less (Richmond
//     and Godard 2004).
// Judgment calls, not from a study: how the 5-10% is spread across rest
// times, halving it at RIR 1 and dropping it at RIR 2+, and how fast the
// person's own numbers replace the default.

import { e1RM, weightForReps } from "./programEngine";
import { roundToStep } from "./weight";

const DROP_SHORT_REST = 0.10; // 1 min or less
const DROP_LONG_REST = 0.05; // 3 min or more
const DROP_MAX = 0.15;

export function defaultDrop(restSeconds) {
  const k = Math.max(0, Math.min(1, ((restSeconds || 90) - 60) / 120));
  return DROP_SHORT_REST + (DROP_LONG_REST - DROP_SHORT_REST) * k;
}

const score = (s) => e1RM(s.weight, s.reps, s.rir ?? 0);
const effort = (s) => ((s.rir ?? 0) <= 0 ? 1 : s.rir === 1 ? 0.5 : 0);

// Expected loss after an all-out set: the default counts as one
// observation, then each drop actually seen today counts as another.
export function expectedDrop(sets, restSeconds) {
  const seen = [];
  for (let i = 1; i < sets.length; i++) {
    const a = score(sets[i - 1]);
    const b = score(sets[i]);
    if (a > 0 && b > 0 && effort(sets[i - 1]) === 1) seen.push(Math.max(0, Math.min(DROP_MAX, 1 - b / a)));
  }
  const drop = [defaultDrop(restSeconds), ...seen].reduce((t, d) => t + d, 0) / (seen.length + 1);
  return { drop, measured: seen.length };
}

// Most reps possible at `weight` for this one-rep max.
export function repsAt(oneRM, weight) {
  if (!(weight > 0) || oneRM < weight) return 0;
  const low = Math.floor((1.0278 - weight / oneRM) / 0.0278 + 1e-6);
  if (low < 7) return Math.max(1, Math.min(6, low), Math.floor(30 * (oneRM / weight - 1) + 1e-6) >= 7 ? 7 : 0);
  return Math.max(6, Math.floor(30 * (oneRM / weight - 1) + 1e-6));
}

// `sets` are today's working sets, oldest first. Returns null with nothing
// to go on. Picks the loadable weight expected to land in the rep range;
// if the jumps are too big for any to, the one that misses by least, with
// an honest rep number. Falling short counts double: a few extra reps at
// the lighter weight beat jumping up and dropping out of the range.
export function nextSetTarget(sets, range, step, restSeconds) {
  const last = sets[sets.length - 1];
  const now = last ? score(last) : 0;
  if (!(now > 0)) return null;
  const { drop, measured } = expectedDrop(sets, restSeconds);
  const applied = drop * effort(last);
  const oneRM = now * (1 - applied);
  const mid = Math.round((range.low + range.high) / 2);
  const ideal = weightForReps(oneRM, mid);
  const base = Math.floor(ideal / step + 1e-6) * step;
  const pick = [base, base + step]
    .filter((w) => w > 0)
    .map((w) => {
      const weight = roundToStep(w, step);
      const reps = repsAt(oneRM, weight);
      return { weight, reps, miss: Math.max(0, 2 * (range.low - reps), reps - range.high), off: Math.abs(weight - ideal) };
    })
    .sort((a, b) => a.miss - b.miss || a.off - b.off)[0];
  const reps = pick.reps < range.low ? Math.max(1, pick.reps) : pick.reps > range.high ? range.high : mid;
  return { weight: pick.weight, reps, oneRM, drop: applied, measured, last, lastE1RM: now };
}
