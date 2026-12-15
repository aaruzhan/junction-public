// Vercel function: GET /api/snapshot[?after=<cursor>]
//
// Returns the public marks in pages of up to PAGE rows, oldest first, read from Supabase without
// signing in (row-level security decides what is public, as for visitors). Vercel's CDN caches each
// page, so a crowd opening the site at once costs the database a handful of queries instead of one
// full download per visitor. Visitors then fetch only what changed, straight from Supabase.
//
// Response: { rows: [[id, author, face, color, width, brush, points, created_at, updated_at], ...],
//             next: cursor or null }

const PAGE = 2000;
const COLS = 'id,author,face,color,width,brush,points,created_at,updated_at';

function decodeCursor(s) {
  try {
    const [c, a, i] = JSON.parse(Buffer.from(String(s), 'base64url').toString('utf8'));
    if ([c, a, i].every(v => typeof v === 'string' && v.length < 80 && !/[",()\\]/.test(v))) return [c, a, i];
  } catch {
    /* fall through */
  }
  return null;
}
const encodeCursor = r =>
  Buffer.from(JSON.stringify([r.created_at, r.author, r.id]), 'utf8').toString('base64url');

export default async function handler(req, res) {
  const url = process.env.SUPABASE_URL,
    key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    res.status(503).json({ error: 'not configured' });
    return;
  }
  const q = new URLSearchParams({
    select: COLS,
    order: 'created_at.asc,author.asc,id.asc',
    limit: String(PAGE),
  });
  if (req.query && req.query.after) {
    const cur = decodeCursor(req.query.after);
    if (!cur) {
      res.status(400).json({ error: 'bad cursor' });
      return;
    }
    const [c, a, i] = cur;
    q.set(
      'or',
      `(created_at.gt."${c}",and(created_at.eq."${c}",author.gt."${a}"),and(created_at.eq."${c}",author.eq."${a}",id.gt."${i}"))`,
    );
  }
  try {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/strokes?${q}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error(`supabase ${r.status}`);
    const data = await r.json();
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=300');
    res.status(200).json({
      rows: data.map(d => [
        d.id,
        d.author,
        d.face,
        d.color,
        d.width,
        d.brush,
        d.points,
        d.created_at,
        d.updated_at,
      ]),
      next: data.length === PAGE ? encodeCursor(data[data.length - 1]) : null,
    });
  } catch (e) {
    console.error(e);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'upstream' });
  }
}
