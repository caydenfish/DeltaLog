-- migration_089: race as a run type (app v1.46.0). Run after
-- migration_088. Safe to run more than once. Lead-in days before a plan
-- live inside program_weeks.sessions, so they need nothing here.
--
-- runs.race_info  optional: {effort: all_out|held_back, course:
--                 flat|hilly|downhill, weather: cool|warm|hot, half_sec,
--                 goal_sec}
alter table public.runs drop constraint if exists runs_run_type_check;
alter table public.runs add constraint runs_run_type_check
  check (run_type in ('easy', 'recovery', 'long', 'tempo', 'interval', 'strides', 'race', 'other'));
alter table public.runs add column if not exists race_info jsonb;
alter table public.runs drop constraint if exists runs_race_info_check;
alter table public.runs add constraint runs_race_info_check
  check (race_info is null or (jsonb_typeof(race_info) = 'object' and length(race_info::text) < 500));

-- Runs already logged with a race name.
update public.runs set run_type = 'race' where race_name is not null and run_type <> 'race';
