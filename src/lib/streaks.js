// Streaks count lifts and runs alike. Shared by Home, the workout summary
// and the share image so they always agree.
import { addDays, daysBetween, mondayOf } from "../program/plan";

// Days trained in a row, where a single rest day between two doesn't break
// it. `days` are "YYYY-MM-DD". Today not being trained yet doesn't either.
export function dayStreak(days, today) {
  const list = [...new Set(days)].filter((d) => d <= today).sort().reverse();
  if (!list.length || daysBetween(list[0], today) > 2) return 0;
  let n = 1;
  while (n < list.length && daysBetween(list[n], list[n - 1]) <= 2) n += 1;
  return n;
}

// Weeks in a row (Mon to Sun) with 2+ sessions; `days` has one entry per
// session. This week adds once it gets there and never breaks it before.
export function weekStreak(days, today) {
  const count = new Map();
  for (const d of days) count.set(mondayOf(d), (count.get(mondayOf(d)) || 0) + 1);
  const full = (m) => (count.get(m) || 0) >= 2;
  let monday = mondayOf(today);
  let n = full(monday) ? 1 : 0;
  for (monday = addDays(monday, -7); full(monday); monday = addDays(monday, -7)) n += 1;
  return n;
}
