-- migration_085: recovery as a run type (app v1.40.0). Run after
-- migration_084. Safe to run more than once. Optional sessions, planned
-- time, heart rate caps and notes live inside program_weeks.sessions, so
-- they need nothing here.
alter table public.runs drop constraint if exists runs_run_type_check;
alter table public.runs add constraint runs_run_type_check
  check (run_type in ('easy', 'recovery', 'long', 'tempo', 'interval', 'strides', 'other'));
