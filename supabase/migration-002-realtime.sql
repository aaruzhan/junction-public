-- Junction / Public — migration 002: near real-time sharing + bans.
-- Run once in the Supabase SQL editor (after schema.sql). Safe to run again.

-- 1. Marks appear for others immediately (you can raise this again from the Moderate panel).
update app_config set delay_seconds = 0 where id = 1;

-- 2. Push new marks to everyone the moment they are saved (Supabase Realtime).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'strokes') then
    alter publication supabase_realtime add table strokes;
  end if;
end $$;

-- 3. Bans: an admin can remove everything one person drew and stop them drawing more.
create table if not exists banned (user_id uuid primary key, created_at timestamptz not null default now());
alter table banned enable row level security; -- no policies: only admins via the function below

create or replace function ban_author(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not allowed'; end if;
  insert into banned (user_id) values (target) on conflict do nothing;
  update strokes set hidden = true where author = target;
end $$;
grant execute on function ban_author(uuid) to authenticated;

-- banned people can no longer add marks (same error the app shows for the rate limit)
create or replace function strokes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; lim int;
begin
  new.author := auth.uid();
  new.created_at := now(); new.updated_at := now();
  new.hidden := false; new.deleted := false;
  if exists (select 1 from banned where user_id = auth.uid()) then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  select max_strokes_per_10min into lim from app_config where id = 1;
  select count(*) into n from strokes where author = auth.uid() and created_at > now() - interval '10 minutes';
  if n >= lim then raise exception 'rate limited' using errcode = 'P0001'; end if;
  return new;
end $$;

-- 4. With no review window, the read rule must include marks created this very second.
drop policy if exists strokes_read on strokes;
create policy strokes_read on strokes for select using (
  is_admin()
  or author = auth.uid() and not deleted
  or (not hidden and not deleted
      and created_at <= now() - make_interval(secs => (select delay_seconds from app_config where id = 1)))
);
