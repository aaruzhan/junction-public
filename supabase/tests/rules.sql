-- Checks the row-level security rules as different visitors. Run after the migrations.
-- Stops with an error at the first failed check.
\set ON_ERROR_STOP on
\o /dev/null
\set u1 '11111111-1111-1111-1111-111111111111'
\set u2 '22222222-2222-2222-2222-222222222222'
\set u3 '33333333-3333-3333-3333-333333333333'
\set u4 '44444444-4444-4444-4444-444444444444'
\set adm 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'

insert into admins values (:'adm');

-- Run `stmt` as visitor `uid`; `expect_error` = true means it must be refused.
-- uid null = a logged-out reader (the anon role).
create or replace function pg_temp.as_user(uid uuid, stmt text, expect_error boolean default false) returns void
language plpgsql as $$
declare failed boolean := false; err text;
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  if uid is null then set local role anon; else set local role authenticated; end if;
  begin
    execute stmt;
  exception when others then failed := true; err := sqlerrm;
  end;
  reset role;
  if failed <> expect_error then
    raise exception 'CHECK FAILED (%): % [%]', case when expect_error then 'should be refused' else 'should work' end, stmt, err;
  end if;
end $$;

-- drawing
select pg_temp.as_user(:'u1', $$insert into strokes (id, face, color, width, brush, points) values ('mk01', 0, '#ff0000', 4, 0, '{1,2,3,4}')$$);
select pg_temp.as_user(:'u1', $$insert into strokes (id, face, color, width, brush, points) values ('mk02', 0, 'red', 4, 0, '{1,2}')$$, true);
select pg_temp.as_user(:'u1', $$insert into strokes (id, author, face, color, width, brush, points) values ('mk03', '22222222-2222-2222-2222-222222222222', 0, '#ff0000', 4, 0, '{1,2}')$$);
do $$ begin assert (select author from strokes where id = 'mk03') = '11111111-1111-1111-1111-111111111111', 'author is forced to the signed-in visitor'; end $$;

-- editing: only soft delete of your own marks
select pg_temp.as_user(:'u1', $$update strokes set color = '#000000' where id = 'mk01'$$, true);
select pg_temp.as_user(:'u1', $$update strokes set created_at = now() - interval '1 day' where id = 'mk01'$$, true);
select pg_temp.as_user(:'u1', $$update strokes set hidden = true where id = 'mk01'$$, true);
select pg_temp.as_user(:'u1', $$select delete_my_stroke('mk03')$$);
do $$ begin assert (select deleted from strokes where id = 'mk03'), 'delete_my_stroke works'; end $$;
select pg_temp.as_user(:'u2', $$update strokes set deleted = true where id = 'mk01'$$);
do $$ begin assert not (select deleted from strokes where id = 'mk01'), 'others cannot delete my marks'; end $$;

-- seeing marks (review window is 0 after migration 002)
select pg_temp.as_user(:'u2', $q$do $x$ begin assert (select count(*) from strokes) = 1, 'visitor sees 1 mark'; end $x$$q$);

-- reports: 3 different visitors hide a mark automatically
select pg_temp.as_user(:'u2', $$insert into reports (stroke_author, stroke_id) values ('11111111-1111-1111-1111-111111111111', 'mk01')$$);
select pg_temp.as_user(:'u2', $$insert into reports (stroke_author, stroke_id, reporter) values ('11111111-1111-1111-1111-111111111111', 'mk01', '33333333-3333-3333-3333-333333333333')$$, true);
select pg_temp.as_user(:'u3', $$insert into reports (stroke_author, stroke_id) values ('11111111-1111-1111-1111-111111111111', 'mk01')$$);
select pg_temp.as_user(:'u4', $$insert into reports (stroke_author, stroke_id) values ('11111111-1111-1111-1111-111111111111', 'mk01')$$);
do $$ begin assert (select hidden from strokes where id = 'mk01'), 'auto-hidden after 3 reports'; end $$;
select pg_temp.as_user(:'u2', $q$do $x$ begin assert (select count(*) from strokes) = 0, 'hidden mark not visible'; end $x$$q$);

-- admins
select pg_temp.as_user(:'u2', $$update app_config set delay_seconds = 600 where id = 1$$);
do $$ begin assert (select delay_seconds from app_config) = 0, 'visitors cannot change settings'; end $$;
select pg_temp.as_user(:'adm', $$update strokes set hidden = false where id = 'mk01'$$);
select pg_temp.as_user(:'u2', $$select ban_author('11111111-1111-1111-1111-111111111111')$$, true);

-- bans
select pg_temp.as_user(:'adm', $$select ban_author('44444444-4444-4444-4444-444444444444')$$);
select pg_temp.as_user(:'u4', $$insert into strokes (id, face, color, width, brush, points) values ('mk09', 0, '#ff0000', 4, 0, '{1,2}')$$, true);
select pg_temp.as_user(:'u4', $$insert into reports (stroke_author, stroke_id) values ('11111111-1111-1111-1111-111111111111', 'mk02')$$, true);
select pg_temp.as_user(:'u4', $$insert into people (id, city, quote) values ('44444444-4444-4444-4444-444444444444', 'X', 'spam')$$, true);
select pg_temp.as_user(:'u2', $$insert into people (id, city, quote) values ('22222222-2222-2222-2222-222222222222', 'Almaty', 'hello')$$);

-- rate limit
update app_config set max_strokes_per_10min = 2;
select pg_temp.as_user(:'u2', $$insert into strokes (id, face, color, width, brush, points) values ('rt01', 0, '#ff0000', 4, 0, '{1,2}')$$);
select pg_temp.as_user(:'u2', $$insert into strokes (id, face, color, width, brush, points) values ('rt02', 0, '#ff0000', 4, 0, '{1,2}')$$);
select pg_temp.as_user(:'u2', $$insert into strokes (id, face, color, width, brush, points) values ('rt03', 0, '#ff0000', 4, 0, '{1,2}')$$, true);

-- logged-out readers (cached snapshot): public marks only, no writing
update app_config set max_strokes_per_10min = 60;
select pg_temp.as_user(null, $q$do $x$ begin assert (select count(*) from strokes) = (select count(*) from strokes where false) + 3, 'anon sees the 3 public marks'; end $x$$q$);
select pg_temp.as_user(null, $q$do $x$ begin assert not exists (select 1 from strokes where hidden or deleted), 'anon never sees removed marks'; end $x$$q$);
select pg_temp.as_user(null, $$insert into strokes (id, face, color, width, brush, points) values ('an01', 0, '#ff0000', 4, 0, '{1,2}')$$, true);
select pg_temp.as_user(null, $q$do $x$ begin assert (select count(*) from removed_strokes where updated_at > now() - interval '1 hour') >= 1, 'removed list readable incrementally'; end $x$$q$);

-- profiles are private; the public list has no IDs and skips banned visitors
select pg_temp.as_user(:'u3', $q$do $x$ begin assert (select count(*) from people) = 0, 'others cannot read profile rows'; end $x$$q$);
select pg_temp.as_user(:'u2', $q$do $x$ begin assert (select count(*) from people) = 1, 'I can read my own profile'; end $x$$q$);
insert into people (id, city, quote) values (:'u4', 'X', 'spam from a banned visitor');
select pg_temp.as_user(null, $q$do $x$ begin assert (select count(*) from people_public) = 1, 'banned quote hidden'; end $x$$q$);
do $$ begin assert not exists (select 1 from information_schema.columns where table_name = 'people_public' and column_name = 'id'), 'no ids in public view'; end $$;
select pg_temp.as_user(null, $q$do $x$ begin assert participant_count() = 3, 'participants: u1, u2 (marks + profile), u4 (profile)'; end $x$$q$);

-- delete my data
select pg_temp.as_user(:'u2', $$insert into reports (stroke_author, stroke_id) values ('11111111-1111-1111-1111-111111111111', 'mk02')$$);
select pg_temp.as_user(:'u2', $$select delete_my_data()$$);
do $$ begin
  assert not exists (select 1 from strokes where author = '22222222-2222-2222-2222-222222222222' and (not deleted or points <> '{0,0}')), 'marks erased';
  assert not exists (select 1 from people where id = '22222222-2222-2222-2222-222222222222'), 'profile deleted';
  assert not exists (select 1 from reports where reporter = '22222222-2222-2222-2222-222222222222'), 'reports deleted';
  assert exists (select 1 from strokes where author = '11111111-1111-1111-1111-111111111111' and not deleted), 'other people untouched';
end $$;
select pg_temp.as_user(:'u2', $$update strokes set deleted = false where id = 'rt01'$$);
do $$ begin assert (select deleted from strokes where id = 'rt01'), 'cannot undelete after purge'; end $$;
select pg_temp.as_user(null, $$select delete_my_data()$$, true);

\o
\echo 'all database rule checks passed'
