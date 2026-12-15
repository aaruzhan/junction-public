// Sandbox server: serves the real artifact build plus a shared test database and "room"
// that behave like the Claude artifact runtime, including the same access rules.
import http from 'node:http';
import { readFileSync } from 'node:fs';

const PORT = Number(process.env.PORT || 8787);
const page = readFileSync(new URL('../dist/artifact/index.html', import.meta.url), 'utf8');
const client = readFileSync(new URL('./mock-client.js', import.meta.url), 'utf8');

export const store = new Map(); // path -> body
let version = 0;
if (process.env.SEED) {
  const d = JSON.parse(readFileSync(process.env.SEED, 'utf8'));
  for (const [k, v] of Object.entries(d.docs)) store.set(k, v);
  version = 1;
}
const peers = new Map(); // peer -> {peer, by, presence, seen}
export const log = []; // write log for the report

const deepMerge = (a, b) => {
  const o = { ...a };
  for (const [k, v] of Object.entries(b))
    o[k] =
      v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object'
        ? deepMerge(a[k], v)
        : v;
  return o;
};

// Same rules the published artifact declares.
function mayWrite(path, uid, admin) {
  const seg = path.split('/');
  if (admin) return true;
  if (['strokes', 'people', 'reports'].includes(seg[0])) return seg[1] === uid;
  return false; // mod/* and anything else: admins only
}

function body(req) {
  return new Promise(r => {
    let d = '';
    req.on('data', c => {
      d += c;
    });
    req.on('end', () => r(d ? JSON.parse(d) : {}));
  });
}
const json = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') {
    const uid = url.searchParams.get('uid') || 'anon';
    const admin = url.searchParams.get('admin') === '1';
    const fps = Number(url.searchParams.get('fps') || 0);
    const lang = url.searchParams.get('lang') || '';
    const boot = `<script>${lang ? `try{localStorage.setItem('junction-lang',${JSON.stringify(lang)})}catch(e){}` : ''}window.__SIM_UID=${JSON.stringify(uid)};window.__SIM_ADMIN=${admin};window.__JUNCTION_SIM={fps:${fps}};${client}</script>`;
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(page.replace('<head>', () => '<head>' + boot));
  }
  if (url.pathname === '/db/dump') return json(res, 200, { version, docs: Object.fromEntries(store) });
  if (url.pathname === '/db/write' && req.method === 'POST') {
    const { op, path, data, uid, admin } = await body(req);
    if (!mayWrite(path, uid, admin)) {
      log.push({ t: Date.now(), uid, op, path, refused: true });
      return json(res, 403, { code: 'invalid_argument' });
    }
    if (op === 'set') store.set(path, data);
    else if (op === 'update') {
      if (!store.has(path)) return json(res, 400, { code: 'invalid_argument' });
      store.set(path, deepMerge(store.get(path), data));
    } else if (op === 'delete') store.delete(path);
    if (JSON.stringify(store.get(path) || {}).length > 256 * 1024)
      return json(res, 400, { code: 'invalid_argument' });
    version++;
    log.push({ t: Date.now(), uid, op, path });
    return json(res, 200, { ok: true });
  }
  if (url.pathname === '/room/presence' && req.method === 'POST') {
    const { peer, by, presence } = await body(req);
    const p = peers.get(peer) || { peer, by, presence: {} };
    p.presence = { ...p.presence, ...presence };
    p.seen = Date.now();
    peers.set(peer, p);
    return json(res, 200, { ok: true });
  }
  if (url.pathname === '/room/peers') {
    const now = Date.now();
    for (const [k, p] of peers) if (now - p.seen > 6000) peers.delete(k);
    return json(res, 200, [...peers.values()]);
  }
  if (url.pathname === '/log') return json(res, 200, log);
  res.writeHead(404);
  res.end();
});

server.listen(PORT, () => console.log('sandbox on http://localhost:' + PORT));
