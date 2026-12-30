// What a race says about someone's running: against what was expected,
// their goal, their bests, and the weeks that led up to it. No network and
// no React. Sources are in sources.js.
import { addDays, dayLabel, daysBetween, formatPace, isRace, miles, settingsOn, zoneOf } from "./plan";
import { effortsFor, project, projection, rangeText, timeText } from "./raceTime";

export const DISTANCES = [{ key: 3.1, label: "5K", exact: 3.107 }, { key: 6.2, label: "10K", exact: 6.214 }, { key: 13.1, label: "Half", exact: 13.109 }, { key: 26.2, label: "Marathon", exact: 26.219 }];
// A watch rarely agrees with the course to the hundredth.
export const distanceOf = (mi) => DISTANCES.find((d) => Math.abs(mi / d.exact - 1) <= 0.03) || null;
const clock = (sec) => { const s = Math.round(Math.abs(sec)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, r = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`; };
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// Every race, newest first: logged ones, then any added to shoes by hand.
export function allRaces(person, handAdded = []) {
  const logged = person.runs.filter(isRace).map((r) => ({ id: r.id, run: r, date: r.date, name: r.race_name || "Race", miles: Number(r.distance_mi), sec: r.duration_sec }));
  const added = handAdded.filter((r) => r.distance_mi > 0 && !logged.some((x) => x.date === r.date)).map((r) => ({ id: `s${r.id}`, run: null, date: r.date, name: r.name, miles: Number(r.distance_mi), sec: r.duration_sec }));
  return [...logged, ...added].sort((a, b) => (a.date < b.date ? 1 : -1));
}
// Fastest at each standard distance.
export function bests(races) {
  return DISTANCES.map((d) => ({ ...d, best: races.filter((r) => distanceOf(r.miles) === d).sort((a, b) => a.sec / a.miles - b.sec / b.miles)[0] })).filter((d) => d.best);
}

export function raceReport(run, person, handAdded = []) {
  const mi = Number(run.distance_mi), sec = run.duration_sec, info = run.race_info || {};
  const heldBack = info.effort === "held_back";
  const out = [];
  const say = (tone, title, text, sources = []) => out.push({ tone, title, text, sources }); // tone: good | watch | plain

  // Against what was expected the day before.
  const before = projection(effortsFor(person, handAdded).filter((e) => e.date < run.date), mi, addDays(run.date, -1), run.date);
  const expected = before && !before.stale ? { sec: before.now, range: before.nowRange } : null;
  if (expected && !heldBack) {
    const off = sec / expected.sec - 1, gap = timeText(Math.abs(sec - expected.sec));
    if (sec < expected.range[0]) say("good", "Faster than your fitness said", `Your last test or race pointed to ${rangeText(expected.range)}. You beat the middle of that by ${gap}, so your projections move up from here.`, ["vickers", "alvero"]);
    else if (sec > expected.range[1]) say("watch", "Slower than your fitness said", `Your last test or race pointed to ${rangeText(expected.range)}. You were ${gap} over the middle of that. The notes below may show why.`, ["vickers", "alvero"]);
    else say("plain", "Right where you should be", `Your last test or race pointed to ${rangeText(expected.range)}. You ran ${clock(sec)}, ${Math.abs(off * 100).toFixed(1)}% ${off < 0 ? "faster" : "slower"} than the middle.`, ["vickers", "alvero"]);
  }

  // Best at this distance.
  const d = distanceOf(mi);
  const past = allRaces(person, handAdded).filter((r) => r.date < run.date && d && distanceOf(r.miles) === d).sort((a, b) => a.sec / a.miles - b.sec / b.miles)[0];
  const record = d && past ? { label: d.label, by: (past.sec / past.miles - sec / mi) * mi, past } : null;

  // Pacing, from the halfway time.
  const first = Number(info.half_sec) || 0;
  if (first > 0 && first < sec) {
    const second = sec - first, fade = second / first - 1, each = clock(second - first);
    if (fade > 0.05) say("watch", `Second half ${(fade * 100).toFixed(0)}% slower`, `${clock(first)}, then ${clock(second)}. That usually means going out too fast. An even split at the same finish is ${formatPace(sec / mi)} a mile from the start.`, ["ristanovic"]);
    else if (fade < -0.03) say("plain", "Stronger second half", `You ran it ${each} faster than the first, so you likely had more to give early on.`, ["ristanovic"]);
    else say("good", "Evenly paced", `The halves were ${each} apart. Better runners tend to slow down less, so keep doing this.`, ["ristanovic"]);
  }

  // The weeks before. Only judged when there's enough logged to go by.
  const between = (from, to) => person.runs.filter((r) => r.id !== run.id && r.date >= addDays(run.date, -from) && r.date < addDays(run.date, -to));
  const build = between(42, 14), last = between(14, 0), eight = between(56, 0);
  if (build.length >= 6) {
    const weekly = sum(build.map((r) => Number(r.distance_mi))) / 4, final = sum(last.map((r) => Number(r.distance_mi))) / 2;
    const cut = 1 - final / weekly;
    if (mi >= 6) {
      const text = `You averaged ${miles(Math.round(weekly * 10) / 10)} mi a week, then ${miles(Math.round(final * 10) / 10)} in the last two.`;
      if (cut < 0.3) say("watch", "Not much of a taper", `${text} The best results in studies came from cutting 41 to 60% over about two weeks.`, ["bosquet"]);
      else if (cut <= 0.7) say("good", "Well tapered", `${text} That's a ${Math.round(cut * 100)}% cut, close to what worked best in studies.`, ["bosquet"]);
      else say("watch", "A very deep taper", `${text} That's a ${Math.round(cut * 100)}% cut. Studies found 41 to 60% worked best, so a little more easy running may help.`, ["bosquet"]);
    }
    if (mi >= 13) {
      const longest = Math.max(0, ...eight.map((r) => Number(r.distance_mi)));
      const short = d?.label === "Half" ? weekly < 20 || longest < 13 : longest < 18;
      if (d?.label === "Half") say(short ? "watch" : "good", short ? "Room to build more endurance" : "The endurance was there", `Longest run ${miles(longest)} mi, ${miles(Math.round(weekly))} mi a week. Among 556 half marathoners, over 20 miles a week and a run over 13 each went with finishing about 4 minutes faster.`, ["fokkema"]);
      else if (short) say("watch", "Room to build more endurance", `Your longest run in the 8 weeks before was ${miles(longest)} mi. Coaches usually aim for 18 to 20 before a marathon.`);
    }
  }
  const legs = person.lifts.find((l) => l.date < run.date && daysBetween(l.date, run.date) <= 2 && (l.exercises || []).some((e) => e.muscle_group === "Legs"));
  if (legs) say("watch", "Legs were trained close to it", `You lifted legs on ${dayLabel(legs.date, { weekday: "long" })}. That can leave legs sore and shorten how long you last, so keep 3 clear days next time.`, ["silva"]);

  // Conditions that make the time hard to compare.
  if (info.weather === "hot" || info.weather === "warm") say("plain", `${info.weather === "hot" ? "Heat" : "Warmth"} likely cost you time`, "Across 1.8 million marathon finishes, speed dropped as it got warmer than the best temperature. We don't correct for it, so read this result as better than it looks.", ["elhelou"]);
  if (info.course === "hilly") say("plain", "Hills likely cost you time", "On a flat course you'd likely have been faster. We don't correct for it.");
  if (info.course === "downhill") say("plain", "Downhill course", "Downhill gives you time, so this race isn't used to project others.");
  if (heldBack) say("plain", "You held back", "It counts as a race, but it isn't used for projections or compared with your fitness.");

  const zones = settingsOn(person, run.date);
  return {
    pace: sec / mi, expected, record, insights: out, zone: zoneOf(run.avg_hr, zones?.hr_zones),
    goal: info.goal_sec ? { sec: info.goal_sec, by: info.goal_sec - sec } : null,
    // What this would be worth at the other distances.
    worth: heldBack ? [] : DISTANCES.filter((x) => x !== d && (mi >= 2.9 || x.exact < 7)).map((x) => ({ label: x.label, sec: project(mi, sec, x.exact) })),
    // A day of easy running per mile raced is the old coaching rule.
    easyUntil: addDays(run.date, Math.max(2, Math.ceil(mi))),
  };
}
