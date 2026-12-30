-- migration_086: shoe nicknames are optional, retired or sold with a date
-- and a reason, and races (app v1.41.0). Run after migration_085. Safe to
-- run more than once.
--
-- shoes.name          now an optional nickname; brand and model lead
-- shoes.retired_as    'retired' or 'sold'; retired_at is when, for both
-- runs.race_name      set when a logged run was a race; it shows up under
--                     the shoes worn for it by itself
-- shoe_races          races added to a pair by hand, usually from before
--                     the app. They never add miles.

alter table public.shoes
  alter column name drop not null,
  add column if not exists retired_as text not null default 'retired',
  add column if not exists retired_reason text;
alter table public.shoes drop constraint if exists shoes_retired_as_check;
alter table public.shoes add constraint shoes_retired_as_check check (retired_as in ('retired', 'sold'));

create or replace view public.shoe_mileage with (security_invoker = true) as
  select s.id, s.user_id, s.name, s.retire_at_mi, s.retired_at, s.created_at,
         s.starting_mi + coalesce(sum(r.distance_mi), 0) as total_mi,
         s.starting_mi, s.brand, s.model, s.color, s.notes, s.default_for, s.in_rotation, s.retired_as, s.retired_reason
  from public.shoes s left join public.runs r on r.shoe_id = s.id
  group by s.id;

alter table public.runs add column if not exists race_name text;

create table if not exists public.shoe_races (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  shoe_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 60),
  date date not null,
  distance_mi numeric(5,2) check (distance_mi > 0),
  duration_sec int not null check (duration_sec > 0),
  created_at timestamptz not null default now(),
  -- Two-column key: a race can only go on its own runner's shoes.
  foreign key (shoe_id, user_id) references public.shoes (id, user_id) on delete cascade
);
create index if not exists shoe_races_shoe on public.shoe_races (shoe_id);
alter table public.shoe_races enable row level security;
drop policy if exists shoe_races_own on public.shoe_races;
create policy shoe_races_own on public.shoe_races for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.shoe_races from anon;
grant select, insert, update, delete on public.shoe_races to authenticated;
