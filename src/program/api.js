// Running and Program data (migrations 080 and 081). Reads always name the
// user: people in your programs are readable too, so an unfiltered query
// would mix them in.
import { supabase } from "../lib/supabaseClient";
import { toLocalDateStr } from "../lib/time";
import { displayName } from "../lib/social";
import { addDays, mondayOf } from "./plan";
import { deleteRunPhotos } from "../run/photo";

// Set when the app is deployed before the migration has been run.
const MISSING = new Set(["42P01", "42703", "PGRST202", "PGRST204", "PGRST205"]);
function fail(error) {
  if (MISSING.has(error.code)) return new Error("This isn't switched on yet. The database update still needs to be run.");
  return new Error(error.message || "Something went wrong");
}
async function ok(query) {
  const { data, error } = await query;
  if (error) throw fail(error);
  return data;
}
// Supabase returns at most 1000 rows at a time; this keeps asking.
async function every(build) {
  const rows = [];
  for (;;) {
    const page = await ok(build().range(rows.length, rows.length + 999));
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

// All your runs, shoes and zones, plus every active program you're in
// with everyone in it. In each program people[0] is you.
export async function loadTraining(userId) {
  const today = toLocalDateStr(new Date());
  const rows = (await ok(supabase.rpc("get_my_programs"))) || [];
  const joined = rows.filter((r) => r.user_id === userId && r.status === "active").map((r) => r.program_id);
  const active = rows.filter((r) => joined.includes(r.program_id) && r.status === "active");
  const ids = [...new Set([userId, ...active.map((r) => r.user_id)])];
  const liftsFrom = new Date(`${addDays(mondayOf(today), -7 * 8)}T00:00:00`).toISOString();
  const others = ids.filter((id) => id !== userId);
  const byDate = (q) => q.order("date").order("created_at").order("id");
  const [weeks, checks, mine, theirs, lifts, shoes, settings, races, zoneHistory, goals] = await Promise.all([
    joined.length ? every(() => supabase.from("program_weeks").select("program_id, user_id, starts_on, sessions, updated_at").in("program_id", joined).order("program_id").order("user_id").order("starts_on")) : [],
    ok(supabase.from("program_checks").select("user_id, date, session_id").in("user_id", ids).gte("date", addDays(today, -35))),
    every(() => byDate(supabase.from("runs").select("*").eq("user_id", userId))),
    others.length ? every(() => byDate(supabase.from("runs").select("*").in("user_id", others).gte("date", addDays(today, -56)))) : [],
    ok(supabase.rpc("program_lift_summary", { p_from: liftsFrom })),
    ok(supabase.from("shoe_mileage").select("*").eq("user_id", userId).order("created_at")),
    ok(supabase.from("run_settings").select("*").in("user_id", ids)),
    ok(supabase.from("shoe_races").select("*").eq("user_id", userId)).catch(() => []), // before migration_086
    ok(supabase.from("zone_history").select("*").in("user_id", ids).order("starts_on")).catch(() => []), // before migration_087
    joined.length ? ok(supabase.from("race_goals").select("*").in("program_id", joined)).catch(() => []) : [], // before migration_088
  ]);
  const base = (id, name) => ({
    id, name, program: null, weeks: [],
    settings: settings.find((x) => x.user_id === id) || { hr_zones: [], easy_zone: 2 },
    zoneHistory: (zoneHistory || []).filter((h) => h.user_id === id && h.hr_zones?.length),
    checks: new Set(checks.filter((c) => c.user_id === id).map((c) => `${c.date}|${c.session_id}`)),
    runs: id === userId ? mine : theirs.filter((r) => r.user_id === id),
    lifts: (lifts || []).filter((l) => l.user_id === id)
      .sort((a, b) => (a.completed_at < b.completed_at ? -1 : 1))
      .map((l) => ({ ...l, date: toLocalDateStr(l.completed_at) })),
  });
  const programs = joined.map((id) => {
    const members = rows.filter((r) => r.program_id === id);
    const { name, goal_date, owner_id } = members[0];
    // Everyone follows the shared plan (the owner's rows) unless they've split off.
    const planOf = (m) => weeks.filter((w) => w.program_id === id && w.user_id === (m.own_plan ? m.user_id : owner_id));
    const mine = members.find((m) => m.user_id === userId);
    const people = members.filter((m) => m.status === "active")
      .sort((a, b) => (b.user_id === userId) - (a.user_id === userId))
      .map((m) => ({
        ...base(m.user_id, m.user_id === userId ? "You" : m.first_name || displayName(m)),
        program: { id, name, goal_date, created_at: m.joined_at || m.created_at },
        goal: (goals || []).find((g) => g.program_id === id && g.user_id === m.user_id) || null,
        weeks: planOf(m), ownPlan: !!m.own_plan,
      }));
    return {
      id, name, goal_date, owner_id, isOwner: owner_id === userId, people, members, ownPlan: !!mine.own_plan,
      seen: planOf(mine).map((w) => w.updated_at).sort((a, b) => new Date(a) - new Date(b) || (a < b ? -1 : 1)).pop() || null,
    };
  });
  const invites = rows.filter((r) => r.user_id === userId && r.status === "invited").map((r) => ({
    program_id: r.program_id, name: r.name,
    from: rows.find((x) => x.program_id === r.program_id && x.user_id === r.owner_id),
  }));
  return { today, me: base(userId, "You"), programs, invites, shoes: shoes || [], races: races || [] };
}

// Saves a plan, one row per week, and makes the program if there isn't one.
// The database decides whose plan it is: the shared one, or your own if
// you've split off. `program.seen` guards against two people editing at once.
export const saveProgram = (program, { name, goalDate, weeks }) => ok(supabase.rpc("save_program_plan", {
  p_program: program?.id ?? null, p_name: name, p_goal: goalDate, p_weeks: weeks, p_seen: program?.seen ?? null,
}));
// true: a separate copy to change on your own. false: follow the shared plan.
export const setOwnPlan = (programId, own) => ok(supabase.rpc("set_own_plan", { p_program: programId, p_own: own }));
export const endProgram = (id) => ok(supabase.from("programs").update({ status: "completed", ended_at: new Date().toISOString() }).eq("id", id));

export const setCheck = (userId, date, sessionId, on) => ok(on
  ? supabase.from("program_checks").upsert({ user_id: userId, date, session_id: sessionId }, { onConflict: "user_id,date,session_id" })
  : supabase.from("program_checks").delete().eq("user_id", userId).eq("date", date).eq("session_id", sessionId));

// Saves a run and gives back its id.
export async function saveRun(userId, run) {
  if (!run.id) return (await ok(supabase.from("runs").insert({ ...run, user_id: userId }).select("id").single())).id;
  await ok(supabase.from("runs").update(run).eq("id", run.id).eq("user_id", userId));
  return run.id;
}
// Adds imported runs. The database ignores any it already has from the
// same source, so a retry after a dropped connection is safe.
export async function importRuns(userId, runs, importId) {
  for (let i = 0; i < runs.length; i += 200) {
    await ok(supabase.from("runs").upsert(runs.slice(i, i + 200).map((r) => ({ ...r, user_id: userId, import_id: importId })), { onConflict: "user_id,source,source_id", ignoreDuplicates: true }));
  }
}
// Deleting runs takes their photos too. A photo that won't go is left
// behind rather than bringing the run back; only its owner can open it.
const dropPhotos = (userId, ids) => deleteRunPhotos(userId, ids).catch(() => {});
export async function undoImport(userId, importId) {
  const gone = await ok(supabase.from("runs").delete().eq("user_id", userId).eq("import_id", importId).select("id"));
  await dropPhotos(userId, gone.map((r) => r.id));
}
export async function deleteRun(userId, id) {
  await ok(supabase.from("runs").delete().eq("id", id).eq("user_id", userId));
  await dropPhotos(userId, [id]);
}

// Saves a pair (new when id is null). Each run type has one default pair,
// so claiming a type takes it off whichever pair had it.
export async function saveShoe(userId, id, shoe, shoes) {
  await ok(id ? supabase.from("shoes").update(shoe).eq("id", id) : supabase.from("shoes").insert({ ...shoe, user_id: userId }));
  for (const other of shoes) {
    const had = other.default_for || [];
    const left = had.filter((t) => !shoe.default_for.includes(t));
    if (other.id !== id && left.length < had.length) await ok(supabase.from("shoes").update({ default_for: left }).eq("id", other.id));
  }
}
// `test` is what a 30-minute test gave, {hr, miles}, or null when typed in.
// The database keeps the old zones for the runs that happened under them.
export const saveZones = (userId, zones, easyZone, test = null) => ok(supabase.from("run_settings").upsert({
  user_id: userId, hr_zones: zones, easy_zone: easyZone, updated_at: new Date().toISOString(), zones_set_on: toLocalDateStr(new Date()),
  threshold_hr: test?.hr ?? null, ...(test ? { test_miles: test.miles } : {}),
}, { onConflict: "user_id" }));
// Your goal time in one program. goalSec null keeps only the distance.
export const saveGoal = (userId, programId, raceMiles, goalSec) => ok(supabase.from("race_goals").upsert(
  { user_id: userId, program_id: programId, race_miles: raceMiles, goal_sec: goalSec, updated_at: new Date().toISOString() }, { onConflict: "program_id,user_id" }));
// Retired or sold: `date` is the local day, kept at noon so no time zone moves it.
export const letGoOfShoe = (id, { as, date, reason }) => ok(supabase.from("shoes").update({ retired_as: as, retired_at: new Date(`${date}T12:00:00`).toISOString(), retired_reason: reason }).eq("id", id));
export const unretireShoe = (id) => ok(supabase.from("shoes").update({ retired_at: null, retired_as: "retired", retired_reason: null }).eq("id", id));

export const saveShoeRace = (userId, shoeId, id, race) => ok(id
  ? supabase.from("shoe_races").update(race).eq("id", id)
  : supabase.from("shoe_races").insert({ ...race, user_id: userId, shoe_id: shoeId }));
export const deleteShoeRace = (id) => ok(supabase.from("shoe_races").delete().eq("id", id));

export const inviteToProgram = (programId, friendId) => ok(supabase.rpc("invite_to_program", { p_program: programId, p_friend: friendId }));
export const respondToInvite = (programId, accept) => ok(supabase.rpc("respond_program_invite", { p_program: programId, p_accept: accept }));
export const removeFromProgram = (programId, userId) => ok(supabase.rpc("remove_from_program", { p_program: programId, p_user: userId }));

// Muscle groups in a template, so the heads-ups know what it trains.
export async function templateMuscles(templateId) {
  const rows = await ok(supabase.from("template_exercises").select("exercises(muscle_group)").eq("template_id", templateId));
  return rows.map((r) => r.exercises?.muscle_group).filter(Boolean);
}
