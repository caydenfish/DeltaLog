// Running and Program data (migration_080). Reads always name the user: a training
// partner's rows are readable too, so an unfiltered query would mix them in.
import { supabase } from "../lib/supabaseClient";
import { toLocalDateStr } from "../lib/time";
import { displayName } from "../lib/social";
import { addDays, mondayOf } from "./plan";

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

// Runs, shoes, zones and program for you (a year of runs) and your partner.
export async function loadTraining(userId) {
  const today = toLocalDateStr(new Date());
  const links = (await ok(supabase.rpc("get_program_partners"))) || [];
  const partner = links.find((l) => l.status === "active") || null;
  const ids = partner ? [userId, partner.user_id] : [userId];
  const liftsFrom = new Date(`${addDays(mondayOf(today), -7 * 8)}T00:00:00`).toISOString();
  const [programs, checks, runs, lifts, shoes, settings] = await Promise.all([
    ok(supabase.from("programs").select("id, user_id, name, goal_date, created_at").eq("kind", "week").eq("status", "active").in("user_id", ids)),
    ok(supabase.from("program_checks").select("user_id, date, session_id").in("user_id", ids).gte("date", addDays(today, -35))),
    ok(supabase.from("runs").select("*").in("user_id", ids).gte("date", addDays(today, -365)).order("date").order("created_at")),
    ok(supabase.rpc("program_lift_summary", { p_from: liftsFrom })),
    ok(supabase.from("shoe_mileage").select("*").eq("user_id", userId).order("created_at")),
    ok(supabase.from("run_settings").select("user_id, hr_zones, easy_zone").in("user_id", ids)),
  ]);
  const weeks = programs.length
    ? await ok(supabase.from("program_weeks").select("program_id, starts_on, sessions").in("program_id", programs.map((p) => p.id)))
    : [];
  const person = (id, name) => {
    const program = programs.find((p) => p.user_id === id) || null;
    return {
      id, name, program,
      settings: settings.find((x) => x.user_id === id) || { hr_zones: [], easy_zone: 2 },
      weeks: program ? weeks.filter((w) => w.program_id === program.id) : [],
      checks: new Set(checks.filter((c) => c.user_id === id).map((c) => `${c.date}|${c.session_id}`)),
      runs: runs.filter((r) => r.user_id === id),
      lifts: (lifts || []).filter((l) => l.user_id === id)
        .sort((a, b) => (a.completed_at < b.completed_at ? -1 : 1))
        .map((l) => ({ ...l, date: toLocalDateStr(l.completed_at) })),
    };
  };
  return {
    today,
    me: person(userId, "You"),
    partner: partner ? person(partner.user_id, partner.first_name || displayName(partner)) : null,
    links,
    shoes: shoes || [],
  };
}

export async function saveWeek(userId, program, { name, goalDate, sessions }) {
  const fields = { name, goal_date: goalDate };
  let id = program?.id;
  if (id) await ok(supabase.from("programs").update(fields).eq("id", id));
  else id = (await ok(supabase.from("programs").insert({ ...fields, user_id: userId, kind: "week" }).select("id").single())).id;
  await ok(supabase.from("program_weeks").upsert(
    { program_id: id, starts_on: mondayOf(toLocalDateStr(new Date())), sessions, updated_at: new Date().toISOString() },
    { onConflict: "program_id,starts_on" },
  ));
}
export const endProgram = (id) => ok(supabase.from("programs").update({ status: "completed", ended_at: new Date().toISOString() }).eq("id", id));

export const setCheck = (userId, date, sessionId, on) => ok(on
  ? supabase.from("program_checks").upsert({ user_id: userId, date, session_id: sessionId }, { onConflict: "user_id,date,session_id" })
  : supabase.from("program_checks").delete().eq("user_id", userId).eq("date", date).eq("session_id", sessionId));

export const saveRun = (userId, run) => ok(run.id
  ? supabase.from("runs").update(run).eq("id", run.id).eq("user_id", userId)
  : supabase.from("runs").insert({ ...run, user_id: userId }));
export const deleteRun = (id) => ok(supabase.from("runs").delete().eq("id", id));

export const addShoe = (userId, shoe) => ok(supabase.from("shoes").insert({ ...shoe, user_id: userId }));
export const updateShoe = (id, shoe) => ok(supabase.from("shoes").update(shoe).eq("id", id));
export const saveZones = (userId, zones, easyZone) => ok(supabase.from("run_settings").upsert(
  { user_id: userId, hr_zones: zones, easy_zone: easyZone, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
export const retireShoe = (id) => ok(supabase.from("shoes").update({ retired_at: new Date().toISOString() }).eq("id", id));

export const invitePartner = (id) => ok(supabase.rpc("invite_program_partner", { p_friend: id }));
export const acceptPartner = (id) => ok(supabase.rpc("accept_program_partner", { p_from: id }));
export const endPartner = (id) => ok(supabase.rpc("end_program_partner", { p_other: id }));

// Muscle groups in a template, so the heads-ups know what it trains.
export async function templateMuscles(templateId) {
  const rows = await ok(supabase.from("template_exercises").select("exercises(muscle_group)").eq("template_id", templateId));
  return rows.map((r) => r.exercises?.muscle_group).filter(Boolean);
}
