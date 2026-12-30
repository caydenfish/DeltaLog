-- migration_082: track surface and importing past runs (app v1.37.0).
-- Run after migration_081. Safe to run more than once.
--
-- source, source_id  where an imported run came from. The unique key means
--                    importing the same file twice can't add it twice; runs
--                    logged by hand have neither and are unaffected.
-- import_id          one id per import, so an import can be undone
-- run_type 'other'   an imported run whose type isn't known yet
-- relative_effort is no longer used by the app; existing values are kept.

alter table public.runs
  add column if not exists source text,
  add column if not exists source_id text,
  add column if not exists import_id uuid;
alter table public.runs drop constraint if exists runs_surface_check;
alter table public.runs add constraint runs_surface_check check (surface in ('pavement', 'treadmill', 'track', 'trail'));
alter table public.runs drop constraint if exists runs_run_type_check;
alter table public.runs add constraint runs_run_type_check check (run_type in ('easy', 'long', 'tempo', 'interval', 'strides', 'other'));
alter table public.runs drop constraint if exists runs_source_once;
alter table public.runs add constraint runs_source_once unique (user_id, source, source_id);
create index if not exists runs_import on public.runs (import_id) where import_id is not null;
