-- Junction / Public — Supabase schema for the public launch.
-- Run in the Supabase SQL editor. Then: Authentication → Providers → enable "Anonymous sign-ins".

create extension if not exists pgcrypto;

-- ---------- settings ----------
create table if not exists app_config (
  id int primary key default 1 check (id = 1),
  delay_seconds int not null default 120,      -- review window before marks go public
  auto_hide_reports int not null default 3,    -- reports needed to hide a mark automatically
  max_strokes_per_10min int not null default 60
);
insert into app_config (id) values (1) on conflict do nothing;

create table if not exists admins (user_id uuid primary key);

create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.uid());
$$;

-- ---------- marks ----------
create table if not exists strokes (
  id text not null check (length(id) between 4 and 40),
  author uuid not null default auth.uid(),
  face int not null check (face between 0 and 63),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  width real not null check (width between 0.5 and 40),
  brush int not null default 0 check (brush between 0 and 2),
  points int[] not null check (array_length(points, 1) between 2 and 800),
  hidden boolean not null default false,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (author, id)
);
create index if not exists strokes_updated on strokes (updated_at);

create or replace function strokes_touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists strokes_touch on strokes;
create trigger strokes_touch before update on strokes for each row execute function strokes_touch();

-- rate limit + force author/time on insert
create or replace function strokes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; lim int;
begin
  new.author := auth.uid();
  new.created_at := now(); new.updated_at := now();
  new.hidden := false; new.deleted := false;
  select max_strokes_per_10min into lim from app_config where id = 1;
  select count(*) into n from strokes where author = auth.uid() and created_at > now() - interval '10 minutes';
  if n >= lim then raise exception 'rate limited' using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists strokes_guard on strokes;
create trigger strokes_guard before insert on strokes for each row execute function strokes_guard();

-- authors may only flip their own "deleted" flag; only admins change "hidden"
create or replace function strokes_update_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- pg_trigger_depth() > 1: change made by our own auto-hide trigger, not by a visitor
  if not is_admin() and pg_trigger_depth() <= 1 then
    if new.hidden is distinct from old.hidden or new.points is distinct from old.points
       or new.face is distinct from old.face or new.color is distinct from old.color then
      raise exception 'not allowed';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists strokes_update_guard on strokes;
create trigger strokes_update_guard before update on strokes for each row execute function strokes_update_guard();

alter table strokes enable row level security;
drop policy if exists strokes_read on strokes;
create policy strokes_read on strokes for select using (
  is_admin()
  or author = auth.uid() and not deleted
  or (not hidden and not deleted
      and created_at < now() - make_interval(secs => (select delay_seconds from app_config where id = 1)))
);
drop policy if exists strokes_insert on strokes;
create policy strokes_insert on strokes for insert with check (auth.uid() is not null);
drop policy if exists strokes_update on strokes;
create policy strokes_update on strokes for update using (is_admin() or author = auth.uid());

-- authors remove their own marks (soft delete) through this function
create or replace function delete_my_stroke(stroke_id text) returns void
language sql security definer set search_path = public as $$
  update strokes set deleted = true where author = auth.uid() and id = stroke_id;
$$;
grant execute on function delete_my_stroke(text) to authenticated;

-- public list of removed marks (ids only), so viewers drop them from their walls
create or replace view removed_strokes with (security_invoker = false) as
  select author, id from strokes where hidden or deleted;
grant select on removed_strokes to anon, authenticated;

-- ---------- reports ----------
create table if not exists reports (
  stroke_author uuid not null,
  stroke_id text not null,
  reporter uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (stroke_author, stroke_id, reporter)
);
alter table reports enable row level security;
drop policy if exists reports_insert on reports;
create policy reports_insert on reports for insert with check (reporter = auth.uid());
drop policy if exists reports_read on reports;
create policy reports_read on reports for select using (reporter = auth.uid() or is_admin());

create or replace function reports_autohide() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; lim int;
begin
  select auto_hide_reports into lim from app_config where id = 1;
  select count(*) into n from reports where stroke_author = new.stroke_author and stroke_id = new.stroke_id;
  if n >= lim then
    update strokes set hidden = true where author = new.stroke_author and id = new.stroke_id;
  end if;
  return new;
end $$;
drop trigger if exists reports_autohide on reports;
create trigger reports_autohide after insert on reports for each row execute function reports_autohide();

create or replace view report_counts with (security_invoker = true) as
  select stroke_author, stroke_id, count(*)::int as n from reports group by 1, 2;

-- ---------- participants ----------
create table if not exists people (
  id uuid primary key default auth.uid(),
  city text check (length(city) <= 60),
  quote text check (length(quote) <= 280),
  lang text check (length(lang) <= 5),
  created_at timestamptz not null default now()
);
alter table people enable row level security;
drop policy if exists people_write on people;
create policy people_write on people for all using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists people_read on people;
create policy people_read on people for select using (true);
create or replace view people_public with (security_invoker = true) as
  select id, city, quote, lang, created_at from people;

-- ---------- config access ----------
alter table app_config enable row level security;
drop policy if exists config_read on app_config;
create policy config_read on app_config for select using (true);
drop policy if exists config_write on app_config;
create policy config_write on app_config for update using (is_admin());

alter table admins enable row level security; -- no policies: only the SQL editor / service role can add admins

grant usage on schema public to anon, authenticated;
grant select, insert, update on strokes, reports, people to authenticated;
grant select on app_config, people_public, report_counts to anon, authenticated;
grant update on app_config to authenticated;

-- To make yourself an admin: open the site once, copy "your id" from the Stats panel, then run
--   insert into admins values ('<your-id>');
