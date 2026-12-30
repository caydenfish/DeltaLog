// Race projections: what someone would run today, what they're likely to
// run on race day, and how likely a goal is. No network and no React.
// Sources are in sources.js.
import { addDays, dayLabel, daysBetween, isRace, isRaceSession } from "./plan";

const RIEGEL = 1.06;
// Riegel's formula was a median 10 minutes too fast over the marathon.
const MARATHON_EXTRA = 600;
// Typical error of a short run test for a half marathon: 3.78 min on 93.
export const TYPICAL_ERROR = 0.04;
// 10K improvement over 12 weeks on a fixed plan: mean, spread, and the mean
// when training was adjusted to recovery (the most we assume).
export const GAIN = { weeks: 12, mean: 0.029, sd: 0.024, best: 0.062 };
export const FRESH_DAYS = 56;
const MIN_TREND_DAYS = 28;

export const project = (miles, sec, raceMiles) => sec * (raceMiles / miles) ** RIEGEL + (raceMiles > 20 && miles < 20 ? MARATHON_EXTRA : 0);

// Everything that shows what someone can do flat out: 30-minute tests and
// races. Easy runs don't, and neither do races held back in, on trails or
// downhill. The formula
// covers efforts from 3.5 to 230 minutes.
export function effortsFor(person, handAdded = []) {
  const tests = (person.zoneHistory || []).filter((h) => h.test_miles > 0).map((h) => ({ date: h.starts_on, label: "Zone test", miles: Number(h.test_miles), sec: 1800 }));
  const races = person.runs.filter((r) => isRace(r) && r.surface !== "trail" && r.race_info?.effort !== "held_back" && r.race_info?.course !== "downhill").map((r) => ({ date: r.date, label: r.race_name || "Race", miles: Number(r.distance_mi), sec: r.duration_sec }));
  const added = handAdded.filter((r) => r.distance_mi > 0 && !races.some((x) => x.date === r.date)).map((r) => ({ date: r.date, label: r.name, miles: Number(r.distance_mi), sec: r.duration_sec }));
  // Races under a 5K say little about a long one.
  return [...tests, ...[...races, ...added].filter((e) => e.miles >= 2.9)].filter((e) => e.sec >= 210 && e.sec <= 13800).sort((a, b) => (a.date < b.date ? -1 : 1));
}

// The distance being raced: the plan's race day, else what they picked.
export function raceMilesFor(person) {
  // A plan can have tune-up races, so the one on the goal date leads.
  const races = person.weeks.flatMap((w) => (w.sessions || []).filter(isRaceSession).map((s) => ({ ...s, date: addDays(w.starts_on, s.dow - 1) }))).sort((a, b) => (a.date < b.date ? 1 : -1));
  const race = races.find((s) => s.date === person.program?.goal_date) || races[0];
  return Number(race?.distance_mi || person.goal?.race_miles) || null;
}

// Chance that a normal spread lands at or under z.
function under(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = Math.exp((-z * z) / 2) * 0.3989423 * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - tail : tail;
}

// null until there's a hard effort to go by.
export function projection(efforts, raceMiles, today, raceDate) {
  const seen = efforts.filter((e) => e.date <= today).map((e) => ({ ...e, projected: project(e.miles, e.sec, raceMiles) }));
  if (!seen.length || !raceMiles) return null;
  // A bad day hides fitness but nobody outruns it, so the best of the last
  // 8 weeks counts. Nothing that recent: the newest one, marked as old.
  const fresh = seen.filter((e) => e.date > addDays(today, -FRESH_DAYS));
  const basis = fresh.length ? fresh.reduce((a, b) => (b.projected < a.projected ? b : a)) : seen[seen.length - 1];
  const now = basis.projected;

  // Expected gain a week: the study's to begin with, then more and more
  // their own once efforts at least 4 weeks apart show a trend.
  const usual = GAIN.mean / GAIN.weeks, most = GAIN.best / GAIN.weeks;
  const recent = seen.filter((e) => e.date > addDays(today, -182)), first = recent[0], last = recent[recent.length - 1];
  const span = first ? daysBetween(first.date, last.date) : 0;
  const own = span >= MIN_TREND_DAYS ? slope(recent) : null;
  const trust = own == null ? 0 : span / 7 / (span / 7 + 8);
  const weekly = Math.min(most, Math.max(0, own == null ? usual : own * trust + usual * (1 - trust)));
  const weeks = raceDate > today ? daysBetween(today, raceDate) / 7 : 0;
  const share = Math.min(1, weeks / GAIN.weeks); // no study says gains keep coming at this rate past 12 weeks
  const day = now * (1 - weekly * GAIN.weeks * share);
  const spread = Math.hypot(TYPICAL_ERROR, GAIN.sd * share);
  return {
    basis, efforts: seen, stale: !fresh.length, now, nowRange: [now * (1 - TYPICAL_ERROR), now * (1 + TYPICAL_ERROR)],
    day, dayRange: [day * (1 - spread), day * (1 + spread)], spread, gain: 1 - day / now, ownTrend: own, trust, weeks,
  };
}
// Share of time saved a week, fitted through every effort.
function slope(efforts) {
  const x = efforts.map((e) => daysBetween(efforts[0].date, e.date) / 7), y = efforts.map((e) => Math.log(e.projected));
  const mx = x.reduce((a, b) => a + b, 0) / x.length, my = y.reduce((a, b) => a + b, 0) / y.length;
  return -x.reduce((n, v, i) => n + (v - mx) * (y[i] - my), 0) / x.reduce((n, v) => n + (v - mx) ** 2, 0);
}

export const VERDICTS = {
  track: { label: "On track", text: "Your projection is at or close to this." },
  ambitious: { label: "Ambitious", text: "Possible, but it takes a better than usual build." },
  far: { label: "Out of reach for this date", text: "It would take more than training usually gives in this time." },
};
export function judgeGoal(p, goalSec) {
  const chance = under((goalSec / p.day - 1) / p.spread);
  return { chance, needed: 1 - goalSec / p.now, key: Math.round(chance * 10) >= 5 ? "track" : chance >= 0.15 ? "ambitious" : "far" };
}
// "about 30%", never surer than the numbers behind it.
export const chanceText = (c) => (c < 0.05 ? "under 5%" : c > 0.95 ? "over 95%" : `about ${Math.round(c * 10) * 10 || 5}%`);

// Even splits. A goal that's out of reach isn't a safe pace to start at, so
// the race day projection is used in its place.
export function pacePlan(p, goalSec, raceMiles) {
  const useGoal = goalSec > 0 && judgeGoal(p, goalSec).key !== "far";
  const total = useGoal ? goalSec : p.day;
  const marks = [["5K", 3.107], ["10K", 6.214], ["15K", 9.321], ["Halfway", 13.109], ["30K", 18.641], ["20 mi", 20]].filter(([label, mi]) => mi < raceMiles - 0.5 && (label !== "Halfway" || raceMiles > 20));
  return { useGoal, pace: total / raceMiles, marks: [...(marks.length && raceMiles > 4 ? marks : [["1 mi", 1], ["2 mi", 2]]), ["Finish", raceMiles]].map(([label, mi]) => ({ label, sec: (total / raceMiles) * mi })) };
}

// Minutes for longer races, tens of seconds for short ones.
export function timeText(sec) {
  if (sec >= 3570) { const m = Math.round(sec / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; }
  const s = Math.round(sec / 10) * 10;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export const rangeText = ([a, b]) => `${timeText(a)} to ${timeText(b)}`;
export const effortText = (e) => `${e.label === "Zone test" ? "zone test" : e.label}, ${dayLabel(e.date)}`;
