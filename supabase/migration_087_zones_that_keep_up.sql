-- migration_087: heart rate zones that keep up (app v1.44.0).
-- Run after migration_086. Safe to run more than once.
--
-- run_settings gains when the zones were set and the 30-minute test they
-- came from. zone_history keeps every set of zones with the day it started,
-- so a run is always judged by the zones of its own day. The table is
-- filled by a trigger; the app only reads it.

alter table public.run_settings
  add column if not exists zones_set_on date,
  add column if not exists threshold_hr smallint check (threshold_hr between 80 and 230),
  add column if not exists test_miles numeric(5,2) check (test_miles > 0 and test_miles < 20);

create table if not exists public.zone_history (
  user_id uuid not null references auth.users(id) on delete cascade,
  starts_on date not null,
  hr_zones jsonb not null,
  easy_zone smallint not null,
  threshold_hr smallint,
  primary key (user_id, starts_on)
);
alter table public.zone_history enable row level security;
drop policy if exists zone_history_read on public.zone_history;
create policy zone_history_read on public.zone_history for select to authenticated
  using (user_id = auth.uid() or public.shares_program(user_id));
revoke all on public.zone_history from anon, authenticated;
grant select on public.zone_history to authenticated;

-- A second save on the same day replaces the first (fixing a typo). An app
-- that hasn't updated yet doesn't send zones_set_on, so today is used.
create or replace function public.keep_zone_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  changed boolean := tg_op = 'INSERT' or new.hr_zones is distinct from old.hr_zones or new.easy_zone is distinct from old.easy_zone;
begin
  if not changed or jsonb_array_length(new.hr_zones) = 0 then return new; end if;
  if new.zones_set_on is null or (tg_op = 'UPDATE' and new.zones_set_on is not distinct from old.zones_set_on and new.zones_set_on < current_date - 1) then
    new.zones_set_on := current_date;
  end if;
  insert into zone_history (user_id, starts_on, hr_zones, easy_zone, threshold_hr)
    values (new.user_id, new.zones_set_on, new.hr_zones, new.easy_zone, new.threshold_hr)
    on conflict (user_id, starts_on) do update
      set hr_zones = excluded.hr_zones, easy_zone = excluded.easy_zone, threshold_hr = excluded.threshold_hr;
  return new;
end $$;
revoke all on function public.keep_zone_history() from public, anon, authenticated;
drop trigger if exists keep_zone_history on public.run_settings;
create trigger keep_zone_history before insert or update on public.run_settings
  for each row execute function public.keep_zone_history();

-- Zones already entered.
update public.run_settings set zones_set_on = updated_at::date where zones_set_on is null and jsonb_array_length(hr_zones) > 0;
insert into public.zone_history (user_id, starts_on, hr_zones, easy_zone)
  select user_id, zones_set_on, hr_zones, easy_zone from public.run_settings
  where jsonb_array_length(hr_zones) > 0 on conflict do nothing;
