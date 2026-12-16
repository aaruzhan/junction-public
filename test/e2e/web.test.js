// The public website build without Supabase settings falls back to offline mode, and works on phones.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, standAtWall, drag, visibleKeys } from './helpers.js';

const app = await openApp({ target: 'web', device: 'iPhone 13' });
const { page } = app;
after(() => app.close());

test('says that marks stay in this browser', async () => {
  await page.waitForSelector('#status:not([hidden])');
  assert.match(await page.textContent('#status'), /./);
  assert.equal(await page.evaluate(() => document.getElementById('status').classList.contains('warn')), true);
});

test('shows the move and look joysticks on touch screens', async () => {
  await page.tap('#btnEnter');
  assert.equal(await page.isVisible('#joy'), true);
  assert.equal(await page.isVisible('#joyLook'), true);
});

test('drawing works offline', async () => {
  await standAtWall(page);
  await page.tap('[data-mode="draw"]');
  const { width, height } = page.viewportSize();
  await drag(page, [
    [width * 0.4, height * 0.45],
    [width * 0.5, height * 0.5],
    [width * 0.6, height * 0.45],
  ]);
  await page.waitForFunction(() => window.__junction.state.visibleAll.length === 1);
  assert.match((await visibleKeys(page))[0], /^local\//);
  // the first mark asks for a profile: skip it
  await page.waitForSelector('#profile', { state: 'visible' });
  await page.tap('#pSkip');
});

test('Report on your own mark says so, and Remove takes it away', async () => {
  const { width, height } = page.viewportSize();
  await page.tap('#btnMore');
  await page.tap('[data-mode="report"]');
  await page.tap('body', { position: { x: width * 0.5, y: height * 0.5 } });
  await page.waitForFunction(() => /your own mark/i.test(document.getElementById('toast').textContent));
  assert.equal(await page.isVisible('[data-mode="erase"]'), true);
  await page.tap('[data-mode="erase"]');
  await page.tap('body', { position: { x: width * 0.5, y: height * 0.5 } });
  await page.waitForFunction(() => window.__junction.state.visibleAll.length === 0);
  await page.tap('#btnMore'); // close "…" again, back to walking
});

test('the header is one compact row on a phone', async () => {
  const h = await page.evaluate(
    () => document.querySelector('header.top .right').getBoundingClientRect().height,
  );
  assert.ok(h < 56, `header controls are ${h}px tall`);
  const right = await page.evaluate(
    () => document.querySelector('header.top .right').getBoundingClientRect().right,
  );
  assert.ok(right <= page.viewportSize().width, `header ends at ${right}px, off screen`);
});

test('you can wipe your offline marks', async () => {
  // draw one again (the test above removed the first)
  await standAtWall(page);
  await page.tap('[data-mode="draw"]');
  const { width, height } = page.viewportSize();
  await drag(page, [
    [width * 0.4, height * 0.45],
    [width * 0.5, height * 0.5],
    [width * 0.6, height * 0.45],
  ]);
  await page.waitForFunction(() => window.__junction.state.visibleAll.length === 1);
  await page.tap('[data-mode="walk"]');
  await page.evaluate(() => document.getElementById('aboutLink').click());
  await page.tap('#btnDeleteMine');
  await page.tap('#btnDeleteMine');
  await page.waitForFunction(() => window.__junction.state.visibleAll.length === 0);
  await page.tap('#aboutClose');
});

test('Walk and Draw are the main actions; Report is behind "…"', async () => {
  assert.equal(await page.isVisible('[data-mode="report"]'), false);
  await page.tap('#btnMore');
  assert.equal(await page.isVisible('[data-mode="report"]'), true);
  await page.tap('#btnMore');
  assert.equal(await page.isVisible('[data-mode="report"]'), false);
});

test('other visitors show only with Others on, and a blink in the list does not make them vanish', async () => {
  const ghosts = () =>
    page.evaluate(() =>
      [...window.__junction.ghosts.entries()].map(([id, g]) => [id, g.mesh.visible, !!g.missing]),
    );
  await page.evaluate(() =>
    window.__junction.setPeers([
      { id: 'a', p: [2, 12, 1.6], hue: 120 },
      { id: 'b', p: [-2, 12, 5], hue: 30 },
    ]),
  );
  assert.deepEqual(await ghosts(), [
    ['a', false, false],
    ['b', false, false],
  ]);
  await page.tap('#btnOthers');
  assert.equal(await page.getAttribute('#btnOthers', 'aria-pressed'), 'true');
  await page.waitForFunction(() => [...window.__junction.ghosts.values()].every(g => g.mesh.visible));
  assert.match(await page.textContent('#btnOthers'), /2/);
  // b drops out of one update: still shown for a moment, then removed
  await page.evaluate(() => window.__junction.setPeers([{ id: 'a', p: [2.5, 12, 1.6], hue: 120 }]));
  assert.deepEqual(
    (await ghosts()).map(g => g[0]),
    ['a', 'b'],
  );
  await page.waitForFunction(() => window.__junction.ghosts.size === 1, null, { timeout: 30000 });
  await page.tap('#btnOthers');
  await page.evaluate(() => window.__junction.setPeers([]));
  assert.equal(await page.evaluate(() => window.__junction.ghosts.size), 0);
});

test('no errors on the page', () => {
  assert.deepEqual(app.errors, []);
});
