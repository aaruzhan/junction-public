// api/snapshot.js: pages of public marks, cached by the CDN, read with keyset paging.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/snapshot.js';

const row = (i, created_at = '2026-12-01T10:00:00+00:00') => ({
  id: 'id' + String(i).padStart(4, '0'),
  author: 'a',
  face: 0,
  color: '#ffffff',
  width: 4,
  brush: 0,
  points: [1, 2],
  created_at,
  updated_at: created_at,
});
function call(query = {}) {
  const res = { headers: {}, code: 0, body: null };
  res.setHeader = (k, v) => (res.headers[k.toLowerCase()] = v);
  res.status = c => ((res.code = c), res);
  res.json = b => ((res.body = b), res);
  return handler({ query }, res).then(() => res);
}
let requested, reply, realFetch;
beforeEach(() => {
  realFetch = globalThis.fetch;
  process.env.SUPABASE_URL = 'https://x.supabase.co/';
  process.env.SUPABASE_ANON_KEY = 'anon';
  requested = [];
  globalThis.fetch = async url => {
    requested.push(new URL(url));
    return { ok: true, json: async () => reply };
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test('a short table fits in one cached page', async () => {
  reply = [row(1), row(2)];
  const res = await call();
  assert.equal(res.code, 200);
  assert.equal(res.body.rows.length, 2);
  assert.deepEqual(res.body.rows[0], [
    'id0001',
    'a',
    0,
    '#ffffff',
    4,
    0,
    [1, 2],
    row(1).created_at,
    row(1).updated_at,
  ]);
  assert.equal(res.body.next, null);
  assert.match(res.headers['cache-control'], /s-maxage=\d+/);
  assert.equal(requested[0].pathname, '/rest/v1/strokes');
  assert.equal(requested[0].searchParams.get('order'), 'created_at.asc,author.asc,id.asc');
});

test('a full page links to the next one, which continues after its last row', async () => {
  reply = Array.from({ length: 2000 }, (_, i) => row(i));
  const first = await call();
  assert.ok(first.body.next);
  reply = [];
  await call({ after: first.body.next });
  const or = requested[1].searchParams.get('or');
  assert.match(or, /created_at\.gt\."2026-12-01T10:00:00\+00:00"/);
  assert.match(or, /id\.gt\."id1999"/);
});

test('bad cursors and a missing configuration are refused', async () => {
  assert.equal((await call({ after: 'not-a-cursor' })).code, 400);
  const evil = Buffer.from(JSON.stringify(['x",id.gt.(', 'a', 'b'])).toString('base64url');
  assert.equal((await call({ after: evil })).code, 400);
  delete process.env.SUPABASE_URL;
  assert.equal((await call()).code, 503);
});

test('upstream errors are not cached', async () => {
  globalThis.fetch = async () => ({ ok: false, status: 500 });
  const res = await call();
  assert.equal(res.code, 502);
  assert.equal(res.headers['cache-control'], 'no-store');
});
