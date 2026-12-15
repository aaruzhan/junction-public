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

test('shows the joystick on touch screens', async () => {
  await page.tap('#btnEnter');
  assert.equal(await page.isVisible('#joy'), true);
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
});

test('no errors on the page', () => {
  assert.deepEqual(app.errors, []);
});
