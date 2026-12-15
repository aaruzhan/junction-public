-- Junction / Public — migration 003: tighter rules for visitors.
-- Run once in the Supabase SQL editor (after 001 and 002). Safe to run again.
--
-- 1. Visitors can only delete their own marks. Before, they could also change other columns of
--    their own rows (for example created_at, which let them get around the rate limit).
-- 2. Banned visitors can no longer report marks or edit their profile (city and quote are public).

create or replace function is_banned() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from banned where user_id = auth.uid());
$$;
grant execute on function is_banned() to anon, authenticated;

create or replace function strokes_update_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- pg_trigger_depth() > 1: change made by our own auto-hide trigger, not by a visitor
  if not is_admin() and pg_trigger_depth() <= 1 then
    if (new.id, new.author, new.face, new.color, new.width, new.brush, new.points, new.hidden, new.created_at)
       is distinct from
       (old.id, old.author, old.face, old.color, old.width, old.brush, old.points, old.hidden, old.created_at)
       or (old.deleted and not new.deleted) then
      raise exception 'not allowed';
    end if;
  end if;
  return new;
end $$;

drop policy if exists reports_insert on reports;
create policy reports_insert on reports for insert
  with check (reporter = auth.uid() and not is_banned());

drop policy if exists people_write on people;
create policy people_write on people for all
  using (id = auth.uid())
  with check (id = auth.uid() and not is_banned());
