// Public-launch storage on Supabase (anonymous sign-in, Postgres + row-level security).
// See supabase/schema.sql for tables, policies, the review delay and auto-hide on reports.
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

const POLL_MS = 12000; // safety net; new marks normally arrive instantly over Realtime

export async function createSupabaseAdapter(cfg) {
  if (!cfg || !cfg.supabaseUrl || !cfg.supabaseAnonKey) return null;
  const sb = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  let {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) {
    const captchaToken = cfg.turnstileSiteKey ? await turnstileToken(cfg.turnstileSiteKey) : undefined;
    const { data, error } = await sb.auth.signInAnonymously(
      captchaToken ? { options: { captchaToken } } : undefined,
    );
    if (error) {
      console.warn('anonymous sign-in failed', error);
    }
    session = data?.session;
  }
  const uid = session?.user?.id || null;
  let isAdmin = false;
  try {
    const { data } = await sb.rpc('is_admin');
    isAdmin = !!data;
  } catch {
    /* not admin */
  }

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

  return {
    kind: 'supabase',
    me: { id: uid, isAdmin, canWrite: !!uid },

    start(h) {
      const all = new Map();
      let cursor = null,
        stopped = false,
        first = true;
      let delayMs = 0;
      const tick = async () => {
        if (stopped) return;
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
          let q = sb
            .from('strokes')
            .select('id,author,face,color,width,brush,points,created_at,updated_at')
            .order('updated_at')
            .limit(1000);
          if (cursor) q = q.gt('updated_at', new Date(Date.parse(cursor) - delayMs - 60000).toISOString());
          // page through everything on first load
          for (;;) {
            const { data, error } = await q;
            if (error) throw error;
            for (const r of data) {
              const st = rowToStroke(r);
              if (st) all.set(st.key, st);
              if (!cursor || r.updated_at > cursor) cursor = r.updated_at;
            }
            if (data.length < 1000) break;
            q = sb
              .from('strokes')
              .select('id,author,face,color,width,brush,points,created_at,updated_at')
              .order('updated_at')
              .gt('updated_at', cursor)
              .limit(1000);
          }
          const { data: gone } = await sb.from('removed_strokes').select('author,id');
          const hidden = new Set((gone || []).map(g => g.author + '/' + g.id));
          for (const k of hidden) all.delete(k);
          h.hidden(hidden, new Set([...all.keys()]));
          h.strokes(new Map(all));
          const { data: mineRep } = await sb
            .from('reports')
            .select('stroke_author,stroke_id')
            .eq('reporter', uid);
          const mineSet = new Set((mineRep || []).map(r => r.stroke_author + '/' + r.stroke_id));
          let counts = new Map([...mineSet].map(k => [k, 1]));
          if (isAdmin) {
            const { data: rc } = await sb.from('report_counts').select('*');
            counts = new Map((rc || []).map(r => [r.stroke_author + '/' + r.stroke_id, r.n]));
          }
          h.reports(counts, mineSet);
          const { data: people } = await sb.from('people_public').select('*');
          h.people(
            (people || []).map(p => ({
              id: p.id,
              city: p.city,
              quote: p.quote,
              lang: p.lang,
              t: Date.parse(p.created_at),
            })),
          );
          if (first) {
            first = false;
            h.status?.('ok');
          }
        } catch (e) {
          console.warn(e);
          h.status?.(first ? 'error' : 'slow', e);
        }
        if (!stopped) setTimeout(tick, POLL_MS);
      };
      tick();

      // Realtime: new or changed marks arrive the moment they are saved
      let push = 0;
      const flush = () => {
        push = 0;
        h.strokes(new Map(all));
      };
      const live = sb
        .channel('marks')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'strokes' }, ({ new: r }) => {
          if (!r || !r.id) return;
          const key = r.author + '/' + r.id;
          if (r.hidden || r.deleted) all.delete(key);
          else {
            const st = rowToStroke(r);
            if (st) all.set(key, st);
          }
          if (!push) push = setTimeout(flush, 150); // batch bursts
        })
        .subscribe();

      // Presence: how many people are here right now (joins/leaves only, no positions, to stay within free limits)
      const room = sb.channel('here', {
        config: { presence: { key: uid || Math.random().toString(36).slice(2) } },
      });
      room
        .on('presence', { event: 'sync' }, () => h.here?.(Object.keys(room.presenceState()).length))
        .subscribe(st => {
          if (st === 'SUBSCRIBED') room.track({ at: Date.now() });
        });

      return () => {
        stopped = true;
        sb.removeChannel(live);
        sb.removeChannel(room);
      };
    },

    async addStroke(s) {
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
      const { error } = await sb
        .from('people')
        .upsert({ id: uid, city: p.city || null, quote: p.quote || null, lang: p.lang || null });
      if (error) throw error;
    },
  };
}
