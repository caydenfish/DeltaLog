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
const COARSE = 0.15; // one jump is over 15% of the weight

export function defaultDrop(restSeconds) {
  const k = Math.max(0, Math.min(1, ((restSeconds || 90) - 60) / 120));
  return DROP_SHORT_REST + (DROP_LONG_REST - DROP_SHORT_REST) * k;
}

const score = (s, body = 0) => e1RM(s.weight + body, s.reps, s.rir ?? 0);
const effort = (s) => ((s.rir ?? 0) <= 0 ? 1 : s.rir === 1 ? 0.5 : 0);

// Expected loss after an all-out set: the default counts as one
// observation, then each drop actually seen today counts as another.
export function expectedDrop(sets, restSeconds, body = 0) {
  const seen = [];
  for (let i = 1; i < sets.length; i++) {
    const a = score(sets[i - 1], body);
    const b = score(sets[i], body);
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

// How much of someone's body a lift moves, on top of any weight added:
// all of it for dips, pull-ups and chin-ups, and about 72% for push-ups
// (69% at the top, 75% at the bottom; Suprak et al. 2011). Zero for
// everything else, and for machine or assisted versions.
export function bodyShare(name = "") {
  if (/assisted|machine|bench dip|band|incline|decline|deficit|scapular/i.test(name)) return 0;
  if (/\b(dips?|pull-?ups?|chin-?ups?|muscle-?ups?)\b/i.test(name)) return 1;
  return /\bpush-?ups?\b/i.test(name) ? 0.72 : 0;
}

// The loadable weight and reps for this one-rep max, always inside the
// range and aiming for the middle of it (10 for 8-12). Of the weights
// expected to land in the range, takes the one closest to that aim. When the jumps are too big for any to, takes the heaviest
// one that's too light and stops at the top of the range (`light`): a few
// reps in reserve beats dropping out of it. On light lifts a full jump can
// be half the weight, so there it also tries the half step
// (`range.finer`, set by the caller) and says so (`half`). `short` means even the
// lightest weight is likely too heavy. `body` is body weight moved on top.
export function pickLoad(oneRM, range, step, body = 0) {
  const mid = Math.round((range.low + range.high) / 2);
  const ideal = weightForReps(oneRM, mid) - body;
  if (range.finer && !body && step / ideal > COARSE) {
    const { finer, ...plain } = range;
    const full = pickLoad(oneRM, plain, step, body);
    if (!full.light && !full.short) return full;
    const half = pickLoad(oneRM, plain, finer, body);
    return { ...half, half: roundToStep(half.weight / step, 1) * step !== half.weight };
  }
  const least = body > 0 ? 0 : 1;
  const all = [];
  for (let k = least; k <= Math.max(least, Math.ceil(ideal / step) + 1); k++) {
    const weight = roundToStep(k * step, step);
    all.push({ weight, can: repsAt(oneRM, weight + body), off: Math.abs(weight - ideal) });
  }
  const fits = all.filter((x) => x.can >= range.low && x.can <= range.high).sort((a, b) => a.off - b.off || a.weight - b.weight)[0];
  if (fits) return { weight: fits.weight, reps: mid };
  const light = all.filter((x) => x.can > range.high).pop();
  if (light) return { weight: light.weight, reps: range.high, light: true };
  return { weight: all[0].weight, reps: range.low, short: true };
}

// `sets` are today's working sets, oldest first. Returns null with nothing
// to go on.
export function nextSetTarget(sets, range, step, restSeconds, body = 0) {
  const last = sets[sets.length - 1];
  const now = last ? score(last, body) : 0;
  if (!(now > 0)) return null;
  const { drop, measured } = expectedDrop(sets, restSeconds, body);
  const applied = drop * effort(last);
  const oneRM = now * (1 - applied);
  return { ...pickLoad(oneRM, range, step, body), oneRM, drop: applied, measured, last, lastE1RM: now };
}
