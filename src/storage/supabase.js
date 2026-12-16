// Public-launch storage on Supabase (anonymous sign-in, Postgres + row-level security).
// See supabase/migrations/ for tables, policies, the review delay and auto-hide on reports.
import { createClient } from '@supabase/supabase-js';
import { cleanStroke } from '../paint.js';

// Optional bot protection (Cloudflare Turnstile): only used when a site key is configured.
function turnstileToken(sitekey) {
  return new Promise(resolve => {
    const done = tok => resolve(tok || undefined);
    const run = () => {
      const box = document.createElement('div');
      box.style.cssText = 'position:fixed;bottom:8px;right:8px;z-index:30';
      document.body.append(box);
      window.turnstile.render(box, {
        sitekey,
        appearance: 'interaction-only',
        callback: tok => {
          done(tok);
          setTimeout(() => box.remove(), 500);
        },
        'error-callback': () => done(),
      });
    };
    if (window.turnstile) return run();
    const sc = document.createElement('script');
    sc.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
    sc.async = true;
    sc.onload = run;
    sc.onerror = () => done();
    document.head.append(sc);
    setTimeout(() => done(), 20000);
  });
}

// How often to check for changes. New marks normally arrive instantly over Realtime, so polling is a
// slow safety net while that works, and faster when it does not. Paused while the tab is hidden.
const POLL_LIVE_MS = 60000;
const POLL_FALLBACK_MS = 15000;
const RETRY_MS = 5000;
const COLS = 'id,author,face,color,width,brush,points,created_at,updated_at,hidden,deleted';
const jitter = ms => ms * (0.8 + Math.random() * 0.4); // spread a crowd's requests out over time

async function signIn(sb, cfg) {
  const captchaToken = cfg.turnstileSiteKey ? await turnstileToken(cfg.turnstileSiteKey) : undefined;
  const { data, error } = await sb.auth.signInAnonymously(
    captchaToken ? { options: { captchaToken } } : undefined,
  );
  if (error) console.warn('anonymous sign-in failed', error);
  return data?.session || null;
}

// First load from the cached snapshot (api/snapshot.js), if this deployment has one.
async function fetchSnapshot(url) {
  const rows = [];
  let next = null;
  for (let i = 0; i < 200; i++) {
    const r = await fetch(next ? `${url}?after=${encodeURIComponent(next)}` : url, {
      signal: AbortSignal.timeout(15000),
    });
    if (!r.ok) throw new Error('snapshot ' + r.status);
    const body = await r.json();
    for (const a of body.rows || [])
      rows.push({
        id: a[0],
        author: a[1],
        face: a[2],
        color: a[3],
        width: a[4],
        brush: a[5],
        points: a[6],
        created_at: a[7],
        updated_at: a[8],
      });
    next = body.next;
    if (!next) return rows;
  }
  throw new Error('snapshot too long');
}

export async function createSupabaseAdapter(cfg) {
  if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  let {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) session = await signIn(sb, cfg);
  const me = { id: session?.user?.id || null, isAdmin: false, canWrite: !!session, hasProfile: false };

  const checkMe = async () => {
    if (!me.id) return;
    const [{ data: adm }, { data: prof }] = await Promise.all([
      sb.rpc('is_admin').then(
        r => r,
        () => ({}),
      ),
      sb
        .from('people')
        .select('id')
        .eq('id', me.id)
        .maybeSingle()
        .then(
          r => r,
          () => ({}),
        ),
    ]);
    me.isAdmin = !!adm;
    me.hasProfile = !!prof;
  };
  await checkMe();

  const rowToStroke = r => {
    const st = cleanStroke({
      id: r.id,
      f: r.face,
      c: r.color,
      w: r.width,
      b: r.brush,
      p: r.points,
      t: Date.parse(r.created_at),
    });
    if (st) {
      st.author = r.author;
      st.key = r.author + '/' + r.id;
    }
    return st;
  };

  let h = null;
  const mineReports = new Set();
  let lastPeople = 0;

  return {
    kind: 'supabase',
    me,

    start(handlers) {
      h = handlers;
      const all = new Map(); // visible marks (and, for admins, hidden ones with their data)
      const removed = new Set(); // keys of hidden or deleted marks
      let cursor = null, // newest updated_at seen in marks
        removedCursor = null;
      let stopped = false,
        loaded = false,
        live = false,
        timer = 0,
        lastTick = 0,
        delayMs = 0;

      // Apply rows from any source (snapshot, queries, Realtime).
      const apply = rows => {
        for (const r of rows) {
          if (!cursor || r.updated_at > cursor) cursor = r.updated_at;
          const key = r.author + '/' + r.id;
          if (r.deleted || r.hidden) {
            removed.add(key);
            if (r.deleted || !me.isAdmin) all.delete(key);
            else {
              const st = rowToStroke(r);
              if (st) all.set(key, st);
            }
          } else {
            const st = rowToStroke(r);
            if (!st) continue;
            all.set(key, st);
            removed.delete(key);
          }
        }
      };
      const emit = () => {
        h.hidden(new Set(removed), new Set(all.keys()));
        h.strokes(new Map(all));
      };

      const firstLoad = async () => {
        let rows = null;
        if (cfg.snapshotUrl) {
          try {
            rows = await fetchSnapshot(cfg.snapshotUrl);
          } catch (e) {
            console.warn('snapshot unavailable, reading directly', e);
          }
        }
        if (rows) {
          apply(rows);
          // removals and edits since the snapshot was made are picked up by the delta queries below
          removedCursor = cursor;
          return;
        }
        let q = sb.from('strokes').select(COLS).order('updated_at').limit(1000);
        for (;;) {
          const { data, error } = await q;
          if (error) throw error;
          apply(data);
          if (data.length < 1000) break;
          q = sb.from('strokes').select(COLS).order('updated_at').gt('updated_at', cursor).limit(1000);
        }
        removedCursor = cursor;
      };

      const since = (c, extra = 0) => new Date(Date.parse(c) - extra - 60000).toISOString();

      const tick = async () => {
        clearTimeout(timer);
        timer = 0;
        if (stopped) return;
        lastTick = Date.now();
        try {
          const { data: cfgRow } = await sb
            .from('app_config')
            .select('delay_seconds')
            .eq('id', 1)
            .maybeSingle();
          if (cfgRow) {
            delayMs = cfgRow.delay_seconds * 1000;
            h.config({ delayMs });
          }
          if (!loaded) {
            await firstLoad();
            if (me.id) {
              const { data: rep } = await sb
                .from('reports')
                .select('stroke_author,stroke_id')
                .eq('reporter', me.id);
              for (const r of rep || []) mineReports.add(r.stroke_author + '/' + r.stroke_id);
            }
          }
          // marks that changed or became visible (the review delay) since we last looked, plus this
          // visitor's own marks that are still waiting for review
          let q = sb.from('strokes').select(COLS).order('updated_at').limit(1000);
          if (cursor) q = q.gt('updated_at', since(cursor, delayMs));
          const { data, error } = await q;
          if (error) throw error;
          apply(data);
          // marks hidden or deleted since we last looked: visitors cannot read those rows themselves
          // (admins can, so the query above already covers them)
          if (removedCursor && !me.isAdmin) {
            const { data: gone, error: e2 } = await sb
              .from('removed_strokes')
              .select('author,id,updated_at')
              .gt('updated_at', since(removedCursor))
              .order('updated_at')
              .limit(1000);
            if (e2) throw e2;
            for (const g of gone) if (g.updated_at > removedCursor) removedCursor = g.updated_at;
            apply(gone.map(g => ({ ...g, deleted: true })));
          }
          emit();
          let counts = new Map([...mineReports].map(k => [k, 1]));
          if (me.isAdmin) {
            const { data: rc } = await sb.from('report_counts').select('*');
            counts = new Map((rc || []).map(r => [r.stroke_author + '/' + r.stroke_id, r.n]));
          }
          h.reports(counts, new Set(mineReports));
          loaded = true;
          h.status?.('ok');
        } catch (e) {
          console.warn(e);
          h.status?.(loaded ? 'slow' : 'error', e);
        }
        schedule();
      };
      const schedule = () => {
        if (stopped || timer || document.hidden) return;
        const ms = cfg.pollMs || (!loaded ? RETRY_MS : live ? POLL_LIVE_MS : POLL_FALLBACK_MS);
        timer = setTimeout(tick, jitter(ms));
      };
      const onVisible = () => {
        if (document.hidden) {
          clearTimeout(timer);
          timer = 0;
        } else if (Date.now() - lastTick > 10000) tick();
        else schedule();
      };
      document.addEventListener('visibilitychange', onVisible);
      tick();

      // Realtime: new or changed marks arrive the moment they are saved
      let push = 0;
      const flush = () => {
        push = 0;
        emit();
      };
      const marks = sb
        .channel('marks')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'strokes' }, ({ new: r }) => {
          if (!r || !r.id || !loaded) return;
          apply([r]);
          if (!push) push = setTimeout(flush, 150); // batch bursts
        })
        .subscribe(st => {
          const was = live;
          live = st === 'SUBSCRIBED';
          if (was && !live) {
            // lost the live connection: catch up soon and poll faster until it is back
            clearTimeout(timer);
            timer = 0;
            schedule();
          }
        });

      // Presence: how many people are here right now (joins and leaves only, no positions)
      const room = sb.channel('here', {
        config: { presence: { key: me.id || Math.random().toString(36).slice(2) } },
      });
      let hereT = 0;
      room
        .on('presence', { event: 'sync' }, () => {
          if (hereT) return;
          hereT = setTimeout(() => {
            hereT = 0;
            h.here?.(Object.keys(room.presenceState()).length);
          }, 1000);
        })
        .subscribe(st => {
          if (st === 'SUBSCRIBED') room.track({ at: Date.now() });
        });

      // Could not sign in (busy network, rate limit): keep reading, and retry in the background.
      if (!me.id) {
        let wait = cfg.signInRetryMs || 10000;
        const retry = async () => {
          if (stopped || me.id) return;
          const s = await signIn(sb, cfg);
          if (s) {
            me.id = s.user.id;
            me.canWrite = true;
            await checkMe();
            loaded = false; // reload, now with what this visitor can see
            all.clear();
            removed.clear();
            cursor = removedCursor = null;
            h.status?.('ok');
            tick();
          } else {
            wait = Math.min(wait * 2, 300000);
            setTimeout(retry, jitter(wait));
          }
        };
        setTimeout(retry, jitter(wait));
      }

      return () => {
        stopped = true;
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', onVisible);
        sb.removeChannel(marks);
        sb.removeChannel(room);
      };
    },

    // "Others" mode: share where you are and see where others are, only while you have it on. It is a
    // separate channel from the visitor count, so only people who chose to see others exchange positions
    // (and the server isn't carrying everyone's movements). The key is random per visit, not your ID, so a
    // position can't be linked to your marks. Positions are never stored.
    joinOthers(onPeers) {
      // presence says who is here (and where they were when they joined, or a few seconds ago);
      // movement goes as small broadcast messages, a few a second, which is what they are made for
      const key = Math.random().toString(36).slice(2);
      const ch = sb.channel('others', {
        config: { presence: { key }, broadcast: { self: false, ack: false } },
      });
      const where = new Map(); // id -> latest { p, hue } from a broadcast
      let ready = false,
        last = null,
        lastTrack = 0;
      const emit = () => {
        const list = [];
        for (const [k, metas] of Object.entries(ch.presenceState())) {
          if (k === key) continue;
          const m = where.get(k) || metas[metas.length - 1];
          if (m && Array.isArray(m.p)) list.push({ id: k, p: m.p, hue: m.hue });
        }
        onPeers(list);
      };
      ch.on('presence', { event: 'sync' }, () => {
        const here = new Set(Object.keys(ch.presenceState()));
        for (const k of where.keys()) if (!here.has(k)) where.delete(k);
        emit();
      })
        .on('broadcast', { event: 'pos' }, ({ payload }) => {
          if (!payload || typeof payload.id !== 'string' || payload.id === key || !Array.isArray(payload.p))
            return;
          if (!ch.presenceState()[payload.id]) return; // only people who have joined
          where.set(payload.id, { p: payload.p.slice(0, 3), hue: payload.hue });
          emit();
        })
        .subscribe(st => {
          ready = st === 'SUBSCRIBED';
          if (ready && last) ch.track(last);
        });
      return {
        move(pos) {
          last = pos;
          if (!ready) return;
          ch.send({ type: 'broadcast', event: 'pos', payload: { id: key, ...pos } });
          // refresh the presence copy now and then, for people who join while you stand still
          if (Date.now() - lastTrack > 5000) {
            lastTrack = Date.now();
            ch.track(pos);
          }
        },
        leave() {
          sb.removeChannel(ch);
          onPeers([]);
        },
      };
    },

    // Profiles for the Stats panel: fetched only when someone opens it, at most once a minute.
    async refreshPeople() {
      if (!h || Date.now() - lastPeople < 60000) return;
      lastPeople = Date.now();
      const [{ data: people }, { data: n }] = await Promise.all([
        sb
          .from('people_public')
          .select('city,quote,lang,created_at')
          .order('created_at', { ascending: false })
          .limit(500),
        sb.rpc('participant_count'),
      ]);
      h.people(
        (people || []).map(p => ({
          city: p.city,
          quote: p.quote,
          lang: p.lang,
          t: Date.parse(p.created_at),
        })),
      );
      if (typeof n === 'number' || typeof n === 'string') h.participants?.(Number(n));
    },

    async addStroke(s) {
      if (!me.id) throw { code: 'error', message: 'not signed in' };
      const { error } = await sb
        .from('strokes')
        .insert({ id: s.id, face: s.f, color: s.c, width: s.w, brush: s.b, points: s.p });
      if (error) throw { code: error.code === 'P0001' ? 'rate_limited' : 'error', message: error.message };
    },
    async deleteMyStroke(id) {
      const { error } = await sb.rpc('delete_my_stroke', { stroke_id: id });
      if (error) throw error;
    },
    async report(key) {
      const [author, id] = key.split('/');
      const { error } = await sb.from('reports').insert({ stroke_author: author, stroke_id: id });
      if (error && error.code !== '23505') throw error;
      mineReports.add(key);
    },
    async setHidden(key, hidden) {
      const [author, id] = key.split('/');
      const { error } = await sb.from('strokes').update({ hidden }).eq('id', id).eq('author', author);
      if (error) throw error;
    },
    async banAuthor(author) {
      const { error } = await sb.rpc('ban_author', { target: author });
      if (error) throw error;
    },
    async setConfig(c) {
      const { error } = await sb
        .from('app_config')
        .update({ delay_seconds: Math.round((c.delayMs || 0) / 1000) })
        .eq('id', 1);
      if (error) throw error;
    },
    async saveProfile(p) {
      if (!me.id) throw new Error('not signed in');
      const { error } = await sb
        .from('people')
        .upsert({ id: me.id, city: p.city || null, quote: p.quote || null, lang: p.lang || null });
      if (error) throw error;
      me.hasProfile = true;
      lastPeople = 0;
    },
    // Erase everything this visitor made: marks, reports and profile. Then forget this browser's ID.
    async deleteMyData() {
      if (!me.id) return;
      const { error } = await sb.rpc('delete_my_data');
      if (error) throw error;
      mineReports.clear();
      me.hasProfile = false;
      await sb.auth.signOut().catch(() => {});
    },
  };
}
