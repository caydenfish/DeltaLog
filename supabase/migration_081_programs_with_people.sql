-- migration_081: several programs at once, each with its own people
-- (app v1.36.0). Run after migration_080. Safe to run more than once.
--
-- program_members  who is in a program. The owner is always in it. Each
--                  person has their own week inside the program, so nobody
--                  edits anyone else's.
-- program_weeks    now keyed by person as well as program
-- shoes            brand, model, color and notes
--
-- Access: people in the same active program can read each other's weeks,
-- check-offs, runs, zones and finished lifts. Joining is always by invite.
-- Replaces the single training partner from migration_080; existing
-- partners and invites are carried over at the end.

alter table public.shoes
  add column if not exists brand text,
  add column if not exists model text,
  add column if not exists color text,
  add column if not exists notes text not null default '';
create or replace view public.shoe_mileage with (security_invoker = true) as
  select s.id, s.user_id, s.name, s.retire_at_mi, s.retired_at, s.created_at,
         s.starting_mi + coalesce(sum(r.distance_mi), 0) as total_mi,
         s.starting_mi, s.brand, s.model, s.color, s.notes
  from public.shoes s left join public.runs r on r.shoe_id = s.id
  group by s.id;

drop index if exists public.programs_one_active_week; -- more than one is fine now

-- ── Members ─────────────────────────────────────────────────────────
create table if not exists public.program_members (
  program_id uuid not null references public.programs(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'invited' check (status in ('invited', 'active')),
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (program_id, user_id)
);
create index if not exists program_members_user on public.program_members (user_id, status);
alter table public.program_members enable row level security;

create or replace function public.add_program_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'week' then
    insert into program_members (program_id, user_id, status, joined_at)
      values (new.id, new.user_id, 'active', new.created_at) on conflict do nothing;
  end if;
  return new;
end $$;
drop trigger if exists programs_add_owner on public.programs;
create trigger programs_add_owner after insert on public.programs
  for each row execute function public.add_program_owner();
insert into public.program_members (program_id, user_id, status, joined_at)
  select id, user_id, 'active', created_at from public.programs where kind = 'week'
  on conflict do nothing;

-- ── Weeks per person ────────────────────────────────────────────────
alter table public.program_weeks add column if not exists user_id uuid references auth.users(id) on delete cascade;
update public.program_weeks w set user_id = p.user_id from public.programs p where p.id = w.program_id and w.user_id is null;
alter table public.program_weeks alter column user_id set not null, alter column user_id set default auth.uid();
alter table public.program_weeks drop constraint if exists program_weeks_pkey;
alter table public.program_weeks add constraint program_weeks_pkey primary key (program_id, user_id, starts_on);

-- ── Who can see whom ────────────────────────────────────────────────
create or replace function public.in_program(p_program uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from program_members where program_id = p_program and user_id = auth.uid() and status = 'active');
$$;
create or replace function public.shares_program(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from program_members me
    join program_members them using (program_id)
    join programs p on p.id = me.program_id
    where me.user_id = auth.uid() and me.status = 'active'
      and them.user_id = p_user and them.status = 'active'
      and p.kind = 'week' and p.status = 'active');
$$;

drop policy if exists programs_partner_read on public.programs;
drop policy if exists programs_member_read on public.programs;
create policy programs_member_read on public.programs for select to authenticated using (public.in_program(id));

drop policy if exists program_members_read on public.program_members;
create policy program_members_read on public.program_members for select to authenticated
  using (user_id = auth.uid() or public.in_program(program_id));
revoke all on public.program_members from anon, authenticated;
grant select on public.program_members to authenticated; -- changes go through the functions below

drop policy if exists program_weeks_own on public.program_weeks;
create policy program_weeks_own on public.program_weeks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.in_program(program_id));
drop policy if exists program_weeks_partner_read on public.program_weeks;
drop policy if exists program_weeks_member_read on public.program_weeks;
create policy program_weeks_member_read on public.program_weeks for select to authenticated using (public.in_program(program_id));

drop policy if exists program_checks_partner_read on public.program_checks;
create policy program_checks_partner_read on public.program_checks for select to authenticated using (public.shares_program(user_id));
drop policy if exists runs_partner_read on public.runs;
create policy runs_partner_read on public.runs for select to authenticated using (public.shares_program(user_id));
drop policy if exists run_settings_partner_read on public.run_settings;
create policy run_settings_partner_read on public.run_settings for select to authenticated using (public.shares_program(user_id));

-- ── Functions ───────────────────────────────────────────────────────
create or replace function public.invite_to_program(p_program uuid, p_friend uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from programs where id = p_program and user_id = auth.uid() and kind = 'week' and status = 'active') then
    raise exception 'Only the person who made this program can add people'; end if;
  if not are_friends(auth.uid(), p_friend) then raise exception 'You can only add friends'; end if;
  if (select count(*) from program_members where program_id = p_program) >= 8 then raise exception 'Programs are limited to 8 people'; end if;
  insert into program_members (program_id, user_id) values (p_program, p_friend) on conflict do nothing;
end $$;

-- Accepting starts you with a copy of the owner's current week, which is
-- then yours to change.
create or replace function public.respond_program_invite(p_program uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not p_accept then
    delete from program_members where program_id = p_program and user_id = auth.uid() and status = 'invited';
    return;
  end if;
  update program_members m set status = 'active', joined_at = now()
    from programs p
    where m.program_id = p_program and m.user_id = auth.uid() and m.status = 'invited'
      and p.id = m.program_id and p.status = 'active';
  if not found then raise exception 'That invite is no longer open'; end if;
  insert into program_weeks (program_id, user_id, starts_on, sessions)
    select w.program_id, auth.uid(), w.starts_on, w.sessions
    from program_weeks w join programs p on p.id = w.program_id and p.user_id = w.user_id
    where w.program_id = p_program order by w.starts_on desc limit 1
    on conflict do nothing;
end $$;

-- Leave a program, or (owner only) take someone out or cancel an invite.
-- Runs, lifts and check-offs stay with their owner.
create or replace function public.remove_from_program(p_program uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare owner_id uuid;
begin
  select user_id into owner_id from programs where id = p_program;
  if p_user = owner_id then raise exception 'End the program instead'; end if;
  if auth.uid() is null or auth.uid() not in (p_user, owner_id) then raise exception 'Only the person who made this program can remove people'; end if;
  delete from program_members where program_id = p_program and user_id = p_user;
  delete from program_weeks where program_id = p_program and user_id = p_user;
end $$;

-- Every active program you're in or invited to, one row per person in it.
create or replace function public.get_my_programs()
returns table (program_id uuid, name text, goal_date date, owner_id uuid, created_at timestamptz,
  user_id uuid, handle text, first_name text, last_initial text, status text, joined_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.goal_date, p.user_id, p.created_at,
         m.user_id, f.handle, f.first_name, left(coalesce(f.last_name, ''), 1), m.status, m.joined_at
  from program_members me
  join programs p on p.id = me.program_id and p.kind = 'week' and p.status = 'active'
  join program_members m on m.program_id = p.id
  join profiles f on f.id = m.user_id
  where me.user_id = auth.uid()
  order by p.created_at, m.joined_at nulls last;
$$;

create or replace function public.program_lift_summary(p_from timestamptz)
returns table (workout_id uuid, user_id uuid, started_at timestamptz, completed_at timestamptz, hard_sets int, exercises jsonb)
language sql stable security definer set search_path = public as $$
  select w.id, w.user_id, w.started_at, w.completed_at, coalesce(sum(x.hard), 0)::int,
         coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'muscle_group', x.muscle_group, 'hard_sets', x.hard, 'top_set', x.top) order by x.position)
           filter (where x.name is not null), '[]')
  from workouts w
  left join lateral (
    select e.name, e.muscle_group, we.position,
           count(*) filter (where s.rir <= 4)::int as hard,
           (array_agg(jsonb_build_object('weight_lb', s.weight, 'reps', s.reps, 'rir', s.rir) order by s.weight desc, s.reps desc))[1] as top
    from workout_exercises we
    join exercises e on e.id = we.exercise_id
    join sets s on s.workout_exercise_id = we.id and not s.is_warmup
    where we.workout_id = w.id
    group by we.id, e.id
  ) x on true
  where w.completed_at >= p_from
    and w.user_id in (
      select auth.uid()
      union
      select them.user_id from program_members me
      join program_members them using (program_id)
      join programs p on p.id = me.program_id
      where me.user_id = auth.uid() and me.status = 'active' and them.status = 'active'
        and p.kind = 'week' and p.status = 'active')
  group by w.id;
$$;

-- Unfriending takes each of you out of programs the other one made.
create or replace function public.friendship_ended()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select m.program_id, m.user_id from program_members m join programs p on p.id = m.program_id
    where (p.user_id = old.requester_id and m.user_id = old.addressee_id)
       or (p.user_id = old.addressee_id and m.user_id = old.requester_id)
  loop
    delete from program_members where program_id = r.program_id and user_id = r.user_id;
    delete from program_weeks where program_id = r.program_id and user_id = r.user_id;
  end loop;
  return old;
end $$;
drop trigger if exists friendships_leave_programs on public.friendships;
create trigger friendships_leave_programs after delete on public.friendships
  for each row execute function public.friendship_ended();

revoke execute on function public.in_program(uuid), public.shares_program(uuid), public.invite_to_program(uuid, uuid),
  public.respond_program_invite(uuid, boolean), public.remove_from_program(uuid, uuid), public.get_my_programs(),
  public.program_lift_summary(timestamptz), public.add_program_owner(), public.friendship_ended() from public, anon;
grant execute on function public.in_program(uuid), public.shares_program(uuid), public.invite_to_program(uuid, uuid),
  public.respond_program_invite(uuid, boolean), public.remove_from_program(uuid, uuid), public.get_my_programs(),
  public.program_lift_summary(timestamptz) to authenticated;

-- ── Carry over training partners from migration_080 ─────────────────
-- Partners each had their own program. The one who sent the invite keeps
-- theirs as the shared program; the other person joins it and keeps their
-- own week, history included. program_partners and its functions stay so
-- phones on the old version don't break before they update.
do $$
declare r record; theirs uuid; mine uuid; host uuid; guest uuid; guest_program uuid;
begin
  for r in select x.* from program_partners x where are_friends(x.requester_id, x.addressee_id) loop
    select id into mine from programs where user_id = r.requester_id and kind = 'week' and status = 'active' order by created_at limit 1;
    select id into theirs from programs where user_id = r.addressee_id and kind = 'week' and status = 'active' order by created_at limit 1;
    if r.status = 'pending' then
      if mine is not null then
        insert into program_members (program_id, user_id) values (mine, r.addressee_id) on conflict do nothing;
      end if;
      continue;
    end if;
    host := coalesce(mine, theirs);
    if host is null then continue; end if;
    guest := case when mine is not null then r.addressee_id else r.requester_id end;
    guest_program := case when mine is not null then theirs end;
    insert into program_members (program_id, user_id, status, joined_at)
      values (host, guest, 'active', coalesce((select created_at from programs where id = guest_program), now())) on conflict do nothing;
    insert into program_weeks (program_id, user_id, starts_on, sessions)
      select host, guest, w.starts_on, w.sessions from program_weeks w where w.program_id = guest_program and w.user_id = guest
      on conflict do nothing;
    if guest_program is null then
      insert into program_weeks (program_id, user_id, starts_on, sessions)
        select host, guest, w.starts_on, w.sessions from program_weeks w where w.program_id = host order by w.starts_on desc limit 1
        on conflict do nothing;
    else
      update programs set status = 'completed', ended_at = now() where id = guest_program;
    end if;
  end loop;
  delete from program_partners;
end $$;
