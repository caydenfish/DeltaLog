-- migration_084: one shared plan per program, template groups, sending
-- templates to a friend, and shoes in or out of rotation (app v1.39.0).
-- Run after migration_083. Safe to run more than once.
--
-- program_members.own_plan  false (the default): this person follows the
--                    program's shared plan, which is the owner's rows in
--                    program_weeks. true: they have a separate plan.
--                    Everyone follows the shared plan to start with; any
--                    rows people already had are kept, just not used.
-- template_groups    a named set of templates, e.g. one training cycle
-- template_shares    a copy of some templates waiting for a friend to add
--
-- Plans are now written only through save_program_plan, in one step, so
-- nobody can half-save a plan someone else is following.

-- ── Shoes ───────────────────────────────────────────────────────────
alter table public.shoes add column if not exists in_rotation boolean not null default true;
create or replace view public.shoe_mileage with (security_invoker = true) as
  select s.id, s.user_id, s.name, s.retire_at_mi, s.retired_at, s.created_at,
         s.starting_mi + coalesce(sum(r.distance_mi), 0) as total_mi,
         s.starting_mi, s.brand, s.model, s.color, s.notes, s.default_for, s.in_rotation
  from public.shoes s left join public.runs r on r.shoe_id = s.id
  group by s.id;

-- ── Shared plans ────────────────────────────────────────────────────
alter table public.program_members add column if not exists own_plan boolean not null default false;

drop function if exists public.get_my_programs();
create function public.get_my_programs()
returns table (program_id uuid, name text, goal_date date, owner_id uuid, created_at timestamptz,
  user_id uuid, handle text, first_name text, last_initial text, status text, joined_at timestamptz, own_plan boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.goal_date, p.user_id, p.created_at,
         m.user_id, f.handle, f.first_name, left(coalesce(f.last_name, ''), 1), m.status, m.joined_at, m.own_plan
  from program_members me
  join programs p on p.id = me.program_id and p.kind = 'week' and p.status = 'active'
  join program_members m on m.program_id = p.id
  join profiles f on f.id = m.user_id
  where me.user_id = auth.uid()
  order by p.created_at, m.joined_at nulls last;
$$;

-- Joining is now just joining: you follow the shared plan.
create or replace function public.respond_program_invite(p_program uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not p_accept then
    delete from program_members where program_id = p_program and user_id = auth.uid() and status = 'invited';
    return;
  end if;
  update program_members m set status = 'active', joined_at = now(), own_plan = false
    from programs p
    where m.program_id = p_program and m.user_id = auth.uid() and m.status = 'invited'
      and p.id = m.program_id and p.status = 'active';
  if not found then raise exception 'That invite is no longer open'; end if;
end $$;

-- Saves a plan (and makes the program when p_program is null). Followers
-- write the shared plan, name and date; someone with a separate plan
-- writes only theirs. p_seen is the newest change the editor had loaded,
-- so two people editing at once can't silently undo each other.
create or replace function public.save_program_plan(p_program uuid, p_name text, p_goal date, p_weeks jsonb, p_seen timestamptz default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); target uuid; owner uuid; separate boolean := false; id uuid := p_program;
begin
  if me is null then raise exception 'Sign in first'; end if;
  if jsonb_typeof(p_weeks) <> 'array' or jsonb_array_length(p_weeks) not between 1 and 78 then raise exception 'A plan needs 1 to 78 weeks'; end if;
  if id is null then
    insert into programs (user_id, kind, name, goal_date) values (me, 'week', p_name, p_goal) returning programs.id into id;
    target := me;
  else
    select p.user_id into owner from programs p where p.id = p_program and p.kind = 'week' and p.status = 'active' for update;
    select m.own_plan and me <> owner into separate from program_members m where m.program_id = p_program and m.user_id = me and m.status = 'active';
    if owner is null or separate is null then raise exception 'You''re not in this program any more'; end if;
    target := case when separate then me else owner end;
    if exists (select 1 from program_weeks w where w.program_id = p_program and w.user_id = target and w.updated_at > coalesce(p_seen, '-infinity')) then
      raise exception 'Someone changed this plan while you were editing. Close it and open it again to see their version.';
    end if;
    if not separate then update programs set name = p_name, goal_date = p_goal where programs.id = p_program; end if;
  end if;
  insert into program_weeks (program_id, user_id, starts_on, sessions, updated_at)
    select id, target, (w->>'starts_on')::date, w->'sessions', now() from jsonb_array_elements(p_weeks) w
    on conflict (program_id, user_id, starts_on) do update set sessions = excluded.sessions, updated_at = excluded.updated_at;
  delete from program_weeks w where w.program_id = id and w.user_id = target
    and w.starts_on > (select max((x->>'starts_on')::date) from jsonb_array_elements(p_weeks) x);
  return id;
end $$;

-- Splits off into a separate plan (starting as a copy of the shared one),
-- or goes back to following the shared one.
create or replace function public.set_own_plan(p_program uuid, p_own boolean)
returns void language plpgsql security definer set search_path = public as $$
declare owner uuid;
begin
  select user_id into owner from programs where id = p_program and kind = 'week' and status = 'active';
  if owner is null or owner = auth.uid() then raise exception 'The shared plan belongs to this program'; end if;
  update program_members set own_plan = p_own where program_id = p_program and user_id = auth.uid() and status = 'active';
  if not found then raise exception 'You''re not in this program any more'; end if;
  if p_own then
    delete from program_weeks where program_id = p_program and user_id = auth.uid();
    insert into program_weeks (program_id, user_id, starts_on, sessions)
      select program_id, auth.uid(), starts_on, sessions from program_weeks where program_id = p_program and user_id = owner;
  end if;
end $$;

-- Lifts in a plan point at someone's template. Everyone in the program can
-- read (never change) a template that is in its plan, as long as the
-- template belongs to someone in that same program.
create or replace function public.program_template_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select t.id
  from program_members me
  join programs p on p.id = me.program_id and p.kind = 'week' and p.status = 'active'
  join program_weeks w on w.program_id = p.id
  cross join lateral jsonb_array_elements(case when jsonb_typeof(w.sessions) = 'array' then w.sessions else '[]' end) s
  join workout_templates t on t.id::text = s->>'template_id'
  join program_members them on them.program_id = p.id and them.user_id = t.user_id and them.status = 'active'
  where me.user_id = auth.uid() and me.status = 'active' and jsonb_typeof(s) = 'object';
$$;
drop policy if exists workout_templates_program_read on public.workout_templates;
create policy workout_templates_program_read on public.workout_templates for select to authenticated
  using (id in (select public.program_template_ids()));
drop policy if exists template_exercises_program_read on public.template_exercises;
create policy template_exercises_program_read on public.template_exercises for select to authenticated
  using (template_id in (select public.program_template_ids()));

-- ── Template groups ─────────────────────────────────────────────────
create table if not exists public.template_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
alter table public.template_groups enable row level security;
drop policy if exists template_groups_own on public.template_groups;
create policy template_groups_own on public.template_groups for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.template_groups from anon;
grant select, insert, update, delete on public.template_groups to authenticated;

alter table public.workout_templates add column if not exists group_id uuid;
alter table public.workout_templates drop constraint if exists workout_templates_group_fk;
-- Two-column key: a template can only go in its own owner's group.
-- Deleting a group keeps its templates.
alter table public.workout_templates add constraint workout_templates_group_fk
  foreign key (group_id, user_id) references public.template_groups (id, user_id) on delete set null (group_id);

-- ── Sending templates to a friend ───────────────────────────────────
create table if not exists public.template_shares (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  group_name text, -- null when it's a single template
  templates jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists template_shares_to on public.template_shares (to_user);
alter table public.template_shares enable row level security; -- only the functions below touch it
revoke all on public.template_shares from anon, authenticated;

create or replace function public.send_templates(p_friend uuid, p_group uuid default null, p_template uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); gname text; body jsonb; sender text; label text;
begin
  if me is null or not are_friends(me, p_friend) then raise exception 'You can only send templates to friends'; end if;
  if (p_group is null) = (p_template is null) then raise exception 'Pick a template or a group'; end if;
  if p_group is not null then
    select name into gname from template_groups where id = p_group and user_id = me;
    if gname is null then raise exception 'That group is gone'; end if;
  end if;
  select jsonb_agg(jsonb_build_object('name', t.name, 'exercises', x.list) order by t.position, t.created_at) into body
  from workout_templates t
  cross join lateral (
    select coalesce(jsonb_agg(jsonb_build_object('exercise_id', e.exercise_id, 'planned_sets', e.planned_sets, 'planned_warmup_sets', e.planned_warmup_sets,
      'superset_group', e.superset_group, 'rep_scheme', e.rep_scheme) order by e.position), '[]') as list
    from template_exercises e where e.template_id = t.id
  ) x
  where t.user_id = me and not t.archived and (t.group_id = p_group or t.id = p_template);
  if body is null then raise exception 'There''s nothing in it to send'; end if;
  label := coalesce(gname, body->0->>'name');
  -- Sending again replaces the one they haven't opened yet.
  delete from template_shares s where s.from_user = me and s.to_user = p_friend
    and s.group_name is not distinct from gname and (gname is not null or s.templates->0->>'name' = label);
  if (select count(*) from template_shares s where s.from_user = me and s.to_user = p_friend) >= 20 then raise exception 'They have a lot from you waiting already'; end if;
  insert into template_shares (from_user, to_user, group_name, templates) values (me, p_friend, gname, body);
  select coalesce(nullif(trim(first_name), ''), 'A friend') into sender from profiles where id = me;
  insert into user_notifications (user_id, message)
    values (p_friend, coalesce(sender, 'A friend') || ' sent you ' || label || '. Open Templates under Lift to add it.');
end $$;

create or replace function public.get_template_shares()
returns table (id uuid, group_name text, templates jsonb, first_name text, last_initial text, handle text, user_id uuid)
language sql stable security definer set search_path = public as $$
  select s.id, s.group_name, s.templates, f.first_name, left(coalesce(f.last_name, ''), 1), f.handle, s.from_user
  from template_shares s left join profiles f on f.id = s.from_user
  where s.to_user = auth.uid() order by s.created_at;
$$;

-- Adds a copy to your templates. Someone else's custom exercises aren't
-- visible to you, so those are left out; returns how many were.
create or replace function public.respond_template_share(p_share uuid, p_accept boolean)
returns int language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); s template_shares; gid uuid; tid uuid; t jsonb; pos int; added int; skipped int := 0;
begin
  delete from template_shares x where x.id = p_share and x.to_user = me returning * into s;
  if s.id is null then raise exception 'That''s already been handled'; end if;
  if not p_accept then return 0; end if;
  if s.group_name is not null then insert into template_groups (user_id, name) values (me, s.group_name) returning id into gid; end if;
  select coalesce(max(position), -1) + 1 into pos from workout_templates where user_id = me;
  for t in select * from jsonb_array_elements(s.templates) loop
    insert into workout_templates (user_id, name, position, group_id) values (me, t->>'name', pos, gid) returning id into tid;
    pos := pos + 1;
    insert into template_exercises (template_id, exercise_id, position, planned_sets, planned_warmup_sets, superset_group, rep_scheme)
      select tid, e.id, x.n - 1, (x.r->>'planned_sets')::int, coalesce((x.r->>'planned_warmup_sets')::int, 0), (x.r->>'superset_group')::int,
             case when jsonb_typeof(x.r->'rep_scheme') = 'null' then null else x.r->'rep_scheme' end
      from jsonb_array_elements(t->'exercises') with ordinality x(r, n)
      join exercises e on e.id::text = x.r->>'exercise_id' and (e.created_by is null or e.created_by = me);
    get diagnostics added = row_count;
    skipped := skipped + jsonb_array_length(t->'exercises') - added;
  end loop;
  return skipped;
end $$;

revoke all on function public.get_my_programs(), public.save_program_plan(uuid, text, date, jsonb, timestamptz), public.set_own_plan(uuid, boolean),
  public.program_template_ids(), public.send_templates(uuid, uuid, uuid), public.get_template_shares(), public.respond_template_share(uuid, boolean) from public, anon;
grant execute on function public.get_my_programs(), public.save_program_plan(uuid, text, date, jsonb, timestamptz), public.set_own_plan(uuid, boolean),
  public.program_template_ids(), public.send_templates(uuid, uuid, uuid), public.get_template_shares(), public.respond_template_share(uuid, boolean) to authenticated;
