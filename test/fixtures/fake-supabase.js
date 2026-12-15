// A tiny in-memory stand-in for the parts of Supabase the site uses (auth sign-up, PostgREST tables,
// views and functions), served to the browser through Playwright request routing. It mimics the
// row-level security rules closely enough to test the client, not the database (supabase/tests does that).
export const FAKE_URL = 'http://fake-supabase.test';

export function createFakeSupabase({ failSignups = 0 } = {}) {
  const db = { strokes: [], people: [], reports: [], delay: 0 };
  const calls = [];
  let n = 0;
  const stamp = () => new Date(Date.now() + n++).toISOString(); // strictly increasing
  const userOf = req => {
    const m = /^Bearer tok-(.+)$/.exec(req.headers()['authorization'] || '');
    return m ? m[1] : null;
  };
  const visible = (s, uid) => (!s.hidden && !s.deleted) || (s.author === uid && !s.deleted);
  const json = (route, body, status = 200) =>
    route.fulfill({
      status,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(body),
    });
  // PostgREST filters used by the client: col=eq.x, col=gt.x; order=col; limit=n
  const filter = (rows, params) => {
    for (const [k, v] of params) {
      const m = /^(eq|gt)\.(.*)$/.exec(v);
      if (!m || ['select', 'order', 'limit'].includes(k)) continue;
      rows = rows.filter(r => (m[1] === 'eq' ? String(r[k]) === m[2] : String(r[k]) > m[2]));
    }
    const order = params.get('order');
    if (order) {
      const [col, dir] = order.split('.');
      rows = [...rows].sort(
        (a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1),
      );
    }
    const limit = Number(params.get('limit'));
    return limit ? rows.slice(0, limit) : rows;
  };
  const pick = (r, select) =>
    !select || select === '*' ? r : Object.fromEntries(select.split(',').map(c => [c, r[c]]));

  async function handle(route) {
    const req = route.request();
    if (req.method() === 'OPTIONS')
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': '*',
        },
      });
    const url = new URL(req.url());
    const path = url.pathname;
    const uid = userOf(req);
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    calls.push({ method: req.method(), path, search: url.search, uid });

    if (path === '/auth/v1/signup') {
      if (failSignups > 0) {
        failSignups--;
        return json(route, { code: 429, msg: 'too many requests' }, 429);
      }
      const id = crypto.randomUUID();
      return json(route, {
        access_token: 'tok-' + id,
        refresh_token: 'r-' + id,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true },
      });
    }
    if (path === '/auth/v1/logout') return route.fulfill({ status: 204 });
    if (path === '/snapshot') {
      const rows = db.strokes.filter(s => visible(s, null));
      return json(route, {
        rows: rows.map(d => [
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
        next: null,
      });
    }

    const m = /^\/rest\/v1\/(rpc\/)?(\w+)$/.exec(path);
    if (!m) return json(route, { message: 'not found' }, 404);
    const [, rpc, name] = m;
    const P = url.searchParams;
    if (rpc) {
      if (name === 'is_admin') return json(route, false);
      if (name === 'participant_count')
        return json(
          route,
          new Set([
            ...db.strokes.filter(s => visible(s, null)).map(s => s.author),
            ...db.people.map(p => p.id),
          ]).size,
        );
      if (name === 'delete_my_stroke') {
        const s = db.strokes.find(s => s.author === uid && s.id === body.stroke_id);
        if (s) Object.assign(s, { deleted: true, updated_at: stamp() });
        return json(route, null);
      }
      if (name === 'delete_my_data') {
        for (const s of db.strokes)
          if (s.author === uid) Object.assign(s, { deleted: true, points: [0, 0], updated_at: stamp() });
        db.reports = db.reports.filter(r => r.reporter !== uid);
        db.people = db.people.filter(p => p.id !== uid);
        return json(route, null);
      }
      return json(route, { message: 'no such function' }, 404);
    }
    if (req.method() === 'GET') {
      let rows;
      if (name === 'app_config') rows = [{ id: 1, delay_seconds: db.delay }];
      else if (name === 'strokes') rows = db.strokes.filter(s => visible(s, uid));
      else if (name === 'removed_strokes') rows = db.strokes.filter(s => s.hidden || s.deleted);
      else if (name === 'reports') rows = db.reports.filter(r => r.reporter === uid);
      else if (name === 'people') rows = db.people.filter(p => p.id === uid);
      else if (name === 'people_public') rows = db.people.map(({ id, ...p }) => p);
      else return json(route, { message: 'no such table' }, 404);
      rows = filter(rows, P).map(r => pick(r, P.get('select')));
      if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) {
        return rows.length ? json(route, rows[0]) : json(route, { message: 'no rows' }, 406);
      }
      return json(route, rows);
    }
    if (req.method() === 'POST' && uid) {
      const t = stamp();
      if (name === 'strokes')
        db.strokes.push({
          ...body,
          author: uid,
          hidden: false,
          deleted: false,
          created_at: t,
          updated_at: t,
        });
      else if (name === 'reports') db.reports.push({ ...body, reporter: uid });
      else if (name === 'people') {
        db.people = db.people.filter(p => p.id !== body.id);
        db.people.push({ ...body, created_at: t });
      }
      return route.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' } });
    }
    return json(route, { message: 'not allowed' }, 401);
  }

  return {
    db,
    calls,
    stamp,
    // a mark by someone else, as the database would store it
    addStroke(over = {}) {
      const t = stamp();
      const s = {
        id: 'x' + Math.random().toString(36).slice(2, 8),
        author: crypto.randomUUID(),
        face: 0,
        color: '#e23b2e',
        width: 6,
        brush: 0,
        points: [100, 150, 300, 160, 500, 150],
        hidden: false,
        deleted: false,
        created_at: t,
        updated_at: t,
        ...over,
      };
      db.strokes.push(s);
      return s;
    },
    install: context => context.route(FAKE_URL + '/**', handle),
  };
}

// Runs before the page's own scripts: points the web build at the fake, whatever it was built with.
export const fakeConfigScript = (extra = {}) => `
  (() => {
    const cfg = ${JSON.stringify({
      supabaseUrl: FAKE_URL,
      supabaseAnonKey: 'anon-key',
      snapshotUrl: FAKE_URL + '/snapshot',
      pollMs: 700,
      signInRetryMs: 600,
      ...extra,
    })};
    Object.defineProperty(window, 'JUNCTION_CONFIG', { get: () => cfg, set: () => {} });
  })();`;
