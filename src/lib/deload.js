// "Back off this exercise" (v1.33.0): a deliberate step down on one lift,
// with the reason deciding what changes. Pure functions only, no Supabase
// or React, same split as programEngine.js.
//
// What the evidence does and doesn't support, so nobody oversells this:
//   - Backing off briefly doesn't cost muscle. A full week off mid-program
//     left growth unchanged and leaned slightly negative for strength
//     (Coleman et al. 2024); cutting to 2 sets once a week at normal loads
//     cost nothing measurable (Pancar et al. 2026).
//   - Strength and size hold on very little volume if load stays up
//     (Spiering et al. 2021). Hence "worn" cuts sets and reps, not weight.
//   - Growth is similar across loads when sets are hard, while strength
//     favors heavier work (Lopez et al. 2021). Hence "form" goes lighter.
//   - No trial has tested backing off a single exercise. How far to cut is
//     a judgment call and the UI says so.
//   - Pain gets no formula. The person picks the load.
//
// Stored as exercise_defaults.deload (migration_079). Weights are lb.

import { e1RM, weightForReps } from "./programEngine";
import { roundToStep } from "./weight";

export const DELOAD_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const FORM_FACTOR = 0.9;
export const PAIN_START_FACTOR = 0.8;
const MAX_WINDOWS = 8;

export const DELOAD_REASONS = [
  {
    key: "heavy", title: "Too heavy", sub: "Restart from what you can do now",
    why: "Uses only your most recent sets, not the sessions before them. You build back up from here at your usual pace.",
    effort: "Train as normal.",
  },
  {
    key: "worn", title: "Worn down", sub: "Same weight, fewer sets, one week",
    why: "Strength and size hold on far fewer sets if the weight stays up (Spiering et al. 2021). How far to cut is our judgment.",
    effort: "Stop 3 to 4 reps short of failure.",
  },
  {
    key: "form", title: "Working on form", sub: "About 10% lighter until you say so",
    why: "Muscle grows about the same from lighter weight if sets stay hard (Lopez et al. 2021). The 10% is our judgment.",
    effort: "Stop about 3 reps short of failure.",
  },
  {
    key: "pain", title: "Something hurts", sub: "You pick the weight, it never goes up",
    why: "No formula here on purpose. If pain lingers or gets worse, stop and see a professional.",
    effort: "Stop if it gets worse.",
  },
];

export const deloadReason = (key) => DELOAD_REASONS.find((r) => r.key === key) || null;

const time = (iso) => (iso ? new Date(iso).getTime() : 0);

// The back-off in force right now, or null. "worn" runs out by itself
// after a week. "heavy" is a one-time reset: it's done as soon as a
// session has been finished on it, and normal progression takes over.
export function activeDeload(d, lastCompletedAt = null, now = Date.now()) {
  if (!d || !d.reason || !deloadReason(d.reason)) return null;
  if (d.endsAt && now >= time(d.endsAt)) return null;
  if (d.reason === "heavy" && time(lastCompletedAt) > time(d.startedAt)) return null;
  return d;
}

// Working sets to do while backed off. Only "worn" changes the count.
export function deloadSets(planned, d) {
  return d && d.reason === "worn" ? Math.max(1, Math.ceil(planned / 2)) : planned;
}

// Weight and reps for a set with this rep range. `e1rm` and `weight` on
// the record are already converted to the display unit by the caller.
export function deloadTarget({ reason, e1rm, weight }, range, step) {
  const mid = Math.round((range.low + range.high) / 2);
  const normal = roundToStep(weightForReps(e1rm, mid), step);
  if (reason === "worn") {
    return { weight: normal, reps: Math.max(1, mid >= 8 ? mid - 4 : mid - 3) };
  }
  if (reason === "form") {
    const lighter = Math.min(roundToStep(normal * FORM_FACTOR, step), roundToStep(normal - step, step));
    return { weight: lighter > 0 ? lighter : normal, reps: range.high };
  }
  if (reason === "pain") return { weight, reps: mid };
  // heavy: rounds down, since rounding up can land right back on the
  // weight that was too much. The small allowance is for the saved max
  // being rounded, which used to cost a whole extra step.
  return { weight: Math.max(step, Math.floor(weightForReps(e1rm, mid) / step + 0.03) * step), reps: mid };
}

// Builds the record for a new back-off. `target` is the normal target it
// steps down from; `current` is the best recent evidence of what the
// person can do now (today's last working set, else last session's best) and
// `evidenceAt` is when that happened: a "heavy" reset stops counting
// anything older. Both in display units; toLb converts for storage.
export function startDeload({ reason, target, current, evidenceAt, painWeight, prev, range, step, toLb, now = Date.now() }) {
  const mid = Math.round((range.low + range.high) / 2);
  let e1 = e1RM(target.weight, target.reps, 0);
  if (reason === "heavy") {
    const cur = current ? e1RM(current.weight, current.reps, current.rir ?? 0) : 0;
    const stepDown = e1RM(Math.max(step, target.weight - step), mid, 0);
    // Always at least one step below the weight they just called too heavy.
    e1 = cur > 0 ? Math.min(cur, stepDown) : stepDown;
  }
  return {
    reason,
    startedAt: new Date(now).toISOString(),
    endsAt: reason === "worn" ? new Date(now + DELOAD_WEEK_MS).toISOString() : null,
    e1rm: toLb(e1),
    weight: reason === "pain" ? toLb(painWeight) : null,
    ignoreBefore: reason === "heavy" ? evidenceAt || null : prev?.ignoreBefore || null,
    windows: closeWindows(prev, now),
  };
}

// Past back-offs worth remembering. Only "worn" and "form" are lighter by
// choice, so only those are left out of averages. Pain sessions stay in on
// purpose: the target then climbs back gradually instead of jumping to the
// old weight. "heavy" sessions are real, full-effort sessions.
function closeWindows(d, now) {
  const past = Array.isArray(d?.windows) ? d.windows : [];
  if (!d || (d.reason !== "worn" && d.reason !== "form")) return past;
  const to = d.endsAt && time(d.endsAt) < now ? d.endsAt : new Date(now).toISOString();
  return [...past, { from: d.startedAt, to }].slice(-MAX_WINDOWS);
}

// The record once the person taps End now.
export function endDeload(d, now = Date.now()) {
  if (!d) return null;
  // Taking back a "too heavy" reset also forgets where it drew the line.
  const undone = d.reason === "heavy";
  return { reason: null, windows: closeWindows(d, now), ignoreBefore: undone ? null : d.ignoreBefore || null };
}

export function isDeloadSession(completedAt, d, now = Date.now()) {
  if (!d || !completedAt) return false;
  const t = time(completedAt);
  return closeWindows(d, now).some((w) => t >= time(w.from) && t <= time(w.to));
}

// Sessions that should count toward the next target, newest first. If a
// long back-off has pushed every normal session out of the 30-day window,
// the lighter sessions are used after all: starting low and climbing beats
// guessing.
export function sessionsForTarget(sessions, d, now = Date.now()) {
  if (!d) return sessions;
  const since = time(d.ignoreBefore);
  const fresh = since ? sessions.filter((s) => time(s.completedAt) >= since) : sessions;
  const base = fresh.length > 0 ? fresh : sessions;
  const normal = base.filter((s) => !isDeloadSession(s.completedAt, d, now));
  return normal.length > 0 ? normal : base;
}
