-- migration_080: running, and Program as a week you write yourself
-- (app v1.35.0)
--
-- programs          reused. New rows have kind = 'week'; rows from the old
--                   generator stay as they are (kind = 'generated').
-- program_weeks     the repeating week. Saving an edit writes the version
--                   that starts that Monday, so past weeks keep their plan.
-- program_checks    sessions ticked off by hand
-- runs, shoes       each person's own running log, with or without a program
-- run_settings      heart rate zones
-- program_partners  one optional training partner, chosen from friends
--
-- Access: you write only your own rows. An accepted partner who is still
-- a friend can read your week, check-offs and runs. workouts and sets
-- stay owner-only; a partner sees finished lifts only through
-- program_lift_summary(). Needs migration_076. Safe to run more than once,
-- and safe if you already ran the first draft of this file (v1.34.0).

-- ── programs ────────────────────────────────────────────────────────
alter table public.programs
  add column if not exists kind text not null default 'generated' check (kind in ('generated', 'week')),
  add column if not exists name text,
  add column if not exists goal_date date;
alter table public.programs
  alter column training_focus drop not null,
  alter column experience_level drop not null,
  alter column duration_weeks drop not null,
  alter column days_per_week drop not null;
create unique index if not exists programs_one_active_week
  on public.programs (user_id) where kind = 'week' and status = 'active';
-- Without the cascade, deleting an account fails for anyone with a program.
alter table public.programs drop column if exists easy_hr_max; -- draft only, see run_settings
alter table public.programs drop constraint if exists programs_user_id_fkey;
alter table public.programs add constraint programs_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete cascade;

-- ── The week ────────────────────────────────────────────────────────
create table if not exists public.program_weeks (
  program_id uuid not null references public.programs(id) on delete cascade,
  starts_on date not null check (extract(isodow from starts_on) = 1),
  -- [{id, dow 1-7, kind lift|run|other, name, template_id, focus[], run_type, distance_mi}]
  sessions jsonb not null default '[]'
    check (jsonb_typeof(sessions) = 'array' and jsonb_array_length(sessions) <= 60),
  updated_at timestamptz not null default now(),
  primary key (program_id, starts_on)
);

create table if not exists public.program_checks (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null,
  session_id text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, date, session_id)
);

-- ── Shoes and runs ──────────────────────────────────────────────────
create table if not exists public.shoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  starting_mi numeric(6,1) not null default 0 check (starting_mi >= 0),
  retire_at_mi int not null default 400 check (retire_at_mi between 50 and 2000),
  retired_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  date date not null, -- local calendar day
  run_type text not null check (run_type in ('easy', 'long', 'tempo', 'interval', 'strides')),
  started_at timestamptz, -- lets the app work out before / after / apart from a lift
  surface text not null default 'pavement',
  distance_mi numeric(5,2) not null check (distance_mi > 0),
  duration_sec int not null check (duration_sec > 0),
  avg_pace_sec int generated always as (round(duration_sec / distance_mi)) stored, -- per mile
  avg_hr int check (avg_hr between 40 and 240),
  elevation_ft int check (elevation_ft >= 0),
  relative_effort int check (relative_effort >= 0),
  shoe_id uuid,
  notes text not null default '',
  created_at timestamptz not null default now(),
  -- Two-column key: a run can only use its own runner's shoe.
  foreign key (shoe_id, user_id) references public.shoes (id, user_id) on delete set null (shoe_id)
);
alter table public.runs add column if not exists started_at timestamptz;
alter table public.runs drop column if exists ordering_vs_lift; -- draft only, now worked out
alter table public.runs drop constraint if exists runs_surface_check;
alter table public.runs add constraint runs_surface_check check (surface in ('pavement', 'treadmill', 'trail'));
create index if not exists runs_user_date on public.runs (user_id, date desc);
create index if not exists runs_shoe on public.runs (shoe_id);

-- Shoe miles are always added up from runs, so edits can't leave them wrong.
create or replace view public.shoe_mileage with (security_invoker = true) as
  select s.id, s.user_id, s.name, s.retire_at_mi, s.retired_at, s.created_at,
         s.starting_mi + coalesce(sum(r.distance_mi), 0) as total_mi,
         s.starting_mi
  from public.shoes s left join public.runs r on r.shoe_id = s.id
  group by s.id;

-- Heart rate zones, typed in freely: [{low, high}] in bpm, lowest first.
-- easy_zone is the highest zone that still counts as easy (1 = the first).
create table if not exists public.run_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  hr_zones jsonb not null default '[]' check (jsonb_typeof(hr_zones) = 'array' and jsonb_array_length(hr_zones) <= 10),
  easy_zone smallint not null default 2 check (easy_zone between 1 and 10),
  updated_at timestamptz not null default now()
);

-- ── Training partner ────────────────────────────────────────────────
create table if not exists public.program_partners (
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'active')),
  created_at timestamptz not null default now(),
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
create index if not exists program_partners_addressee on public.program_partners (addressee_id);

-- Security definer so policies can use it. Unfriending ends sharing too.
create or replace function public.is_program_partner(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from program_partners
    where status = 'active'
      and ((requester_id = auth.uid() and addressee_id = p_user)
        or (addressee_id = auth.uid() and requester_id = p_user)))
    and are_friends(auth.uid(), p_user);
$$;

-- ── Row level security ──────────────────────────────────────────────
alter table public.program_weeks enable row level security;
alter table public.program_checks enable row level security;
alter table public.shoes enable row level security;
alter table public.runs enable row level security;
alter table public.run_settings enable row level security;
alter table public.program_partners enable row level security;

drop policy if exists programs_partner_read on public.programs;
create policy programs_partner_read on public.programs for select to authenticated
  using (kind = 'week' and public.is_program_partner(user_id));

drop policy if exists program_weeks_own on public.program_weeks;
create policy program_weeks_own on public.program_weeks for all to authenticated
  using (exists (select 1 from public.programs p where p.id = program_id and p.user_id = auth.uid()))
  with check (exists (select 1 from public.programs p where p.id = program_id and p.user_id = auth.uid()));
drop policy if exists program_weeks_partner_read on public.program_weeks;
create policy program_weeks_partner_read on public.program_weeks for select to authenticated
  using (exists (select 1 from public.programs p where p.id = program_id and public.is_program_partner(p.user_id)));

drop policy if exists program_checks_own on public.program_checks;
create policy program_checks_own on public.program_checks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists program_checks_partner_read on public.program_checks;
create policy program_checks_partner_read on public.program_checks for select to authenticated
  using (public.is_program_partner(user_id));

drop policy if exists runs_own on public.runs;
create policy runs_own on public.runs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists runs_partner_read on public.runs;
create policy runs_partner_read on public.runs for select to authenticated
  using (public.is_program_partner(user_id));

drop policy if exists run_settings_own on public.run_settings;
create policy run_settings_own on public.run_settings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists run_settings_partner_read on public.run_settings;
create policy run_settings_partner_read on public.run_settings for select to authenticated
  using (public.is_program_partner(user_id));

drop policy if exists shoes_own on public.shoes;
create policy shoes_own on public.shoes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists program_partners_select on public.program_partners;
create policy program_partners_select on public.program_partners for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));

revoke all on public.program_weeks, public.program_checks, public.shoes, public.runs, public.run_settings,
  public.program_partners, public.shoe_mileage from anon;
grant select, insert, update, delete on public.program_weeks, public.program_checks, public.shoes, public.runs, public.run_settings to authenticated;
-- Inviting, accepting and leaving go through the functions below.
revoke all on public.program_partners, public.shoe_mileage from authenticated;
grant select on public.program_partners, public.shoe_mileage to authenticated;

-- ── Functions ───────────────────────────────────────────────────────
create or replace function public.has_active_program_partner(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from program_partners
    where status = 'active' and p_user in (requester_id, addressee_id)
      and are_friends(requester_id, addressee_id));
$$;

create or replace function public.invite_program_partner(p_friend uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not are_friends(auth.uid(), p_friend) then raise exception 'You can only train with a friend'; end if;
  if has_active_program_partner(auth.uid()) then raise exception 'You already have a training partner'; end if;
  if exists (select 1 from program_partners where requester_id = p_friend and addressee_id = auth.uid()) then
    raise exception 'They already invited you. Accept their invite instead'; end if;
  -- One invite out at a time; also clears a leftover row from an old friendship.
  delete from program_partners where requester_id = auth.uid();
  insert into program_partners (requester_id, addressee_id) values (auth.uid(), p_friend);
end $$;

create or replace function public.accept_program_partner(p_from uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not are_friends(auth.uid(), p_from) then raise exception 'That invite is no longer open'; end if;
  if has_active_program_partner(auth.uid()) then raise exception 'You already have a training partner'; end if;
  if has_active_program_partner(p_from) then raise exception 'They already have a training partner'; end if;
  update program_partners set status = 'active'
    where requester_id = p_from and addressee_id = auth.uid() and status = 'pending';
  if not found then raise exception 'That invite is no longer open'; end if;
  delete from program_partners where requester_id = auth.uid();
end $$;

-- Cancels an invite, declines one, or stops sharing.
create or replace function public.end_program_partner(p_other uuid)
returns void language sql security definer set search_path = public as $$
  delete from program_partners
    where (requester_id = auth.uid() and addressee_id = p_other)
       or (addressee_id = auth.uid() and requester_id = p_other);
$$;

create or replace function public.get_program_partners()
returns table (user_id uuid, handle text, first_name text, last_initial text, status text, direction text)
language sql stable security definer set search_path = public as $$
  select p.id, p.handle, p.first_name, left(coalesce(p.last_name, ''), 1), x.status,
         case when x.requester_id = auth.uid() then 'outgoing' else 'incoming' end
  from program_partners x
  join profiles p on p.id = case when x.requester_id = auth.uid() then x.addressee_id else x.requester_id end
  where auth.uid() in (x.requester_id, x.addressee_id)
    and are_friends(x.requester_id, x.addressee_id);
$$;

-- Finished lifts for the caller and their partner. Hard sets = working
-- sets at RIR 0-4, as in lib/volume.js. Never returns session notes or
-- body weight.
drop function if exists public.program_lift_summary(timestamptz); -- its columns changed since the draft
create function public.program_lift_summary(p_from timestamptz)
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
    and (w.user_id = auth.uid() or w.user_id in (
      select case when requester_id = auth.uid() then addressee_id else requester_id end
      from program_partners
      where status = 'active' and auth.uid() in (requester_id, addressee_id) and are_friends(requester_id, addressee_id)))
  group by w.id;
$$;

revoke execute on function public.is_program_partner(uuid), public.has_active_program_partner(uuid),
  public.invite_program_partner(uuid), public.accept_program_partner(uuid), public.end_program_partner(uuid),
  public.get_program_partners(), public.program_lift_summary(timestamptz) from public, anon, authenticated;
grant execute on function public.is_program_partner(uuid), public.invite_program_partner(uuid),
  public.accept_program_partner(uuid), public.end_program_partner(uuid),
  public.get_program_partners(), public.program_lift_summary(timestamptz) to authenticated;
