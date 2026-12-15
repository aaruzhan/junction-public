-- Junction / Public — migration 005: thinner old marks.
-- Run once in the Supabase SQL editor (after 001–004). Running it twice would halve them twice, so it
-- records that it has run and does nothing the second time.
--
-- Brush sizes changed on 15 December 2026 from 1–24 cm (default 4) to 0.5–12 cm (default 2), so walls
-- look closer to a real marker or spray can. Marks made before that are halved to match.

create table if not exists migrations_done (name text primary key, at timestamptz not null default now());
-- bookkeeping only: no rules, so visitors' browsers can neither read nor change it
alter table migrations_done enable row level security;

do $$
begin
  if exists (select 1 from migrations_done where name = '005_thinner_old_marks') then
    raise notice 'already done';
    return;
  end if;
  -- the update guard only lets moderators change a mark; this switch is how trusted SQL gets past it
  perform set_config('junction.purge', 'on', true);
  update strokes
    set width = greatest(0.5, width / 2), updated_at = now()
    where created_at < timestamptz '2026-12-15 22:53:36+01' and not deleted;
  perform set_config('junction.purge', 'off', true);
  insert into migrations_done (name) values ('005_thinner_old_marks');
end $$;
