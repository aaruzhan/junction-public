// What a non-admin visitor sees, given marks already in the shared database.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, visibleKeys, MOCK } from './helpers.js';

const now = Date.now();
const seed = `
window.__uid = 'u2';
${MOCK}
__store.set('strokes/u1', { s: {
  old:   { f: 10, c: '#ff0000', w: 4, b: 0, p: [400, 150, 450, 160], t: ${now - 600000} },
  fresh: { f: 10, c: '#00ff00', w: 4, b: 0, p: [400, 120, 450, 130], t: ${now - 10000} },
} });
__store.set('strokes/u3', { s: {
  reported: { f: 10, c: '#0000ff', w: 4, b: 0, p: [300, 150, 350, 160], t: ${now - 600000} },
  malformed: { f: 99, c: '<img>', p: 'x' },
} });
__store.set('mod/config', { delayMs: 120000 });
for (const r of ['a', 'b', 'c']) __store.set('reports/' + r, { r: { 'u3/reported': 1 } });
`;

const app = await openApp({ headScript: seed, viewport: { width: 900, height: 600 } });
after(() => app.close());

test('only old, unreported, well-formed marks are visible', async () => {
  await app.page.waitForFunction(() => window.__junction.state.strokes.size > 0);
  assert.deepEqual(await visibleKeys(app.page), ['u1/old']);
});

test('moderation tools are hidden from visitors', async () => {
  assert.equal(await app.page.isHidden('#btnAdmin'), true);
  assert.equal(await app.page.isHidden('[data-mode="erase"]'), true); // until "…" is opened
});

test('a mark hidden by an admin disappears', async () => {
  await app.page.evaluate(() =>
    window.claude.use('db').then(db => db.doc('mod/hidden').set({ h: { 'u1/old': true } })),
  );
  await app.page.waitForFunction(() => window.__junction.state.visibleAll.length === 0);
  assert.deepEqual(await visibleKeys(app.page), []);
});

test('no errors on the page', () => {
  assert.deepEqual(app.errors, []);
});
