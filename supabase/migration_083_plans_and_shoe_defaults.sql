-- migration_083: default shoes per run type, and joining a program copies
-- the whole plan (app v1.38.0). Run after migration_082. Safe to run more
-- than once.

-- A view pins the column types under it, so it goes first and comes back.
drop view if exists public.shoe_mileage;
alter table public.shoes
  add column if not exists default_for text[] not null default '{}',
  alter column starting_mi type numeric(7,2);
create or replace view public.shoe_mileage with (security_invoker = true) as
  select s.id, s.user_id, s.name, s.retire_at_mi, s.retired_at, s.created_at,
         s.starting_mi + coalesce(sum(r.distance_mi), 0) as total_mi,
         s.starting_mi, s.brand, s.model, s.color, s.notes, s.default_for
  from public.shoes s left join public.runs r on r.shoe_id = s.id
  group by s.id;
revoke all on public.shoe_mileage from anon, authenticated;
grant select on public.shoe_mileage to authenticated;

-- Programs can now have a different plan for each week. Accepting an
-- invite copies the owner's current week and every week after it. The 12
-- hours keep "current" right for people whose Sunday is already Monday UTC.
create or replace function public.respond_program_invite(p_program uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare this_monday date := date_trunc('week', now() at time zone 'utc' - interval '12 hours')::date;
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
    where w.program_id = p_program
      and w.starts_on >= coalesce((select max(c.starts_on) from program_weeks c
        where c.program_id = w.program_id and c.user_id = w.user_id and c.starts_on <= this_monday), '-infinity')
    on conflict do nothing;
end $$;
