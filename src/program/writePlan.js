// Writes a whole running plan around someone's week. No network and no
// React, so it can be tested alone. Every rule has its source in sources.js.
import { EASE, addDays, daysBetween, focusOf, miles, planWeeks, plannedMiles, dowOf } from "./plan";

export const RACES = [
  { key: "5k", label: "5K", miles: 3.1, long: 6, week: 15, taper: 1 },
  { key: "10k", label: "10K", miles: 6.2, long: 9, week: 20, taper: 1 },
  { key: "half", label: "Half", name: "Half marathon", miles: 13.1, long: 13, week: 24, taper: 2 },
  { key: "full", label: "Marathon", miles: 26.2, long: 20, week: 38, taper: 3 },
];
export const raceOf = (key) => RACES.find((r) => r.key === key);
// Share of running time at threshold and above it; the rest is easy.
export const MIX = {
  new: { label: "Under 2 years", tempo: 0.2, hard: 0.1 },
  mid: { label: "2 to 5", tempo: 0.2, hard: 0.1 },
  old: { label: "Over 5", tempo: 0.05, hard: 0.15 },
};
export const LEG_NOTES = ["Skip it, or keep it very light this close to race day", "Same weight, about half the sets"];
const CUTS = { 0: [], 1: [0.5], 2: [0.6, 0.45], 3: [0.75, 0.6, 0.45] }; // of the biggest week
const LONG_SHARE = { 2: 0.6, 3: 0.5, 4: 0.44, 5: 0.4, 6: 0.36, 7: 0.33 };
const JUMP = 1.1; // most a long run goes past the longest in 4 weeks
const RETEST = 8; // weeks
const TEMPO_PACE = 0.88, HARD_PACE = 0.8, JOG_PACE = 1.15; // against easy pace, only to turn minutes into miles

const half = (n) => Math.round(n * 2) / 2;
// Rounded down to quarter miles (tenths for short runs), never past `cap`.
const stepDown = (n, cap) => { const x = Math.min(n, cap), k = x < 5 ? 10 : 4; return Math.max(1, Math.floor(x * k + 1e-6) / k); };
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const between = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const isLegs = (s) => s.kind === "lift" && !s.optional && (s.focus?.length ? s.focus : focusOf(s.name)).includes("legs");
// Days from one weekday to the next time another comes round.
const gap = (from, to) => (to - from + 7) % 7;

// How badly a week's hard days clash; lower is better. Legs leave runs
// harder for a day or two, and hard days need easy ones between them.
export function clash(quality, longDay, legDays) {
  let n = 0;
  for (const legs of legDays) {
    for (const q of quality) n += { 0: 2, 1: 10, 2: 2 }[gap(legs, q)] || 0;
    if (longDay) n += { 0: 3, 1: 6, 2: 1, 6: 3 }[gap(legs, longDay)] || 0;
  }
  if (longDay) for (const q of quality) n += { 1: 5, 6: 6 }[gap(q, longDay)] || 0;
  if (quality.length === 2 && [1, 6].includes(gap(quality[0], quality[1]))) n += 8;
  return n;
}
// Which run days get the two hard sessions: intervals first in the week.
export function placeHard(runDays, longDay, legDays, n) {
  const free = runDays.filter((d) => d !== longDay);
  const sets = n > 1 && free.length > 1 ? free.flatMap((a, i) => free.slice(i + 1).map((b) => [a, b])) : free.map((a) => [a]);
  return sets.map((q) => ({ q, cost: clash(q, longDay, legDays) })).sort((a, b) => a.cost - b.cost)[0] || { q: [], cost: clash([], longDay, legDays) };
}
// A better day for a leg workout, if there is one: an empty day, or a swap
// with another lift. Offered, never done without asking.
export function betterLegDay({ runDays, longDay, keep }) {
  const legs = keep.filter(isLegs);
  if (legs.length !== 1 || !runDays.includes(longDay)) return null;
  const from = legs[0].dow, n = runDays.length > 3 ? 2 : 1;
  const now = placeHard(runDays, longDay, [from], n).cost;
  const lifts = keep.filter((s) => s.kind === "lift");
  const best = [1, 2, 3, 4, 5, 6, 7].filter((d) => d !== from && d !== longDay)
    .map((d) => ({ d, swap: lifts.filter((s) => s.dow === d), cost: placeHard(runDays, longDay, [d], n).cost }))
    .filter((x) => x.swap.length < 2)
    .sort((a, b) => a.cost - b.cost || a.swap.length - b.swap.length || Math.abs(a.d - from) - Math.abs(b.d - from))[0];
  if (!best || now - best.cost < 2) return null;
  return {
    from, to: best.d, swapWith: best.swap[0]?.name || null, name: legs[0].name,
    keep: keep.map((s) => (s.id === legs[0].id ? { ...s, dow: best.d } : best.swap.includes(s) ? { ...s, dow: from } : s)),
  };
}

// The plan. `from` is a Monday. `keep` is everything in the week that isn't
// a planned run (lifts, yoga, optional runs) and stays where it is.
// `weekly` and `longest` are what they run now, `pace` easy seconds a mile.
// `hardNow` is how many tempo or interval runs a week they already do.
// `testDue` is how many weeks until zones need testing, or null for never.
export function makePlan({ race, goalDate, from, runDays, longDay, keep = [], weekly, longest, pace = 630, years = "new", hardNow = 1, testDue = 0, easyZone = 2, seed = "c" }) {
  const raceDow = dowOf(goalDate);
  const target = raceOf(race), mix = MIX[years] || MIX.new;
  const weeks = planWeeks([], from, goalDate), N = weeks.length;
  const days = [...new Set(runDays)].sort((a, b) => a - b), n = days.length;
  const taper = Math.min(target.taper, Math.max(0, N - 2));
  const climb = Math.max(1, N - taper);
  const legDays = keep.filter(isLegs).map((s) => s.dow);
  const eased = (i) => i > 0 && (i + 1) % 4 === 0 && i < climb - 1;
  const steps = Array.from({ length: climb }, (_, i) => i).filter((i) => !eased(i)).length - 1;

  // Where it starts and how far it can safely get by race day.
  const known = Math.max(longest, 2);
  const startLong = known >= target.long ? target.long * 0.75 : known;
  const minEasy = 2;
  const floor = startLong + (n - 1) * minEasy;
  const startWeek = Math.max(weekly, floor);
  const topLong = Math.min(target.long, startLong * JUMP ** steps);
  const topWeek = Math.max(startWeek, Math.min(startWeek * JUMP ** steps, Math.max(topLong / (LONG_SHARE[n] || 0.44), target.week)));
  const growLong = steps > 0 ? (topLong / startLong) ** (1 / steps) : 1;
  const growWeek = steps > 0 ? (topWeek / startWeek) ** (1 / steps) : 1;

  // One easy-to-read number each: miles for `min` minutes at a pace.
  const mi = (min, f = 1) => (min * 60) / (pace * f);
  const run = (dow, fields) => ({ id: `${seed}${dow}`, dow, kind: "run", ...fields });
  const easy = (dow, d, type = "easy") => run(dow, { name: type === "recovery" ? "Recovery" : "Easy", run_type: type, distance_mi: d, zone: easyZone });
  function tempo(dow, min, extra = 0) {
    const split = min >= 30;
    return { hard: min, s: run(dow, { name: "Tempo", run_type: "tempo", zone: 4, distance_mi: half(2 + extra + mi(min, TEMPO_PACE) + (split ? 0.25 : 0)), note: split ? `Easy mile, 2 × ${min / 2} min in the zone with 3 min easy between, easy mile` : `Easy mile, ${min} min in the zone, easy mile` }) };
  }
  function intervals(dow, reps, extra = 0) {
    return { hard: reps * 4, s: run(dow, { name: "Intervals", run_type: "interval", zone: 5, distance_mi: half(2 + extra + mi(reps * 4, HARD_PACE) + mi((reps - 1) * 3, JOG_PACE)), note: `Easy mile, ${reps} × 4 min hard with 3 min easy between, easy mile` }) };
  }
  const test = (dow) => ({ hard: 30, s: run(dow, { name: "Zone test", run_type: "tempo", test: true, distance_mi: half(2 + mi(30, TEMPO_PACE)), note: "Easy mile, 30 min as hard as you can hold, easy mile. Then enter it under Heart rate zones" }) });

  let step = -1, lastTest = testDue == null ? Infinity : testDue - RETEST, turn = 0;
  const bests = []; // each week's longest run of any kind
  const stats = [];
  const most = years === "old" ? 0.25 : 0.3; // hard share a week never goes past
  const out = weeks.map((w, i) => {
    const phase = i >= climb ? "taper" : eased(i) ? "easy" : i < Math.min(3, Math.ceil(climb * 0.2)) ? "base" : "build";
    const raceWeek = i === N - 1;
    if (i < climb && !eased(i)) step += 1;
    const cut = i >= climb ? CUTS[taper][i - climb] : eased(i) ? EASE : 1;
    const week = (i >= climb ? topWeek : startWeek * growWeek ** step) * cut;
    const toRace = (dow) => daysBetween(addDays(w.starts_on, dow - 1), goalDate);
    const cap = Math.max(i < 4 ? known : 0, ...bests.slice(-4)) * (i ? JUMP : 1);
    const mine = days.filter((d) => toRace(d) > 1);

    // The long run, unless the race is that close
    const longDue = mine.includes(longDay) && toRace(longDay) >= 5;
    const long = longDue ? stepDown((i >= climb ? topLong : startLong * growLong ** step) * cut + 0.125, Math.min(cap, target.long)) : 0;
    const free = mine.filter((d) => !longDue || d !== longDay);

    // Hard running: the most ambitious week that fits the miles, the mix
    // and the jump limit. Hard minutes start at 60% of the mix and grow.
    const minutes = (week * pace) / 60;
    const ramp = i >= climb ? 1 : 0.6 + 0.4 * (steps > 0 ? step / steps : 1);
    const tTop = between(Math.round((minutes * mix.tempo * ramp) / 5) * 5, 10, 40);
    const rTop = between(Math.round((minutes * mix.hard * ramp) / 4), 3, years === "old" ? 6 : 5);
    const early = hardNow < 1 && i < (climb > 6 ? 2 : 1);
    const spaced = free.filter((d) => toRace(d) >= 3);
    const hardDays = (n) => placeHard(longDue ? [...spaced, longDay] : spaced, longDue ? longDay : 0, legDays, n).q;
    const two = hardDays(2), [one] = hardDays(1);
    const tempos = [40, 30, 25, 20, 15, 10].filter((m) => m <= tTop), sets = [6, 5, 4, 3].filter((x) => x <= rTop);
    const since = i - lastTest;
    const testNow = since >= RETEST && (i === 0 ? climb > 3 : i < climb - 2) && !early && (phase === "easy" || i === 0 || since >= RETEST + 3 || (hardNow < 1 && lastTest < 0));
    const options = [];
    if (one && week >= 8 && !early) {
      if (raceWeek) options.push([tempo(one, 10)]);
      else {
        if (testNow) options.push([test(one)]);
        if ((phase !== "base" || hardNow > 1) && n > 3 && week >= 16 && two.length === 2) {
          for (let k = 0; k < Math.max(tempos.length, sets.length); k++) options.push([intervals(two[0], sets[Math.min(k, sets.length - 1)]), tempo(two[1], tempos[Math.min(k, tempos.length - 1)])]);
        }
        if (phase !== "base" && turn % 2 === 1) options.push(...sets.map((x) => [intervals(one, x)]));
        options.push(...tempos.filter((m) => m <= 30).map((m) => [tempo(one, m)]));
      }
    }
    const fill = (picks) => {
      const runs = picks.map((p) => p.s);
      const rest = free.filter((d) => !runs.some((s) => s.dow === d));
      const left = week - long - sum(runs.map((s) => s.distance_mi));
      const lo = Math.min(minEasy, Math.max(1, cap)), hi = raceWeek ? 3 : Math.max(lo, half(long * 0.7) || 3);
      const each = Math.min(between(half(left / (rest.length || 1)), lo, hi), Math.max(1, Math.floor(cap * 10) / 10));
      const easies = rest.map((d) => easy(d, each, longDue && gap(longDay, d) === 1 ? "recovery" : "easy"));
      // With no easy days, the extra miles go on the ends of the hard run.
      const extra = !rest.length && runs.length === 1 && !runs[0].test ? between(Math.floor(left * 2) / 2, 0, Math.min(3, Math.max(0, Math.floor((cap - runs[0].distance_mi) * 2) / 2))) : 0;
      if (extra) runs[0].distance_mi += extra;
      const all = [...(long ? [run(longDay, { name: "Long", run_type: "long", distance_mi: long, zone: easyZone })] : []), ...runs, ...easies];
      const hard = sum(picks.map((p) => p.hard)), total = plannedMiles(all);
      return { all, hard, total, over: left - rest.length * lo < -1.5 || runs.some((s) => s.distance_mi > cap) || (!raceWeek && !runs.some((s) => s.test) && hard * 60 > total * pace * most) };
    };
    const picked = options.map(fill).find((x) => !x.over) || fill([]);
    if (picked.all.some((s) => s.test)) lastTest = i;
    else if (picked.hard && phase !== "base") turn += 1;
    bests.push(Math.max(0, ...picked.all.map((s) => s.distance_mi)));

    const sessions = picked.all;
    if (raceWeek) sessions.push(run(raceDow, { id: `${seed}race`, name: "Race", run_type: "race", race: true, distance_mi: target.miles }));
    const taken = new Set(sessions.map((s) => s.dow));
    const kept = keep.filter((s) => (s.kind !== "run" || !taken.has(s.dow)) && toRace(s.dow) > 1).map((s) => {
      if (!isLegs(s)) return s;
      if (toRace(s.dow) <= 3) return { ...s, optional: true, note: LEG_NOTES[0] };
      return i >= climb && !s.note ? { ...s, note: LEG_NOTES[1] } : s;
    });
    stats.push({ phase, miles: picked.total, long, hard: picked.hard, minutes: (picked.total * pace) / 60, test: sessions.some((s) => s.test) });
    return { ...w, sessions: [...kept, ...sessions].sort((a, b) => a.dow - b.dow) };
  });

  return { weeks: out, stats, ...explain({ target, years, stats, N, n, taper, weekly, longest, floor, days, legDays, keep }) };
}

// What to tell them about the plan: warnings first, then why it looks the
// way it does, in their own numbers.
function explain({ target, years, stats, N, n, taper, weekly, longest, floor, days, legDays, keep }) {
  const training = stats.slice(0, -1);
  const peak = Math.max(...stats.map((s) => s.miles)), long = Math.max(...stats.map((s) => s.long));
  const easy = Math.round((1 - sum(training.map((s) => s.hard)) / Math.max(1, sum(training.map((s) => s.minutes)))) * 100);
  const fits = RACES.filter((x) => x.miles < target.miles && x.long <= long + 0.5).pop();
  const warnings = [];
  if (N < taper + 4) warnings.push(`There are only ${N} weeks, so this mostly keeps you fresh. A later race would leave room to build.`);
  else if (long < target.long - 0.5 && target.key !== "5k") warnings.push(`The long run gets to ${miles(long)} mi by race day, short of the usual ${target.long}. Going faster would mean riskier jumps, so ${fits ? `a ${fits.name || fits.label} fits this date better` : "a later race is the fix"}.`);
  if (floor > weekly * 1.3 + 1) warnings.push(`You run about ${miles(weekly)} mi a week now and ${n} run days starts you near ${miles(stats[0].miles)}. Fewer days would be a gentler start.`);
  if (n < 3 && target.miles > 6) warnings.push("Two run days is thin for this distance. Three or more spreads the load.");
  const busy = new Set([...days, ...keep.filter((s) => !s.optional && s.kind !== "other").map((s) => s.dow)]);
  if (busy.size === 7) warnings.push("There's no full rest day. Drop a run or a lift if you stop recovering.");
  if (target.key === "full" && (weekly < 15 || longest < 6)) warnings.push("A marathon from here is a big ask. A half first would be the safer goal.");

  const reasons = [
    { title: `${easy}% easy`, grade: "some", sources: ["qin"], text: years === "old" ? "In a 16-week trial of 120 runners, those with over 5 years behind them improved more on about 80% easy, 5% threshold and 15% hard. Counted by time, not whole runs." : `In a 16-week trial of 120 runners, those under 2 years in improved more on about 70% easy, 20% threshold and 10% hard. ${years === "mid" ? "At 2 to 5 years, both mixes worked the same. " : ""}This plan has that shape but stays a little easier, since it starts from where you are. It was a marathon study, so for other races it's a best guess.` },
    { title: `Long run up to ${miles(long)} mi`, grade: target.key === "half" ? "some" : "practice", sources: target.key === "half" ? ["fokkema"] : [], text: target.key === "half" ? `Among 556 half marathoners, a longest run over 13 miles went with finishing about 4 minutes faster, and so did running over 20 miles a week. Neither went with more injuries. Your biggest week is ${miles(peak)} mi.` : `A usual peak for this distance. Your biggest week is ${miles(peak)} mi.` },
    { title: "No long run jumps over 10%", grade: "some", sources: ["frandsen", "buist"], text: "Across 5,205 runners, going over 10% past the longest run of the last 30 days came with about 64% more injuries. How much the whole week grew didn't matter, and a trial of the weekly 10% rule prevented nothing. So the long run is what's capped." },
    stats.some((s) => s.hard && s.phase !== "taper") && { title: "4-minute intervals", grade: "strong", sources: ["helgerud"], text: "4 × 4 minutes hard raised aerobic capacity more than the same work done at an easy or threshold effort. Heart rate takes a minute or two to catch up, so aim to reach Zone 5 by the end of each one." },
    { title: "An easier week every 4th", grade: "practice", sources: [], text: "Miles drop by a quarter so you can catch up on recovery. Nearly every coach does this, but no good trial has tested how often." },
    taper > 0 && { title: `${taper === 1 ? "1-week" : `${taper}-week`} taper`, grade: "strong", sources: target.key === "full" ? ["bosquet", "smyth"] : ["bosquet"], text: `Pooling 27 studies, the best results came from about 2 weeks at 41 to 60% less volume with the effort kept up. So miles fall and the hard running stays.${target.key === "full" ? " For marathoners, 3 steady weeks went with the best times." : target.taper === 1 ? " Shorter races usually get one week." : ""}` },
    legDays.length > 0 && { title: "Hard runs kept off the day after legs", grade: "some", sources: ["silva", "robineau"], text: "Leg training leaves runners sore and can shorten how long they last the next day. If a lift and a run share a day, leave 6 hours or more between them, and lift first when strength matters most." },
    keep.some((s) => s.kind === "lift") && { title: "Your lifting stays", grade: "strong", sources: ["llanos"], text: "Heavy lifting (80% of your max or more) makes runners more economical. 31 studies, 652 runners. Legs drop to about half the sets in the taper, which is coaching practice." },
  ].filter(Boolean);
  return { warnings, reasons, summary: { weeks: N, peak, long, easy } };
}

// The days between today and the plan's first Monday: easy running at what
// they do now, their usual lifts, and fresh legs for the first hard run.
// `first` is the plan's first week. Weeks come back marked as a lead-in.
export const LEAD_NOTE = "Same weight, a set or two less";
export function leadIn({ today, start, first, weekly, longest, runs = [], easyZone = 2, seed = "l" }) {
  const must = first.filter((s) => s.kind === "run" && !s.optional);
  const runDays = [...new Set(must.map((s) => s.dow))].sort((a, b) => a - b);
  const longDay = must.find((s) => s.run_type === "long")?.dow;
  const hardDow = must.filter((s) => s.test || ["tempo", "interval", "race"].includes(s.run_type)).map((s) => s.dow).sort((a, b) => a - b)[0];
  const firstHard = addDays(start, (hardDow || 1) - 1);
  const known = Math.max(longest, 2), ran = (day) => runs.some((r) => r.date === day);
  const each = Math.min(known, between(half((weekly - known) / Math.max(1, runDays.length - 1)), 2, Math.max(2, half(known * 0.7))));
  const out = [];
  let lastLong = runs.filter((r) => Number(r.distance_mi) >= known * 0.8).map((r) => r.date).sort().pop() || "";
  for (let monday = addDays(today, 1 - dowOf(today)); monday < start; monday = addDays(monday, 7)) {
    const sessions = [];
    let left = Math.max(weekly, known) - sum(runs.filter((r) => r.date >= monday && r.date <= today).map((r) => Number(r.distance_mi)));
    for (let dow = 1; dow <= 7; dow++) {
      const day = addDays(monday, dow - 1);
      if (day < today) continue;
      for (const s of first.filter((x) => x.dow === dow && (x.kind !== "run" || x.optional))) {
        if (s.optional && s.kind === "run") continue;
        const { note, ...rest } = s, kept = { ...rest, id: `${seed}${s.id}`, lead: true, ...(note && !LEG_NOTES.includes(note) ? { note } : {}) };
        const legs = isLegs(s), close = daysBetween(day, firstHard) < 3;
        sessions.push(legs ? { ...kept, note: close ? "Skip it, or keep it very light before your first hard run" : LEAD_NOTE, ...(close ? { optional: true } : {}) } : kept);
      }
      if (!runDays.includes(dow) || ran(day) || day === addDays(start, -1)) continue;
      // One long run a week, 5 days or more after the last one.
      const long = dow === longDay && left >= known && (!lastLong || daysBetween(lastLong, day) >= 5) && daysBetween(day, firstHard) >= 2;
      const d = Math.floor((long ? known : each) * 4) / 4;
      if (left < Math.min(2, d)) continue;
      if (long) lastLong = day;
      left -= d;
      sessions.push({ id: `${seed}${dow}r`, dow, kind: "run", name: long ? "Long" : "Easy", run_type: long ? "long" : "easy", distance_mi: d, zone: easyZone, lead: true });
    }
    out.push({ starts_on: monday, sessions });
  }
  return out.filter((w) => w.sessions.length);
}

// Where someone is now, from their logged runs: average miles over the last
// 4 weeks they ran in, longest run in 30 days, and their usual easy pace.
export function startingPoint(runs, today) {
  const recent = runs.filter((r) => r.date > addDays(today, -28) && r.date <= today);
  const total = sum(recent.map((r) => Number(r.distance_mi)));
  const first = recent.map((r) => r.date).sort()[0];
  const over = first ? Math.max(1, Math.min(4, Math.ceil((daysBetween(first, today) + 1) / 7))) : 1;
  const longest = Math.max(0, ...runs.filter((r) => r.date > addDays(today, -30) && r.date <= today).map((r) => Number(r.distance_mi)));
  const paces = runs.filter((r) => r.date > addDays(today, -56) && ["easy", "long", "recovery"].includes(r.run_type) && r.distance_mi > 0).map((r) => r.duration_sec / r.distance_mi).sort((a, b) => a - b);
  return { weekly: Math.round(total / over), longest: Math.round(longest * 10) / 10, pace: paces.length ? between(paces[Math.floor(paces.length / 2)], 330, 1000) : null };
}

// ── Zones from a 30-minute test ─────────────────────────────────────────
// Five zones around threshold heart rate. The top of zone 2 is the easy
// limit (89% of threshold) and zone 5 starts above threshold.
export function zonesFromTest(threshold) {
  const at = (p) => Math.round(threshold * p);
  const a = at(0.85), easyTop = at(0.89), c = at(0.95);
  return [{ low: 0, high: a - 1 }, { low: a, high: easyTop }, { low: easyTop + 1, high: c - 1 }, { low: c, high: threshold }, { low: threshold + 1, high: 250 }];
}
// Riegel's formula, good up to about a half marathon (Vickers 2016).
export const raceEstimate = (testMiles, raceMiles) => (testMiles > 0 ? Math.round(1800 * (raceMiles / testMiles) ** 1.06) : null);
