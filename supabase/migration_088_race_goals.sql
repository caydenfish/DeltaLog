-- migration_088: race goals and projected times (app v1.45.0).
-- Run after migration_087. Safe to run more than once.
--
-- race_goals    one goal time per person per program. Everyone in the
--               program can read them; you can only change your own.
-- zone_history  now also keeps how far each 30-minute test got, which is
--               what projections and their trend are worked out from.

create table if not exists public.race_goals (
  program_id uuid not null references public.programs(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  race_miles numeric(5,2) not null check (race_miles between 1 and 100),
  goal_sec integer check (goal_sec between 180 and 172800), -- null: no goal, just the distance
  updated_at timestamptz not null default now(),
  primary key (program_id, user_id)
);
alter table public.race_goals enable row level security;
drop policy if exists race_goals_read on public.race_goals;
create policy race_goals_read on public.race_goals for select to authenticated using (public.in_program(program_id));
drop policy if exists race_goals_own on public.race_goals;
create policy race_goals_own on public.race_goals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.in_program(program_id));
revoke all on public.race_goals from anon, authenticated;
grant select, insert, update, delete on public.race_goals to authenticated;

alter table public.zone_history add column if not exists test_miles numeric(5,2);
create or replace function public.keep_zone_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  changed boolean := tg_op = 'INSERT' or new.hr_zones is distinct from old.hr_zones or new.easy_zone is distinct from old.easy_zone
    or new.test_miles is distinct from old.test_miles or new.zones_set_on is distinct from old.zones_set_on;
begin
  if not changed or jsonb_array_length(new.hr_zones) = 0 then return new; end if;
  if new.zones_set_on is null or (tg_op = 'UPDATE' and new.zones_set_on is not distinct from old.zones_set_on and new.zones_set_on < current_date - 1) then
    new.zones_set_on := current_date;
  end if;
  -- Miles only belong to zones that came from a test.
  insert into zone_history (user_id, starts_on, hr_zones, easy_zone, threshold_hr, test_miles)
    values (new.user_id, new.zones_set_on, new.hr_zones, new.easy_zone, new.threshold_hr, case when new.threshold_hr is not null then new.test_miles end)
    on conflict (user_id, starts_on) do update
      set hr_zones = excluded.hr_zones, easy_zone = excluded.easy_zone, threshold_hr = excluded.threshold_hr, test_miles = excluded.test_miles;
  return new;
end $$;
revoke all on function public.keep_zone_history() from public, anon, authenticated;

-- A test already done.
update public.zone_history h set test_miles = s.test_miles from public.run_settings s
  where s.user_id = h.user_id and s.zones_set_on = h.starts_on and s.threshold_hr is not null and h.test_miles is null;
