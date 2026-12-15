// In-page stand-in for the Claude artifact runtime (db, user, room, downloads), backed by the sandbox server.
(function () {
  const uid = window.__SIM_UID,
    admin = !!window.__SIM_ADMIN;
  let docs = {},
    ver = -1;
  const subs = new Set();
  const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
  const snapOf = (path, pending) => ({
    id: path.split('/').pop(),
    exists: path in docs,
    data: () => clone(docs[path]),
    metadata: { fromCache: false, hasPendingWrites: !!pending },
  });
  async function poll() {
    try {
      const r = await fetch('/db/dump');
      const j = await r.json();
      if (j.version !== ver) {
        ver = j.version;
        docs = j.docs;
        subs.forEach(f => f());
      }
    } catch (e) {
      /* server busy */
    }
    setTimeout(poll, 600);
  }
  poll();
  async function write(op, path, data) {
    if (op === 'set') docs[path] = clone(data); // latency compensation, like the real runtime
    const r = await fetch('/db/write', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op, path, data, uid, admin }),
    });
    if (!r.ok) {
      const e = await r.json();
      throw { code: e.code || 'invalid_argument', message: 'refused' };
    }
  }
  const docRef = path => ({
    path,
    id: path.split('/').pop(),
    get: async () => {
      if (ver < 0) {
        const r = await fetch('/db/dump');
        const j = await r.json();
        docs = j.docs;
        ver = j.version;
      }
      return snapOf(path);
    },
    set: d => write('set', path, d),
    update: d => write('update', path, d),
    delete: () => write('delete', path),
    onSnapshot(next) {
      const f = () => next(snapOf(path));
      subs.add(f);
      if (ver >= 0) setTimeout(f, 0);
      return () => subs.delete(f);
    },
    collection: sub => colRef(path + '/' + sub),
  });
  const colRef = path => ({
    path,
    doc: id => docRef(path + '/' + (id || Math.random().toString(36).slice(2))),
    onSnapshot(next) {
      const depth = path.split('/').length + 1;
      const f = () => {
        const list = Object.keys(docs)
          .filter(k => k.startsWith(path + '/') && k.split('/').length === depth)
          .sort()
          .map(k => snapOf(k));
        next({
          docs: list,
          size: list.length,
          empty: !list.length,
          metadata: { fromCache: false },
          docChanges: () => [],
        });
      };
      subs.add(f);
      if (ver >= 0) setTimeout(f, 0);
      return () => subs.delete(f);
    },
  });
  const db = { doc: docRef, collection: colRef };
  const user = {
    id: async () => uid,
    canEdit: async () => admin,
    isOwner: async () => admin,
    can: async () => true,
  };

  const peer = uid + '-' + Math.random().toString(36).slice(2, 6);
  let handlers = [],
    known = new Map();
  async function pollPeers() {
    try {
      const list = await (await fetch('/room/peers')).json();
      const now = new Map(
        list.map(p => [
          p.peer,
          { ...p, by: p.by, isMe: p.by === uid, sameTab: p.peer === peer, kind: 'viewer', guest: false },
        ]),
      );
      const left = [...known.values()].filter(p => !now.has(p.peer));
      known = now;
      const ch = { peers: [...now.values()], joined: [], left, updated: [] };
      handlers.forEach(h => h(ch));
    } catch (e) {
      /* ignore */
    }
    setTimeout(pollPeers, 800);
  }
  const room = {
    presence: p =>
      fetch('/room/presence', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ peer, by: uid, presence: p }),
      }).then(() => {}),
    onPeers(h) {
      handlers.push(h);
      if (handlers.length === 1) pollPeers();
      return () => {
        handlers = handlers.filter(x => x !== h);
      };
    },
    peers: () => [...known.values()],
  };
  setInterval(() => room.presence({}), 3000); // keepalive
  window.claude = { use: async n => ({ db, user, room, downloads: null })[n] ?? null };
})();
