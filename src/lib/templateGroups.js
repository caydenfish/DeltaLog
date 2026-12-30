// Template groups (migration_084): named sets, e.g. one training cycle.
import { supabase } from "./supabaseClient";

const run = async (query) => { const { data, error } = await query; if (error) throw new Error(error.message); return data; };

export const fetchTemplateGroups = (userId) => run(supabase.from("template_groups").select("id, name, created_at").eq("user_id", userId).order("created_at", { ascending: false }));

// Creates or changes a group and sets exactly which templates are in it.
export async function saveTemplateGroup(userId, group, name, ids, templates) {
  let id = group?.id;
  if (id) await run(supabase.from("template_groups").update({ name }).eq("id", id));
  else id = (await run(supabase.from("template_groups").insert({ user_id: userId, name }).select("id").single())).id;
  const out = templates.filter((t) => t.group_id === id && !ids.includes(t.id)).map((t) => t.id);
  if (out.length) await run(supabase.from("workout_templates").update({ group_id: null }).in("id", out));
  if (ids.length) await run(supabase.from("workout_templates").update({ group_id: id }).in("id", ids));
  return id;
}
export const deleteTemplateGroup = (id) => run(supabase.from("template_groups").delete().eq("id", id));

export const sendTemplates = (friendId, { group, template }) => run(supabase.rpc("send_templates", { p_friend: friendId, p_group: group?.id ?? null, p_template: template?.id ?? null }));
export const fetchTemplateShares = async () => (await run(supabase.rpc("get_template_shares"))) || [];
// Resolves to how many exercises were left out (the sender's own custom ones).
export const respondTemplateShare = (id, accept) => run(supabase.rpc("respond_template_share", { p_share: id, p_accept: accept }));

// Grouped templates first (newest group on top), the rest after, keeping
// the person's own order inside each.
export function orderByGroup(templates, groups) {
  const rank = (t) => { const i = groups.findIndex((g) => g.id === t.group_id); return i < 0 ? groups.length : i; };
  return templates.map((t, i) => ({ t, i })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i).map(({ t }) => t);
}
// The heading to show above row i of an ordered list, or null.
export function headingAt(list, groups, i) {
  const nameOf = (t) => groups.find((g) => g.id === t?.group_id)?.name || null;
  if (i > 0 && list[i].group_id === list[i - 1].group_id) return null;
  return nameOf(list[i]) || (i > 0 ? "Other templates" : null);
}
