// Running and Program logic: dates, heart rate zones, what's done,
// heads-ups, progress and the weekly export. No network and no React, so all of it can be tested alone.
// Shapes are in types.d.ts.
import { toLocalDateStr } from "../lib/time";

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const RUN_TYPES = [
  { key: "easy", label: "Easy" },
  { key: "recovery", label: "Recovery" },
  { key: "long", label: "Long" },
  { key: "tempo", label: "Tempo" },
  { key: "interval", label: "Intervals", short: "Interval" },
  { key: "strides", label: "Strides" },
  { key: "race", label: "Race" },
];
export const runLabel = (type) => RUN_TYPES.find((t) => t.key === type)?.label || "Run";
const HARD_RUNS = ["tempo", "interval", "race"];
// Older races only have a name, or a race flag in the plan.
export const isRace = (r) => r.run_type === "race" || !!r.race_name;
export const isRaceSession = (s) => !!s.race || s.run_type === "race";
const GENTLE_RUNS = ["easy", "recovery"];
export const SURFACES = [{ key: "pavement", label: "Pavement" }, { key: "treadmill", label: "Treadmill" }, { key: "track", label: "Track" }, { key: "trail", label: "Trail" }];
export const surfaceLabel = (key) => SURFACES.find((s) => s.key === key)?.label || "";

// ── Dates ("YYYY-MM-DD" local days; noon avoids clock-change slips) ─────
const parse = (day) => new Date(`${day}T12:00:00`);
export function addDays(day, n) { const d = parse(day); d.setDate(d.getDate() + n); return toLocalDateStr(d); }
export function dowOf(day) { return ((parse(day).getDay() + 6) % 7) + 1; } // Monday = 1
export function mondayOf(day) { return addDays(day, 1 - dowOf(day)); }
export function daysBetween(a, b) { return Math.round((parse(b) - parse(a)) / 86400000); }
export function dayLabel(day, opts = { month: "short", day: "numeric" }) { return parse(day).toLocaleDateString(undefined, opts); }

// ── Formatting ──────────────────────────────────────────────────────────
// Distances are kept to 0.01 mi. Plans drop trailing zeros (3 mi); logged
// miles always show both decimals (3.00 mi).
export const miles = (n) => String(Math.round((Number(n) || 0) * 100) / 100);
export const exactMiles = (n) => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function formatPace(secPerMi) {
  if (!(secPerMi > 0) || !Number.isFinite(secPerMi)) return "–";
  const s = Math.round(secPerMi);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
const two = (n) => String(n).padStart(2, "0");
export const clockText = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60; return h ? `${h}:${two(m)}:${two(sec % 60)}` : `${m}:${two(sec % 60)}`; };
// A planned run is by distance or by time: "Easy 3 mi", "Recovery 15 to 20 min".
export function sessionLabel(s) {
  if (s.kind !== "run") return s.name;
  const amount = s.distance_mi ? ` ${miles(s.distance_mi)} mi` : s.minutes ? ` ${s.minutes}${s.minutes_max > s.minutes ? ` to ${s.minutes_max}` : ""} min` : "";
  return `${isRaceSession(s) ? "Race" : s.test ? "Zone test" : runLabel(s.run_type)}${amount}`;
}
// What a zone should feel like, for anyone without a heart rate monitor.
const FEEL = { 1: "very easy", 2: "you can talk in full sentences", 3: "you can talk, but don't want to", 4: "a few words at a time", 5: "too hard to talk" };
// The heart rate to aim for in a planned run, in this person's own zones
// today. Plans store the zone, never the beats, so new zones update every
// run and people sharing a plan each see their own numbers. `limit` is the
// average that would be too high. Older plans may still have a fixed bpm.
export function heartTarget(s, settings) {
  if (!s.zone) return s.hr_max ? { text: `Under ${s.hr_max} bpm`, limit: s.hr_max, name: `${s.hr_max} bpm` } : null;
  const zones = settings?.hr_zones || [];
  if (zones.length < 2) return { text: `Zone ${s.zone}: ${FEEL[s.zone] || FEEL[5]}`, limit: null };
  const n = Math.min(s.zone, zones.length), z = zones[n - 1], top = n === zones.length;
  const beats = top ? `over ${z.low - 1} bpm` : n === 1 || n <= (settings.easy_zone || 2) ? `under ${z.high + 1} bpm` : `${z.low} to ${z.high} bpm`;
  return { text: `Zone ${n}, ${beats}`, limit: top ? null : z.high, name: `Zone ${n} (${z.high} bpm)` };
}
// The zones someone had on a day, so new ones don't rewrite old runs. Runs
// from before the first zones use those.
export function settingsOn(person, day) {
  const past = person.zoneHistory || [];
  return past.filter((h) => h.starts_on <= day).pop() || past[0] || person.settings;
}
// The small print under a planned session.
export const sessionDetail = (s, settings) => [s.optional && "Optional", heartTarget(s, settings)?.text, s.note].filter(Boolean).join(". ");
const mustDo = (list) => list.filter((s) => !s.optional);
export const plannedMiles = (list) => mustDo(list).filter((s) => s.kind === "run").reduce((n, s) => n + (Number(s.distance_mi) || 0), 0);

// What a lift trains, from its name and (for templates) its exercises'
// muscle groups. Drives the heads-ups and which planned lift a workout is.
export function focusOf(name, groups = []) {
  const share = (g) => (groups.length ? groups.filter((x) => x === g).length / groups.length : 0);
  const has = (re) => re.test(name || "");
  const out = [];
  if (has(/\b(legs?|lower|squats?|glutes?|full body)\b/i) || share("Legs") >= 0.34) out.push("legs");
  if (has(/\b(pull|back|biceps?|upper)\b/i) || share("Back") >= 0.34) out.push("pull");
  if (has(/\b(push|chest|shoulders?|upper)\b/i) || share("Chest") + share("Shoulders") >= 0.34) out.push("push");
  if (has(/\b(arms?|triceps?)\b/i) || share("Arms") >= 0.34) out.push("arms");
  if (has(/\b(core|abs)\b/i) || share("Core") >= 0.34) out.push("core");
  return out;
}

// ── Which plan applies to a week ────────────────────────────────────────
// `weeks` are the saved versions; the newest one starting on or before
// that Monday wins, so editing never rewrites past weeks. A program with a
// date has a version for every week up to it, and nothing after it.
export function sessionsForWeek(weeks, monday) {
  const v = (weeks || []).filter((w) => w.starts_on <= monday).sort((a, b) => (a.starts_on < b.starts_on ? 1 : -1))[0];
  return v && Array.isArray(v.sessions) ? v.sessions.filter((s) => s && s.id && s.dow >= 1 && s.dow <= 7) : [];
}

// Core and arms come second: "Legs & Core" is a leg day, and sharing arm
// work doesn't make a push day a pull day. "Core" alone is a core day.
const mainFocus = (f) => { const x = f.filter((k) => k !== "core" && k !== "arms"); return x.length ? x : f; };
const sessionFocus = (s) => mainFocus([...new Set([...(s.focus || []), ...focusOf(s.name)])]);
const liftFocus = (l) => mainFocus(focusOf("", (l.exercises || []).map((e) => e.muscle_group)));
// True when we can't tell what one of them trains (a custom name, or an
// even full-body mix), so the day alone has to decide.
const unclearLift = (s, l) => !sessionFocus(s).length || !liftFocus(l).length;
const trains = (l, ...groups) => (l.exercises || []).some((e) => groups.includes(e.muscle_group));
const sameKindOfLift = (s, l) => {
  if (/\bfull[ -]?body\b/i.test(s.name || "")) return trains(l, "Full Body") || (trains(l, "Legs") && trains(l, "Back", "Chest", "Shoulders"));
  const f = liftFocus(l);
  return sessionFocus(s).some((k) => f.includes(k));
};

// Links whatever was logged to the plan, with nothing to press:
//  1. same day, same kind: a run of the planned type, or a workout that
//     trains what was planned
//  2. a missed session is made up by the same kind on another day that
//     week, nearest day first
//  3. same day, a workout or imported run whose kind can't be told
// A different kind of workout or run never counts: chest on leg day is an
// extra, and Legs stays open.
// Anything can also be ticked by hand.
// Leftovers are listed as extras and don't count toward the plan.
export function resolveWeek(person, monday, today) {
  const plan = sessionsUntil({ starts_on: monday, sessions: sessionsForWeek(person.weeks, monday) }, person.program?.goal_date);
  const since = person.program ? toLocalDateStr(person.program.created_at) : today;
  const weekEnd = addDays(monday, 6);
  const inWeek = (x) => x.date >= monday && x.date <= weekEnd;
  const left = { run: person.runs.filter(inWeek), lift: person.lifts.filter(inWeek) };
  const planned = plan.map((s) => ({ ...s, date: addDays(monday, s.dow - 1), label: sessionLabel(s) }));
  const matches = (s, x) => (s.kind === "run" ? (isRaceSession(s) && isRace(x)) || x.run_type === s.run_type : sameKindOfLift(s, x));
  const open = () => planned.filter((s) => (s.kind === "run" || s.kind === "lift") && !s[s.kind]);
  const link = (s, x) => { s[s.kind] = x; left[s.kind] = left[s.kind].filter((y) => y !== x); };

  // Optional sessions go last, so they never take what a planned one needs.
  const sameDay = (fits) => {
    for (const s of open().sort((a, b) => !!a.optional - !!b.optional)) {
      const x = left[s.kind].find((y) => y.date === s.date && fits(s, y));
      if (x) link(s, x);
    }
  };
  for (const s of planned) s.checked = person.checks.has(`${s.date}|${s.id}`);

  sameDay(matches);
  for (const s of open()) {
    if (s.checked || s.optional || s.date >= today || s.date < since) continue;
    const x = left[s.kind].filter((y) => y.date !== s.date && matches(s, y))
      .sort((a, b) => Math.abs(daysBetween(s.date, a.date)) - Math.abs(daysBetween(s.date, b.date)))[0];
    if (x) { link(s, x); s.madeUpOn = x.date; }
  }
  sameDay((s, x) => (s.kind === "lift" ? unclearLift(s, x) : x.run_type === "other"));

  for (const s of planned) {
    s.done = !!(s.run || s.lift || s.checked);
    // Days before the program existed aren't misses, and neither is
    // skipping something optional. Doing it still counts.
    s.counts = s.done || (s.date >= since && !s.optional);
    s.status = s.done ? "done" : s.date >= today || s.date < since ? "open" : s.optional ? "skipped" : "missed";
    s.detail = s.done ? "" : sessionDetail(s, person.settings);
    if (s.run) s.label = sessionLabel({ kind: "run", ...s.run });
    if (s.madeUpOn) s.label += `, done ${DAYS[dowOf(s.madeUpOn) - 1]}`;
  }
  const extra = (kind, x) => ({ id: x.id || x.workout_id, kind, [kind]: x, date: x.date, label: kind === "run" ? sessionLabel({ kind, ...x }) : "Lift", done: true, status: "done", extra: true });
  const extras = [...left.run.map((r) => extra("run", r)), ...left.lift.map((l) => extra("lift", l))];
  const counted = planned.filter((s) => s.counts);
  return {
    monday,
    days: DAYS.map((day, i) => {
      const date = addDays(monday, i);
      return { day, date, items: [...planned, ...extras].filter((s) => s.date === date) };
    }),
    planned: counted.length,
    done: counted.filter((s) => s.done).length,
    milesDone: person.runs.filter(inWeek).reduce((n, r) => n + Number(r.distance_mi), 0),
    milesPlanned: plannedMiles(plan),
  };
}

// Days before the official start are saved as weeks of their own, with
// their sessions marked `lead`. They don't count as weeks of the plan.
export const isLeadIn = (week) => (week?.sessions || []).some((s) => s.lead);
// The Monday the plan itself starts.
export const planStart = (weeks) => (weeks || []).filter((w) => w.sessions?.length && !isLeadIn(w)).map((w) => w.starts_on).sort()[0] || null;

// Which week of the plan this is, and how many there are up to its date.
export function weekNumber(weeks, monday, goalDate) {
  const first = planStart(weeks);
  if (!first || !goalDate || monday < first || monday > goalDate) return null;
  return { n: daysBetween(first, monday) / 7 + 1, of: daysBetween(first, mondayOf(goalDate)) / 7 + 1 };
}

// ── Writing a plan ──────────────────────────────────────────────────────
export const MAX_WEEKS = 78;
// Every week from one Monday to the goal date, each with its own sessions.
// No date means a single week that repeats.
export function planWeeks(rows, from, goalDate) {
  const n = goalDate && goalDate >= from ? Math.min(MAX_WEEKS, daysBetween(from, mondayOf(goalDate)) / 7 + 1) : 1;
  return Array.from({ length: n }, (_, i) => addDays(from, i * 7)).map((starts_on) => ({ starts_on, sessions: sessionsForWeek(rows, starts_on) }));
}
export const sessionsUntil = (week, goalDate) => (goalDate ? week.sessions.filter((s) => addDays(week.starts_on, s.dow - 1) <= goalDate) : week.sessions);

// Carries an edit made in one week into another: only what was changed, so
// moving a run to Friday keeps each week's own distance.
export function applyChange(sessions, before, after) {
  const gone = new Set(before.filter((b) => !after.some((a) => a.id === b.id)).map((b) => b.id));
  const out = sessions.filter((s) => !gone.has(s.id)).map((s) => {
    const b = before.find((x) => x.id === s.id), a = after.find((x) => x.id === s.id);
    if (!a || !b) return s;
    const next = { ...s };
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
      if (a[k] === undefined) delete next[k]; else next[k] = a[k];
    }
    return next;
  });
  return [...out, ...after.filter((a) => !before.some((b) => b.id === a.id) && !out.some((s) => s.id === a.id))];
}

const longRun = (sessions) => sessions.find((s) => s.kind === "run" && s.run_type === "long" && s.distance_mi > 0 && !s.optional);
const tenth = (n) => Math.max(0.1, Math.round(n * 10) / 10);
export const EASE = 0.75;
const TAPER = { 0: [], 1: [0.5], 2: [0.6, 0.45], 3: [0.75, 0.6, 0.45] };

// Grows the running over the whole plan. The long run climbs from the first
// week's distance to `peak`, and with `most` the week's other miles climb
// too, so the biggest week adds up to it. Both rise by a fixed percentage a
// step, which keeps the biggest jump as small as it can be. Tempo and
// interval runs hold steady and the easy ones take the extra miles, so the
// week doesn't get harder as it gets longer (unless there are no easy ones).
// Every `ease`th week drops all runs by a quarter, and the last `taper`
// weeks cut them by about half (Bosquet et al. 2007: two weeks, 41 to 60%
// less volume, same intensity). Runs planned by time only change in those
// weeks. Optional runs, lifts and run types aren't touched.
export function buildUp(weeks, { peak, most = 0, ease, taper }) {
  const base = weeks[0]?.sessions || [];
  const long = longRun(base);
  const climb = weeks.length - taper;
  if (!long || climb < 2 || !(peak > 0)) return null;
  const restNow = plannedMiles(base) - long.distance_mi;
  if (most > 0 && !(restNow > 0 && most > peak)) return null;
  const isHard = (s) => HARD_RUNS.includes(s.run_type);
  const hardMiles = plannedMiles(base.filter(isHard));
  const hold = restNow - hardMiles > 0 && most - peak - hardMiles > restNow - hardMiles;
  const fixed = hold ? hardMiles : 0;
  const isEase = (i) => ease > 0 && i > 0 && (i + 1) % ease === 0 && i < climb - 1;
  const steps = Array.from({ length: climb }, (_, i) => i).filter((i) => !isEase(i)).length - 1;
  const growth = (peak / long.distance_mi) ** (1 / steps);
  const restGrowth = most > 0 ? ((most - peak - fixed) / (restNow - fixed)) ** (1 / steps) : 1;
  let step = -1;
  const out = weeks.map((w, i) => {
    const last = taper > 0 && i === weeks.length - 1;
    const scale = i >= climb ? TAPER[taper][i - climb] : isEase(i) ? EASE : 1;
    if (i < climb && !isEase(i)) step += 1;
    const grown = restGrowth ** Math.max(0, step);
    const target = i >= climb ? peak * scale : i === climb - 1 ? peak : long.distance_mi * growth ** step * scale;
    const sessions = w.sessions.some((s) => s.id === long.id) || last ? w.sessions : [...w.sessions, long];
    return {
      ...w,
      sessions: sessions.filter((s) => !(last && s.id === long.id)).map((s) => {
        if (s.kind !== "run" || s.optional || isRaceSession(s)) return s;
        const from = base.find((b) => b.id === s.id) || s;
        if (s.minutes) {
          const cut = (n) => (n ? Math.max(5, Math.round((n * scale) / 5) * 5) : n);
          return scale === 1 ? { ...s, minutes: from.minutes || s.minutes, minutes_max: from.minutes_max } : { ...s, minutes: cut(from.minutes || s.minutes), minutes_max: cut(from.minutes_max) };
        }
        if (!s.distance_mi) return s;
        if (s.id === long.id) return { ...s, distance_mi: i === 0 ? long.distance_mi : i === climb - 1 ? peak : tenth(target) };
        const mi = from.distance_mi ?? s.distance_mi;
        const g = hold && isHard(s) ? 1 : grown;
        return { ...s, distance_mi: i === 0 || (scale === 1 && g === 1) ? mi : tenth(mi * g * scale) };
      }),
    };
  });
  return { weeks: out, growth: Math.round((growth - 1) * 100) };
}

// How far each week's longest run goes past anything in the 4 weeks before
// it, in percent; 0 when that's 10% or less. A 2025 study of 5,205 runners
// (Frandsen et al., Br J Sports Med) tied injuries to single runs over 10%
// longer than any in the past 30 days. `recent` is your longest logged run
// in that time, for the first weeks.
export function longRunJumps(weeks, goalDate, recent = 0) {
  const longest = weeks.map((w) => Math.max(0, ...mustDo(sessionsUntil(w, goalDate)).filter((s) => s.kind === "run" && !isRaceSession(s)).map((s) => Number(s.distance_mi) || 0)));
  return longest.map((mi, i) => {
    const before = Math.max(i < 4 ? recent : 0, ...longest.slice(Math.max(0, i - 4), i));
    return before > 0 && mi / before > 1.105 ? Math.round((mi / before - 1) * 100) : 0;
  });
}

// ── Shoes ───────────────────────────────────────────────────────────────
// Brand and model lead; a nickname only stands in when there's neither.
export const shoeName = (s) => [s.brand, s.model].filter(Boolean).join(" ") || s.name || "Shoes";
// For lists where two of the same model need telling apart.
export const shoeFullName = (s) => { const extra = [s.color, s.name !== shoeName(s) && s.name].filter(Boolean).join(", "); return shoeName(s) + (extra ? ` (${extra})` : ""); };
// Races in a pair, newest first: added by hand, plus runs logged as a race.
export function racesFor(shoe, data) {
  const logged = data.me.runs.filter((r) => r.shoe_id === shoe.id && isRace(r)).map((r) => ({ id: r.id, name: r.race_name || "Race", date: r.date, distance_mi: r.distance_mi, duration_sec: r.duration_sec, logged: true }));
  return [...(data.races || []).filter((r) => r.shoe_id === shoe.id), ...logged].sort((a, b) => (a.date < b.date ? 1 : -1));
}
const wearable = (shoes) => shoes.filter((s) => !s.retired_at && s.in_rotation !== false);
export const defaultShoe = (shoes, runType) => wearable(shoes).find((s) => (s.default_for || []).includes(runType)) || null;
// What to preselect for a run: the default for that type, else the pair
// last worn for it, else the pair last worn at all.
export function suggestShoe(shoes, runs, runType) {
  const set = defaultShoe(shoes, runType);
  if (set) return set;
  const worn = runs.filter((r) => wearable(shoes).some((s) => s.id === r.shoe_id)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const id = (worn.find((r) => r.run_type === runType) || worn[0])?.shoe_id;
  return shoes.find((s) => s.id === id) || null;
}

// ── Run vs lift, worked out from the logged times ───────────────────────
export const APART_HOURS = 4;
export function runVsLift(run, lifts) {
  const sameDay = lifts.filter((l) => l.date === run.date);
  if (!sameDay.length) return null;
  if (!run.started_at) return { key: "same_day", text: "Same day as a lift" };
  const start = new Date(run.started_at).getTime();
  const end = start + run.duration_sec * 1000;
  const near = sameDay.map((l) => {
    const ls = new Date(l.started_at).getTime(), le = new Date(l.completed_at).getTime();
    const before = start < ls;
    return { before, gap: Math.max(0, before ? ls - end : start - le) / 60000 };
  }).sort((a, b) => a.gap - b.gap)[0];
  const side = near.before ? "before" : "after";
  const hours = near.gap / 60;
  const gap = near.gap < 15 ? "Right" : hours < 1 ? `${Math.round(near.gap)} min` : `${Math.round(hours * 2) / 2} h`;
  return { key: hours >= APART_HOURS ? "apart" : side, text: `${gap} ${side} your lift` };
}

// ── Heart rate zones: [{low, high}], lowest first ───────────────────────
// The first zone is open at the bottom and the last at the top. A heart
// rate that falls in a gap between two zones counts as the lower one.
export function zoneOf(hr, zones) {
  if (!hr || !zones?.length) return null;
  let n = 1;
  zones.forEach((z, i) => { if (i && hr >= z.low) n = i + 1; });
  return n;
}
export function easyLimit(settings) {
  const zones = settings?.hr_zones || [];
  return zones.length > 1 ? zones[Math.min(settings.easy_zone, zones.length - 1) - 1].high : null;
}

// Today's sessions across every program you're in, without repeats.
export function todaysSessions(programs, today) {
  const seen = new Set();
  return programs.flatMap((p) => resolveWeek(p.people[0], mondayOf(today), today).days[dowOf(today) - 1].items)
    .filter((s) => !s.extra && !seen.has(s.label) && seen.add(s.label));
}

// Hides what someone has switched off, everywhere at once.
export function onlyTracked(person, tracks) {
  if (tracks.run && tracks.lift) return person;
  return {
    ...person,
    runs: tracks.run ? person.runs : [],
    lifts: tracks.lift ? person.lifts : [],
    weeks: person.weeks.map((w) => ({ ...w, sessions: (w.sessions || []).filter((s) => tracks[s.kind] !== false) })),
  };
}

// Where the plan and what's been logged have drifted apart.
export const RETEST_DAYS = 56;
function planVsReality(person, today) {
  const out = [], monday = mondayOf(today);
  const longest = Math.max(0, ...person.runs.filter((r) => r.date > addDays(today, -30) && r.date <= today).map((r) => Number(r.distance_mi)));
  const next = resolveWeek(person, monday, today).days.flatMap((d) => d.items)
    .find((s) => s.kind === "run" && !s.extra && !s.done && !s.optional && !isRaceSession(s) && s.date >= today && longest > 0 && s.distance_mi > longest * 1.105);
  if (next) {
    out.push({
      rule: "long_run_ahead",
      title: "a big jump is coming up",
      detail: `${DAYS[next.dow - 1]} is ${miles(next.distance_mi)} mi. The longest in the last 30 days is ${miles(longest)}, so stop near ${miles(Math.floor(longest * 11) / 10)}.`,
      basis: "Going over 10% past your longest recent run came with more injuries in 5,205 runners (Frandsen, 2025).",
    });
  }
  const last = [-14, -7].map((n) => resolveWeek(person, addDays(monday, n), today));
  const began = person.program && mondayOf(toLocalDateStr(person.program.created_at));
  const planned = last.reduce((n, w) => n + w.milesPlanned, 0), ran = last.reduce((n, w) => n + w.milesDone, 0);
  if (person.program?.goal_date > today && began < addDays(monday, -14) && planned >= 8 && ran < planned * 0.6) {
    out.push({
      rule: "behind_plan",
      title: "the plan has got ahead",
      detail: `${miles(ran)} of ${miles(planned)} planned miles in the last two weeks. Rebuild it from here under Edit so the next jump isn't too big.`,
      basis: "Our judgment, from the same research on sudden jumps.",
    });
  }
  const age = person.settings?.zones_set_on ? daysBetween(person.settings.zones_set_on, today) : 0;
  if (age > RETEST_DAYS && person.settings.hr_zones?.length) {
    out.push({
      rule: "zones_old",
      title: `zones are ${Math.floor(age / 7)} weeks old`,
      detail: "Worth another 30-minute test, under Settings, Heart rate zones.",
      basis: "Coaching practice. Zones move slowly, so this is a check-in.",
    });
  }
  return out;
}

// ── Heads up ────────────────────────────────────────────────────────────
// `basis` says how well supported each one is; the screen shows it.
export function headsUp(person, today) {
  const out = [];
  const plan = sessionsUntil({ starts_on: mondayOf(today), sessions: sessionsForWeek(person.weeks, mondayOf(today)) }, person.program?.goal_date);
  const on = (dow) => plan.filter((s) => s.dow === ((dow + 6) % 7) + 1);
  const has = (s, f) => (s.focus || focusOf(s.name)).includes(f);
  for (let dow = 1; dow <= 7; dow++) {
    const legs = on(dow).some((s) => s.kind === "lift" && has(s, "legs"));
    const hard = on(dow + 1).find((s) => s.kind === "run" && HARD_RUNS.includes(s.run_type));
    if (legs && hard) {
      out.push({
        rule: "legs_before_hard_run",
        title: `legs the day before ${runLabel(hard.run_type).toLowerCase()}`,
        detail: `${DAYS[dow - 1]} to ${DAYS[dow % 7]}. The run may feel harder than it should.`,
        basis: "Studies show leg training can make running harder for a day or two.",
      });
    }
    if (on(dow).some((s) => s.kind === "run" && s.run_type === "long")) {
      const before = [dow - 2, dow - 1].filter((d) => on(d).some((s) => s.kind !== "run" && (has(s, "core") || has(s, "pull"))));
      const legsBefore = on(dow - 1).some((s) => s.kind === "lift" && has(s, "legs"));
      if (legsBefore) {
        out.push({
          rule: "legs_before_long_run",
          title: "legs the day before your long run",
          detail: `${DAYS[(dow + 5) % 7]} to ${DAYS[dow - 1]}. Expect it to feel harder, so go by heart rate and not pace.`,
          basis: "Studies show leg training can make running harder for a day or two.",
        });
      }
      if (before.length) {
        out.push({
          rule: "core_or_pull_before_long_run",
          title: "core or pull close to your long run",
          detail: `${before.map((d) => DAYS[(d + 6) % 7]).join(" and ")}, then long on ${DAYS[dow - 1]}. Keep it light if you get tight.`,
          basis: "Our judgment. The research on this is thin.",
        });
      }
    }
  }
  const since = addDays(today, -6);
  const linked = [...new Set([mondayOf(since), mondayOf(today)])].flatMap((m) => resolveWeek(person, m, today).days).flatMap((d) => d.items).filter((s) => s.run && !s.extra);
  for (const r of person.runs.filter((x) => x.date >= since && x.date <= today)) {
    const planned = linked.find((s) => s.run === r);
    const zones = settingsOn(person, r.date), limit = easyLimit(zones);
    const aim = planned && heartTarget(planned, zones);
    if (aim?.limit && r.avg_hr > aim.limit) {
      out.push({
        rule: "over_planned_heart_rate",
        title: `${runLabel(r.run_type).toLowerCase()} run went over its limit`,
        detail: `${DAYS[dowOf(r.date) - 1]} averaged ${r.avg_hr} bpm. The plan says ${planned.zone ? `${aim.name} at most` : `under ${aim.name}`}.`,
        basis: planned.zone ? "That session's zone, in the zones they had that day." : "The limit set for that session in your program.",
      });
    } else if (!aim?.limit && GENTLE_RUNS.includes(r.run_type) && r.surface !== "treadmill" && limit && r.avg_hr > limit) {
      out.push({
        rule: "easy_run_too_hard",
        title: `${runLabel(r.run_type).toLowerCase()} run wasn't easy`,
        detail: `${DAYS[dowOf(r.date) - 1]} averaged ${r.avg_hr} bpm, over the easy limit of ${limit}.`,
        basis: "Measured against the heart rate zones entered in Settings.",
      });
    }
    if (![...GENTLE_RUNS, "strides", "race", "other"].includes(r.run_type) && runVsLift(r, person.lifts)?.key === "before") {
      out.push({
        rule: "run_before_lift",
        title: `${runLabel(r.run_type).toLowerCase()} run right before lifting`,
        detail: `${DAYS[dowOf(r.date) - 1]}. If strength is the goal that day, lift first or leave a few hours.`,
        basis: "Studies favor lifting first when both are in one session.",
      });
    }
  }
  out.push(...planVsReality(person, today));
  return out;
}

// ── Progress ────────────────────────────────────────────────────────────
export const PROGRESS_WEEKS = 4;
const MIN_EASY_RUNS = 3;

// Speed per heartbeat on easy pavement runs, last 4 weeks vs the 4 before.
function easyFitness(runs, today) {
  const mean = (from, to) => {
    const xs = runs.filter((r) => r.run_type === "easy" && r.surface === "pavement" && r.avg_hr > 0 && r.date > from && r.date <= to)
      .map((r) => r.distance_mi / r.duration_sec / r.avg_hr);
    return xs.length >= MIN_EASY_RUNS ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const now = mean(addDays(today, -28), today);
  const before = mean(addDays(today, -56), addDays(today, -28));
  return now && before ? Math.round((now / before - 1) * 100) : null;
}

export function progressFor(person, today) {
  const monday = mondayOf(today);
  const weeks = Array.from({ length: PROGRESS_WEEKS }, (_, i) => resolveWeek(person, addDays(monday, -7 * (PROGRESS_WEEKS - 1 - i)), today));
  // Today's sessions only count once they're done.
  const due = weeks.flatMap((w) => w.days).filter((d) => d.date <= today)
    .flatMap((d) => d.items).filter((s) => !s.extra && s.counts && (s.done || s.date < today));
  return {
    donePct: due.length ? Math.round((due.filter((s) => s.done).length / due.length) * 100) : null,
    longest: person.runs.filter((r) => r.date > addDays(today, -56)).reduce((m, r) => Math.max(m, Number(r.distance_mi)), 0),
    fitness: easyFitness(person.runs, today),
    weekMiles: weeks.map((w) => ({ monday: w.monday, miles: w.milesDone })),
  };
}

// ── Weekly export: the last 7 days for everyone on the program ──────────
export function buildExport(people, today, shoes = []) {
  const from = addDays(today, -6);
  return {
    from,
    to: today,
    athletes: people.map((p) => {
      const plan = [...new Set([mondayOf(from), mondayOf(today)])].flatMap((m) => resolveWeek(p, m, today).days)
        .filter((d) => d.date >= from && d.date <= today)
        .flatMap((d) => d.items).filter((s) => !s.extra && (s.counts || s.optional))
        .map((s) => ({ date: s.date, kind: s.kind, session: sessionLabel(s), details: sessionDetail(s), status: s.done ? "done" : s.status === "skipped" ? "skipped, optional" : s.date === today ? "still planned" : "missed" }));
      return {
        name: p.name,
        goal: p.program?.name || null,
        goal_date: p.program?.goal_date || null,
        planned: plan,
        runs: p.runs.filter((r) => r.date >= from && r.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1)).map((r) => ({
          date: r.date, type: runLabel(r.run_type), surface: r.surface, distance_mi: Number(r.distance_mi), duration_sec: r.duration_sec,
          pace_per_mi: formatPace(r.duration_sec / r.distance_mi), avg_hr: r.avg_hr, hr_zone: zoneOf(r.avg_hr, p.settings?.hr_zones),
          race: isRace(r) ? r.race_name || "Race" : null, shoe: r.shoe_id && shoes.some((s) => s.id === r.shoe_id) ? shoeName(shoes.find((s) => s.id === r.shoe_id)) : null, vs_lift: runVsLift(r, p.lifts)?.text || "No lift that day", notes: r.notes || "",
        })),
        lifts: p.lifts.filter((l) => l.date >= from && l.date <= today).sort((a, b) => (a.date < b.date ? -1 : 1))
          .map((l) => ({ date: l.date, hard_sets: l.hard_sets, exercises: l.exercises })),
        heads_up: headsUp(p, today).map((f) => ({ title: f.title, detail: f.detail })),
      };
    }),
  };
}

// One flat table. Text that a spreadsheet would run as a formula gets a
// leading apostrophe.
export function exportToCsv(data) {
  const cols = ["athlete", "date", "row", "session", "status", "distance_mi", "duration_min", "pace_per_mi", "avg_hr", "hr_zone", "surface", "shoe", "vs_lift", "hard_sets", "details"];
  const cell = (v) => {
    if (v == null) return "";
    const s = typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = data.athletes.flatMap((a) => [
    ...a.planned.map((s) => ({ date: s.date, row: "plan", session: s.session, status: s.status, details: s.details })),
    ...a.runs.map((r) => ({ ...r, row: "run", session: r.type, status: "done", duration_min: Math.round(r.duration_sec / 6) / 10, details: [r.race && `Race: ${r.race}`, r.notes].filter(Boolean).join(". ") })),
    ...a.lifts.map((l) => ({
      date: l.date, row: "lift", session: "Lift", status: "done", hard_sets: l.hard_sets,
      details: (l.exercises || []).map((e) => `${e.name}: ${e.top_set.weight_lb} lb x ${e.top_set.reps} @ RIR ${e.top_set.rir}, ${e.hard_sets} hard sets`).join("; "),
    })),
    ...a.heads_up.map((f) => ({ row: "heads up", session: f.title, details: f.detail })),
  ].map((r) => ({ athlete: a.name, ...r })));
  return [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n");
}
