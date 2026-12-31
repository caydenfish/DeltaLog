// What a run or program image can say, worked out from the training data.
// No React and no network, so it can be tested alone. Everything is as of
// one day: an old run's image shows the plan as it stood that day.
import {
  DAYS, addDays, clockText, dayLabel, daysBetween, exactMiles, formatPace, isLeadIn, isRace, isRaceSession, mondayOf, planStart, planWeeks,
  plannedMiles, resolveWeek, runLabel, sessionsUntil, settingsOn, shoeName, surfaceLabel, zoneOf,
} from "../program/plan";
import { raceReport } from "../program/raceReport";
import { raceMilesFor, timeText } from "../program/raceTime";

const RECENT_WEEKS = 8;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const inWeek = (monday) => (x) => x.date >= monday && x.date <= addDays(monday, 6);
const milesOf = (runs) => sum(runs.map((r) => Number(r.distance_mi)));
// The number that comes up most, so one odd week doesn't change it.
const usual = (xs) => {
  const seen = new Map();
  for (const x of xs) seen.set(x, (seen.get(x) || 0) + 1);
  return [...seen].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] || 0;
};

// "Longest run yet" and the like. Only said when the log backs it up.
function highlight(run, person, races) {
  if (isRace(run)) {
    const r = raceReport(run, person, races);
    if (r.record?.by > 0) return `Best ${r.record.label} by ${clockText(Math.round(r.record.by))}`;
    if (r.goal?.by > 0) return `${clockText(Math.round(r.goal.by))} under goal`;
  }
  const before = person.runs.filter((r) => r.id !== run.id && r.date <= run.date);
  if (before.length < 5) return null;
  const asFar = before.filter((r) => Number(r.distance_mi) >= Number(run.distance_mi)).map((r) => r.date).sort().pop();
  if (!asFar) return "Longest run yet";
  const weeks = Math.floor(daysBetween(asFar, run.date) / 7);
  return weeks >= 8 ? `Longest in ${weeks} weeks` : null;
}

export function runStory(run, data) {
  const { me, shoes = [], races = [] } = data;
  const zones = settingsOn(me, run.date)?.hr_zones || [];
  const pair = shoes.find((s) => s.id === run.shoe_id);
  const worn = pair ? me.runs.filter((r) => r.shoe_id === pair.id) : [];
  const monday = mondayOf(run.date);
  const race = isRace(run);
  return {
    id: run.id, date: run.date, race,
    title: run.race_name || (race ? "Race" : run.run_type === "interval" ? "Intervals" : run.run_type === "strides" ? "Strides" : `${runLabel(run.run_type)}${run.run_type === "other" ? "" : " run"}`),
    kind: race ? "Race" : runLabel(run.run_type),
    miles: exactMiles(run.distance_mi), time: clockText(run.duration_sec), pace: formatPace(run.duration_sec / run.distance_mi),
    hr: run.avg_hr || null, zone: zoneOf(run.avg_hr, zones) || null, zones: zones.length,
    surface: run.surface && run.surface !== "pavement" ? surfaceLabel(run.surface) : null,
    // Miles on the pair by the end of that day, not today's total.
    shoe: pair ? { name: shoeName(pair), color: pair.color || "", miles: Math.max(0, Number(pair.total_mi) - milesOf(worn.filter((r) => r.date > run.date))), runs: worn.filter((r) => r.date <= run.date).length } : null,
    best: highlight(run, me, races),
    weeks: Array.from({ length: RECENT_WEEKS }, (_, i) => addDays(monday, -7 * (RECENT_WEEKS - 1 - i)))
      .map((m) => ({ monday: m, miles: milesOf(me.runs.filter((r) => r.date <= run.date && inWeek(m)(r))) })),
    year: { label: run.date.slice(0, 4), miles: milesOf(me.runs.filter((r) => r.date <= run.date && r.date.slice(0, 4) === run.date.slice(0, 4))) },
  };
}

const short = (s) => (s.kind === "run" ? s.label.replace(/, done \w+$/, "") : s.lift && s.extra ? "Lift" : s.name || s.label);

export function programStory(program, asOf) {
  const whole = program.people[0];
  const upTo = (x) => x.date <= asOf;
  const me = { ...whole, runs: whole.runs.filter(upTo), lifts: whole.lifts.filter(upTo), checks: new Set([...whole.checks].filter((c) => c.slice(0, 10) <= asOf)) };
  const goalDate = program.goal_date || null;
  const start = planStart(me.weeks);
  const thisMonday = mondayOf(asOf);
  const early = !!start && thisMonday < start;

  // The whole plan, week by week. Only programs that end on a date have one.
  let plan = null;
  if (goalDate && start && goalDate >= start) {
    const weeks = planWeeks(me.weeks, start, goalDate).map((w, i) => {
      const sessions = sessionsUntil(w, goalDate);
      const runs = sessions.filter((s) => s.kind === "run" && !s.optional);
      const race = sessions.some(isRaceSession);
      return {
        n: i + 1, monday: w.starts_on, miles: plannedMiles(sessions), sessions: sessions.filter((s) => !s.optional).length,
        runs: runs.length, lifts: sessions.filter((s) => s.kind === "lift" && !s.optional).length, race,
        long: Math.max(0, ...runs.filter((s) => !isRaceSession(s)).map((s) => Number(s.distance_mi) || 0)),
        when: w.starts_on < thisMonday ? "past" : w.starts_on === thisMonday ? "now" : "ahead",
        days: DAYS.map((_, d) => {
          const date = addDays(w.starts_on, d), on = sessions.filter((s) => s.dow === d + 1);
          return { date, run: on.some((s) => s.kind === "run"), lift: on.some((s) => s.kind === "lift"), other: on.some((s) => s.kind === "other"), race: date === goalDate || on.some(isRaceSession), when: date < asOf ? "past" : date === asOf ? "now" : "ahead" };
        }),
      };
    });
    const last = weeks.length - 1;
    const build = weeks.length > 1 ? weeks.filter((w, i) => i < last) : weeks;
    const byMiles = weeks.some((w) => w.miles > 0);
    const size = (w) => (byMiles ? w.miles : w.sessions);
    plan = {
      weeks: weeks.map((w) => ({ ...w, size: size(w) })), byMiles, start,
      total: sum(weeks.map((w) => w.miles)), sessions: sum(weeks.map((w) => w.sessions)),
      peak: build.reduce((a, w) => (size(w) > size(a) ? w : a), build[0]).n, longest: Math.max(...weeks.map((w) => w.long)),
      runsAWeek: usual(build.map((w) => w.runs)), liftsAWeek: usual(build.map((w) => w.lifts)),
      now: weeks.find((w) => w.when === "now")?.n || null,
      milesDone: milesOf(me.runs.filter((r) => r.date >= start)),
    };
  }

  // This week. Before the start, with nothing planned yet, it's week 1.
  const planned = me.weeks.some((w) => w.starts_on === thisMonday && w.sessions?.length);
  const ahead = early && !planned;
  const w = resolveWeek(me, ahead ? start : thisMonday, asOf);
  const leadIn = early && planned && isLeadIn(me.weeks.find((x) => x.starts_on === thisMonday));
  const week = {
    monday: w.monday, ahead, done: w.done, planned: w.planned, milesDone: w.milesDone, milesPlanned: w.milesPlanned,
    days: w.days.map((d) => ({
      day: d.day, date: d.date, today: d.date === asOf, race: d.date === goalDate,
      items: d.items.map((s) => ({ kind: s.kind, label: short(s), done: !!s.done, mi: Number(s.run?.distance_mi ?? s.distance_mi) || 0 })),
    })),
  };
  const race = raceMilesFor(whole);
  const daysOut = goalDate ? daysBetween(asOf, goalDate) : null;
  return {
    id: program.id, name: program.name || "My program", goalDate, daysOut, start, early, plan, week,
    raceDay: goalDate ? dayLabel(goalDate, { month: "long", day: "numeric", year: "numeric" }) : null,
    // Where this day sits in the plan, in a few words.
    where: plan?.now ? `Week ${plan.now} of ${plan.weeks.length}` : early ? `Starts ${dayLabel(start)}` : daysOut < 0 ? "Finished" : "This week",
    weekTitle: plan?.now ? `Week ${plan.now} of ${plan.weeks.length}` : ahead ? `Week 1, from ${dayLabel(start)}` : leadIn ? "Lead-in week" : "This week",
    goal: whole.goal?.goal_sec ? timeText(whole.goal.goal_sec) : null, raceMiles: race,
  };
}

// The program a run belongs with: one that planned it, then one it falls
// inside, then the next to finish. Null when there's nothing to show.
export function programFor(run, programs) {
  const open = programs.filter((p) => p.people[0].weeks.some((w) => w.sessions?.length) && (!run || !p.goal_date || p.goal_date >= run.date));
  const soonest = [...open].sort((a, b) => (a.goal_date || "9999").localeCompare(b.goal_date || "9999"));
  if (!run) return soonest[0] || null;
  return planFor(run, soonest, run.date)?.program || soonest[0] || null;
}

// The planned session a run counted as, with its program, or null.
export function planFor(run, programs, asOf) {
  for (const program of programs) {
    const session = resolveWeek(program.people[0], mondayOf(run.date), asOf).days.flatMap((d) => d.items).find((s) => !s.extra && s.run?.id === run.id);
    if (session) return { program, session };
  }
  return null;
}
