// Minimal in-memory mock of the artifact runtime's db/user capabilities for tests.
(function () {
  const store = new Map();
  const subs = new Set();
  const notify = () => setTimeout(() => subs.forEach(f => f()), 5);
  const deepMerge = (a, b) => {
    const o = { ...a };
    for (const [k, v] of Object.entries(b))
      o[k] =
        v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object'
          ? deepMerge(a[k], v)
          : v;
    return o;
  };
  const snapOf = path => ({
    id: path.split('/').pop(),
    exists: store.has(path),
    data: () => store.get(path) && JSON.parse(JSON.stringify(store.get(path))),
    metadata: { fromCache: false, hasPendingWrites: false },
  });
  const docRef = path => ({
    path,
    id: path.split('/').pop(),
    get: async () => snapOf(path),
    set: async d => {
      store.set(path, JSON.parse(JSON.stringify(d)));
      notify();
    },
    update: async d => {
      if (!store.has(path)) throw { code: 'invalid_argument' };
      store.set(path, deepMerge(store.get(path), d));
      notify();
    },
    delete: async () => {
      store.delete(path);
      notify();
    },
    onSnapshot: next => {
      const f = () => next(snapOf(path));
      subs.add(f);
      setTimeout(f, 1);
      return () => subs.delete(f);
    },
  });
  const colRef = path => ({
    path,
    doc: id => docRef(path + '/' + id),
    onSnapshot: next => {
      const f = () => {
        const docs = [...store.keys()]
          .filter(k => k.startsWith(path + '/') && k.split('/').length === path.split('/').length + 1)
          .map(snapOf);
        next({
          docs,
          size: docs.length,
          empty: !docs.length,
          metadata: { fromCache: false },
          docChanges: () => [],
        });
      };
      subs.add(f);
      setTimeout(f, 1);
      return () => subs.delete(f);
    },
  });
  const db = { doc: docRef, collection: colRef };
  const user = {
    id: async () => window.__uid || 'u1',
    canEdit: async () => !!window.__admin,
    can: async () => true,
    isOwner: async () => !!window.__admin,
  };
  window.__store = store;
  window.claude = { use: async n => (n === 'db' ? db : n === 'user' ? user : null) };
})();
