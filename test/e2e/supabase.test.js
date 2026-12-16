// The public website talking to Supabase (a fake one, see test/fixtures/fake-supabase.js): first load
// from the cached snapshot, catching up with small "what changed" queries, drawing, profiles only on
// demand, deleting your data, and recovering when anonymous sign-in is busy.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, standAtWall, drag, visibleKeys } from './helpers.js';
import { createFakeSupabase, fakeConfigScript } from '../fixtures/fake-supabase.js';

const fake = createFakeSupabase();
const early = fake.addStroke();
const app = await openApp({ target: 'web', headScript: fakeConfigScript(), setup: c => fake.install(c) });
const { page } = app;
after(() => app.close());
// waits for a condition on the fake database (test side)
const until = async (fn, ms = 30000) => {
  for (const end = Date.now() + ms; !fn(); await new Promise(r => setTimeout(r, 50)))
    if (Date.now() > end) throw new Error('timed out');
};
const waitVisible = n =>
  page.waitForFunction(k => window.__junction.state.visibleAll.length === k, n, { timeout: 30000 });

test('first load comes from the snapshot, not one big query per visitor', async () => {
  await waitVisible(1);
  assert.deepEqual(await visibleKeys(page), [`${early.author}/${early.id}`]);
  assert.ok(fake.calls.some(c => c.path === '/snapshot'));
  // the strokes queries after the snapshot only ask for what changed
  const strokeReads = fake.calls.filter(c => c.method === 'GET' && c.path === '/rest/v1/strokes');
  assert.ok(strokeReads.length > 0);
  assert.ok(
    strokeReads.every(c => /updated_at=gt\./.test(c.search)),
    'only delta reads of strokes',
  );
});

test('new marks by others appear with a glow, removed ones disappear', async () => {
  // what was already there when the page opened doesn't glow
  assert.equal(await page.evaluate(() => window.__junction.glows.length), 0);
  const later = fake.addStroke({ face: 1 });
  await waitVisible(2);
  assert.ok(
    (await page.evaluate(() => window.__junction.glows.length)) > 0,
    'a new mark by someone else glows',
  );
  await page.waitForFunction(() => window.__junction.glows.length === 0, null, { timeout: 30000 }); // then fades
  Object.assign(later, { hidden: true, updated_at: fake.stamp() });
  await waitVisible(1);
  assert.deepEqual(await visibleKeys(page), [`${early.author}/${early.id}`]);
});

test('drawing saves a mark under your anonymous id', async () => {
  await page.click('#btnEnter');
  await standAtWall(page);
  await page.click('[data-mode="draw"]');
  await drag(
    page,
    Array.from({ length: 12 }, (_, i) => [500 + i * 20, 380 + (i % 2 ? 30 : -30)]),
  );
  await page.waitForFunction(() => document.getElementById('profile').hidden === false);
  await page.fill('#pCity', 'Almaty');
  await page.fill('#pQuote', 'Steel is for everyone');
  await page.click('#profileForm button[type=submit]');
  await until(() => fake.db.people.length === 1);
  const mine = fake.db.strokes.filter(s => s.author !== early.author && !s.hidden);
  assert.equal(mine.length, 1);
  assert.equal(fake.db.people.length, 1);
  assert.equal(fake.db.people[0].id, mine[0].author);
});

test('stats load profiles only when opened, and show no ids', async () => {
  const before = fake.calls.filter(c => c.path === '/rest/v1/people_public').length;
  assert.equal(before, 0, 'profiles are not polled');
  await page.click('[data-mode="walk"]');
  await page.click('#btnStats');
  await page.waitForFunction(() => /Almaty/.test(document.getElementById('cityList').textContent));
  assert.match(await page.textContent('#quoteList'), /Steel is for everyone/);
  assert.equal(await page.textContent('#nPeople'), '2');
  const text = await page.textContent('#statsPanel');
  assert.ok(!text.includes(fake.db.people[0].id), 'no anonymous id in the public stats');
  await page.keyboard.press('Escape');
  assert.equal(await page.isHidden('#statsPanel'), true);
});

test('Escape closes dialogs', async () => {
  await page.click('#btnInfo');
  assert.equal(await page.isVisible('#intro'), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.isHidden('#intro'), true);
});

test('you can delete everything you made', async () => {
  const me = fake.db.people[0].id;
  await page.evaluate(() => {
    location.hash = 'about';
    document.getElementById('aboutLink').click();
  });
  assert.equal(await page.isVisible('#myData'), true);
  assert.equal(await page.textContent('#myId'), me);
  await page.click('#btnDeleteMine');
  assert.match(await page.textContent('#btnDeleteMine'), /sure/i); // asks first
  await Promise.all([page.waitForEvent('load', { timeout: 60000 }), page.click('#btnDeleteMine')]);
  assert.ok(fake.calls.some(c => c.path === '/rest/v1/rpc/delete_my_data' && c.uid === me));
  assert.equal(fake.db.people.length, 0);
  assert.ok(fake.db.strokes.filter(s => s.author === me).every(s => s.deleted));
  // after the reload this browser has a new anonymous id
  await page.waitForFunction(() => window.__junction && document.getElementById('loading').hidden);
  await waitVisible(1);
});

test('when sign-in is busy, you can look around and drawing turns on after a retry', async () => {
  const busy = createFakeSupabase({ failSignups: 2 });
  busy.addStroke();
  // remember that the warning was shown: on a slow machine the retries can succeed before the page
  // has finished loading, so the warning may be gone by the time the test looks
  const sawWarn = `document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('status');
    new MutationObserver(() => {
      if (!el.hidden && el.classList.contains('warn')) window.__sawWarn = true;
    }).observe(el, { attributes: true });
  });`;
  const b = await openApp({
    target: 'web',
    headScript: fakeConfigScript() + sawWarn,
    setup: c => busy.install(c),
  });
  try {
    await b.page.waitForFunction(() => window.__junction.state.visibleAll.length === 1, null, {
      timeout: 30000,
    });
    await b.page.waitForFunction(() => window.__sawWarn === true, null, { timeout: 30000 });
    // the retries succeed: the warning goes and drawing works
    await b.page.waitForFunction(() => !document.getElementById('status').classList.contains('warn'), null, {
      timeout: 30000,
    });
    await b.page.click('#btnEnter');
    await standAtWall(b.page);
    await b.page.click('[data-mode="draw"]');
    await drag(
      b.page,
      Array.from({ length: 8 }, (_, i) => [500 + i * 20, 380 + (i % 2 ? 30 : -30)]),
    );
    await b.page.waitForFunction(() => window.__junction.state.visibleAll.length === 2);
    assert.equal(busy.db.strokes.length, 2);
    assert.deepEqual(b.errors, []);
  } finally {
    await b.close();
  }
});

test('no errors on the page', () => {
  assert.deepEqual(app.errors, []);
});
