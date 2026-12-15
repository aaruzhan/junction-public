-- Junction / Public — migration 004: ready for many visitors, and more private.
-- Run once in the Supabase SQL editor (after 001–003). Safe to run again.
--
-- 1. Logged-out readers (the cached snapshot at /api/snapshot) may read public marks. The row-level
--    security rules decide what "public" means, exactly as for visitors.
-- 2. The list of removed marks can be read in small pieces ("removed since …") instead of in full.
-- 3. Profiles (city, quote) are no longer linked to anyone's ID or marks in public. Banned visitors'
--    quotes are not shown.
-- 4. Visitors can delete everything they made: marks, reports and profile.

-- ---------- 1. public reads without signing in ----------
grant select on strokes to anon;
grant select on app_config to anon;

-- ---------- 2. removed marks, readable incrementally ----------
drop view if exists removed_strokes;
create view removed_strokes with (security_invoker = false) as
  select author, id, updated_at from strokes where hidden or deleted;
grant select on removed_strokes to anon, authenticated;
create index if not exists strokes_removed_updated on strokes (updated_at) where hidden or deleted;

-- ---------- 3. profiles ----------
-- Only you (and admins) can read your own profile row with its ID.
drop policy if exists people_read on people;
create policy people_read on people for select using (id = auth.uid() or is_admin());

-- Public view: no IDs, newest first, without banned visitors.
drop view if exists people_public;
create view people_public with (security_invoker = false) as
  select city, quote, lang, created_at from people p
  where not exists (select 1 from banned b where b.user_id = p.id);
grant select on people_public to anon, authenticated;

-- Number of participants: everyone with a visible mark or a profile.
create or replace function participant_count() returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from (
    select author as id from strokes where not hidden and not deleted
    union
    select id from people
  ) x;
$$;
grant execute on function participant_count() to anon, authenticated;

-- ---------- 4. delete my data ----------
-- The marks stay as empty, deleted rows so that everyone's screens drop them; their drawing is erased.
create or replace function strokes_update_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('junction.purge', true) = 'on' then return new; end if; -- set only by delete_my_data()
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

create or replace function delete_my_data() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  perform set_config('junction.purge', 'on', true);
  update strokes set deleted = true, points = '{0,0}', color = '#000000'
    where author = auth.uid() and (not deleted or points <> '{0,0}');
  perform set_config('junction.purge', 'off', true);
  delete from reports where reporter = auth.uid();
  delete from people where id = auth.uid();
end $$;
grant execute on function delete_my_data() to authenticated;
