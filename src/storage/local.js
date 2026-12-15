// Fallback: keeps marks in this browser only (nothing is shared).
import { cleanStroke } from '../paint.js';

const KEY = 'junction-public-local-v1';

export function createLocalAdapter() {
  let state = { strokes: {}, hidden: {}, reports: {}, people: {}, config: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...state, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  };
  let h = null;
  const emit = () => {
    if (!h) return;
    const all = new Map();
    for (const [id, raw] of Object.entries(state.strokes)) {
      const st = cleanStroke({ ...raw, id });
      if (st) {
        st.author = 'local';
        st.key = 'local/' + id;
        all.set(st.key, st);
      }
    }
    h.strokes(all);
    h.hidden(
      new Set(Object.keys(state.hidden).filter(k => state.hidden[k])),
      new Set(Object.keys(state.hidden).filter(k => state.hidden[k] === false)),
    );
    const counts = new Map(Object.keys(state.reports).map(k => [k, 1]));
    h.reports(counts, new Set(Object.keys(state.reports)));
    h.people(Object.entries(state.people).map(([id, p]) => ({ id, ...p })));
    h.config(state.config);
  };
  return {
    kind: 'local',
    me: { id: 'local', isAdmin: true, canWrite: true },
    start(handlers) {
      h = handlers;
      h.status?.('ok');
      emit();
      return () => {
        h = null;
      };
    },
    async addStroke(s) {
      const { id, ...b } = s;
      state.strokes[id] = b;
      save();
      emit();
    },
    async deleteMyStroke(id) {
      delete state.strokes[id];
      save();
      emit();
    },
    async report(key) {
      state.reports[key] = Date.now();
      save();
      emit();
    },
    async setHidden(key, v) {
      state.hidden[key] = v;
      save();
      emit();
    },
    async banAuthor() {
      /* single-person offline mode: nothing to ban */
    },
    async setConfig(c) {
      state.config = c;
      save();
      emit();
    },
    async saveProfile(p) {
      state.people.local = { ...p, t: Date.now() };
      save();
      emit();
    },
    async deleteMyData() {
      state = { strokes: {}, hidden: {}, reports: {}, people: {}, config: state.config };
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
      emit();
    },
  };
}
