-- Junction / Public — migration 006: smaller old drawings.
-- Run once in the Supabase SQL editor (after 005). It records that it ran, so a second run does nothing.
--
-- Until 15 December 2026 you could draw from 3 m away, where a short drag covered more than a metre of
-- wall. Now you draw from at most 2 m, so new drawings come out smaller. This shrinks the drawings made
-- before then to half their size to match. Each person's marks on one wall are shrunk together, around
-- their common centre, so letters and words stay in place relative to each other.

create table if not exists migrations_done (name text primary key, at timestamptz not null default now());
alter table migrations_done enable row level security;

do $$
begin
  if exists (select 1 from migrations_done where name = '006_smaller_old_drawings') then
    raise notice 'already done';
    return;
  end if;
  -- the update guard only lets moderators change a mark; this switch is how trusted SQL gets past it
  perform set_config('junction.purge', 'on', true);

  with pts as (
    -- every coordinate of every old mark: k = point number, axis 0 = along the wall, 1 = up
    select s.author, s.id, s.face, (u.o - 1) / 2 as k, (u.o - 1) % 2 as axis, u.v
    from strokes s, unnest(s.points) with ordinality as u(v, o)
    where s.created_at < timestamptz '2026-12-15 22:53:36+01' and not s.deleted
  ),
  centre as (
    select author, face,
      avg(v) filter (where axis = 0) as cx,
      avg(v) filter (where axis = 1) as cy
    from pts group by author, face
  ),
  shrunk as (
    select p.author, p.id,
      array_agg(
        round(case when p.axis = 0 then c.cx + (p.v - c.cx) * 0.5 else c.cy + (p.v - c.cy) * 0.5 end)::int
        order by p.k, p.axis
      ) as points
    from pts p join centre c on c.author = p.author and c.face = p.face
    group by p.author, p.id
  )
  update strokes s set points = shrunk.points
  from shrunk where s.author = shrunk.author and s.id = shrunk.id;

  perform set_config('junction.purge', 'off', true);
  insert into migrations_done (name) values ('006_smaller_old_drawings');
end $$;
