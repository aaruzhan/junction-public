// Shared storage on a Claude artifact's `db` capability.
// Layout:
//   strokes/<uid>   { s: { <strokeId>: stroke } }   each person writes only their own doc
//   people/<uid>    { city, quote, lang, t }
//   reports/<uid>   { r: { <strokeKey>: t } }
//   mod/hidden      { h: { <strokeKey>: true|false } }   admins only
//   mod/config      { delayMs }                          admins only
import { cleanStroke } from '../paint.js';

const DOC_LIMIT = 240 * 1024;

export async function createArtifactAdapter() {
  if (!window.claude || typeof window.claude.use !== 'function') return null;
  const db = await window.claude.use('db');
  if (!db) return null;
  const user = await window.claude.use('user');
  const uid = user ? await user.id() : null;
  const isAdmin = user ? !!(await user.canEdit()) : false;
  let canWrite = user ? await user.can('data.write') : null;
  if (canWrite === null) canWrite = !!uid; // not told: keep inputs, refused writes decide
  if (!uid) canWrite = false;

  const queues = new Map();
  const queued = (path, fn) => {
    const prev = queues.get(path) || Promise.resolve();
    const next = prev.catch(() => {}).then(fn);
    queues.set(path, next);
    return next;
  };

  const mine = {};
  let myDocExists = false;
  if (uid) {
    try {
      const snap = await db.doc('strokes/' + uid).get();
      if (snap.exists) {
        myDocExists = true;
        Object.assign(mine, snap.data().s || {});
      }
    } catch {
      /* ignore, we'll learn on write */
    }
  }

  const handleWriteError = e => {
    if (e && e.code === 'invalid_argument') {
      adapter.me.canWrite = false;
      adapter.onReadonly?.();
    }
    throw e;
  };

  const adapter = {
    kind: 'artifact',
    me: { id: uid, isAdmin, canWrite },
    onReadonly: null,

    start(h) {
      const unsub = [];
      let loaded = false;
      const timer = setTimeout(() => {
        if (!loaded) h.status?.('slow');
      }, 10000);
      unsub.push(
        db.collection('strokes').onSnapshot(
          snap => {
            if (!snap.metadata.fromCache) {
              loaded = true;
              clearTimeout(timer);
              h.status?.('ok');
            }
            const all = new Map();
            for (const d of snap.docs) {
              const s = (d.data() || {}).s || {};
              for (const [id, raw] of Object.entries(s)) {
                const st = cleanStroke({ ...raw, id });
                if (st) {
                  st.author = d.id;
                  st.key = d.id + '/' + id;
                  all.set(st.key, st);
                }
              }
            }
            h.strokes(all);
          },
          e => {
            clearTimeout(timer);
            h.status?.('error', e);
          },
        ),
      );
      unsub.push(
        db.doc('mod/hidden').onSnapshot(
          snap => {
            const m = (snap.exists && snap.data().h) || {};
            h.hidden(
              new Set(Object.keys(m).filter(k => m[k] === true)),
              new Set(Object.keys(m).filter(k => m[k] === false)),
            );
          },
          () => {},
        ),
      );
      unsub.push(
        db.doc('mod/banned').onSnapshot(
          snap => {
            h.banned?.(new Set(Object.keys((snap.exists && snap.data().b) || {})));
          },
          () => {},
        ),
      );
      unsub.push(
        db.doc('mod/config').onSnapshot(
          snap => {
            h.config(snap.exists ? snap.data() : {});
          },
          () => {},
        ),
      );
      unsub.push(
        db.collection('reports').onSnapshot(
          snap => {
            const counts = new Map(),
              mineSet = new Set();
            for (const d of snap.docs) {
              for (const k of Object.keys((d.data() || {}).r || {})) {
                counts.set(k, (counts.get(k) || 0) + 1);
                if (d.id === uid) mineSet.add(k);
              }
            }
            h.reports(counts, mineSet);
          },
          () => {},
        ),
      );
      unsub.push(
        db.collection('people').onSnapshot(
          snap => {
            h.people(snap.docs.map(d => ({ id: d.id, ...(d.data() || {}) })));
          },
          () => {},
        ),
      );
      return () => unsub.forEach(u => u());
    },

    async addStroke(stroke) {
      const { id, ...body } = stroke;
      mine[id] = body;
      if (JSON.stringify(mine).length > DOC_LIMIT) {
        delete mine[id];
        throw { code: 'my_limit' };
      }
      const ref = db.doc('strokes/' + uid);
      return queued(ref.path, async () => {
        if (myDocExists) await ref.update({ s: { [id]: body } });
        else {
          await ref.set({ s: { ...mine } });
          myDocExists = true;
        }
      }).catch(handleWriteError);
    },

    async deleteMyStroke(id) {
      delete mine[id];
      const ref = db.doc('strokes/' + uid);
      return queued(ref.path, () => ref.set({ s: { ...mine } })).catch(handleWriteError);
    },

    myReports: {},
    async report(key) {
      this.myReports[key] = Date.now();
      const ref = db.doc('reports/' + uid);
      return queued(ref.path, () => ref.set({ r: { ...this.myReports } })).catch(handleWriteError);
    },

    hiddenMap: null,
    async setHidden(key, hidden) {
      const ref = db.doc('mod/hidden');
      return queued(ref.path, async () => {
        if (!this.hiddenMap) {
          const s = await ref.get();
          this.hiddenMap = (s.exists && { ...s.data().h }) || {};
        }
        this.hiddenMap[key] = hidden;
        await ref.set({ h: { ...this.hiddenMap } });
      });
    },

    async banAuthor(author) {
      const ref = db.doc('mod/banned');
      return queued(ref.path, async () => {
        const snap = await ref.get();
        const b = (snap.exists && { ...snap.data().b }) || {};
        b[author] = Date.now();
        await ref.set({ b });
      });
    },

    async setConfig(cfg) {
      const ref = db.doc('mod/config');
      return queued(ref.path, () => ref.set(cfg));
    },

    async saveProfile(p) {
      const ref = db.doc('people/' + uid);
      return queued(ref.path, () => ref.set({ ...p, t: Date.now() })).catch(handleWriteError);
    },

    // Erase everything this visitor made: marks, reports and profile.
    async deleteMyData() {
      if (!uid) return;
      for (const k of Object.keys(mine)) delete mine[k];
      for (const k of Object.keys(this.myReports)) delete this.myReports[k];
      myDocExists = false;
      for (const path of ['strokes/' + uid, 'reports/' + uid, 'people/' + uid]) {
        const ref = db.doc(path);
        await queued(path, () => ref.delete()).catch(handleWriteError);
      }
    },
  };

  // load my previous reports so re-reporting keeps them
  if (uid) {
    db.doc('reports/' + uid)
      .get()
      .then(s => {
        if (s.exists) Object.assign(adapter.myReports, s.data().r || {});
      })
      .catch(() => {});
  }
  return adapter;
}
