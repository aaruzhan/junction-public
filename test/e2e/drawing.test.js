// A visitor's full session on the Claude artifact build, against an in-memory mock database.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp, standAtWall, drag, visibleKeys, MOCK } from './helpers.js';

const app = await openApp({ headScript: 'window.__admin = true;' + MOCK });
const { page } = app;
after(() => app.close());

const zigzag = Array.from({ length: 31 }, (_, i) => [500 + i * 10, 380 + (i % 2 ? 40 : -40)]);
const storedStrokes = () =>
  page.evaluate(() => Object.keys((window.__store.get('strokes/u1') || {}).s || {}).length);

test('the intro opens and closes', async () => {
  assert.equal(await page.isVisible('#intro'), true);
  await page.click('#btnEnter');
  assert.equal(await page.isHidden('#intro'), true);
});

test('drawing on a wall saves a mark and asks for a profile', async () => {
  await standAtWall(page);
  await page.click('[data-mode="draw"]');
  await page.click('#swatches button:nth-child(3)');
  await drag(page, zigzag);
  await page.waitForSelector('#profile:not([hidden])', { timeout: 5000 });
  await page.fill('#pCity', 'Almaty');
  await page.fill('#pQuote', 'Steel is for everyone');
  await page.click('#profileForm button[type=submit]');
  await page.waitForFunction(() => window.__store.has('people/u1'));
  assert.equal(await storedStrokes(), 1);
  const [key] = await visibleKeys(page);
  assert.match(key, /^u1\//);
});

test('drawing too far from the wall is refused', async () => {
  await page.evaluate(() => {
    const w = window.__junction.walker;
    Object.assign(w, { x: 0, z: 17, yaw: 0, pitch: 0 });
    w.apply();
  });
  await drag(page, zigzag.slice(0, 5));
  assert.equal(await storedStrokes(), 1);
  assert.match(await page.textContent('#toast'), /too far/i);
});

test('tapping a far wall in draw mode walks you up to it', async () => {
  const before = await page.evaluate(() => window.__junction.walker.z);
  await page.mouse.click(640, 400);
  assert.match(await page.textContent('#toast'), /drag on the wall/i);
  await page.waitForFunction(z0 => Math.abs(window.__junction.walker.z - z0) > 1, before, { timeout: 60000 });
  // then wait for the walk to finish: z the same for three checks a second apart (slow runners
  // can take a few hundred ms per frame, so a shorter gap could catch the walk mid-step)
  await page.waitForFunction(
    () => {
      const z = window.__junction.walker.z;
      window.__stillZ = window.__lastZ === z ? (window.__stillZ || 0) + 1 : 0;
      window.__lastZ = z;
      return window.__stillZ >= 2;
    },
    null,
    { polling: 1000, timeout: 60000 },
  );
  // and now drawing works from here
  await drag(page, zigzag.slice(0, 5));
  await page.waitForFunction(() => Object.keys(window.__store.get('strokes/u1').s).length === 2);
  await page.click('#btnUndo');
  await page.waitForFunction(() => Object.keys(window.__store.get('strokes/u1').s).length === 1);
});

test('spray marks are saved too, and undo removes the last one', async () => {
  await standAtWall(page);
  await page.click('[data-brush="1"]');
  await drag(
    page,
    Array.from({ length: 21 }, (_, i) => [520 + i * 12, 520 - i * 4]),
  );
  await page.waitForFunction(() => Object.keys(window.__store.get('strokes/u1').s).length === 2);
  await page.click('#btnUndo');
  await page.waitForFunction(() => Object.keys(window.__store.get('strokes/u1').s).length === 1);
  assert.equal((await visibleKeys(page)).length, 1);
});

test('stats count marks, people and cities', async () => {
  await page.click('#btnStats');
  assert.equal(await page.textContent('#nMarks'), '1');
  assert.equal(await page.textContent('#nPeople'), '1');
  assert.match(await page.textContent('#cityList'), /Almaty — 1/);
  assert.match(await page.textContent('#quoteList'), /Steel is for everyone/);
});

test('admins see the Moderate panel', async () => {
  await page.click('#btnAdmin');
  assert.equal(await page.isVisible('#adminPanel'), true);
  assert.equal(await page.locator('#recentList li').count(), 1);
});

test('the time-lapse plays and returns to walking', async () => {
  await page.click('#btnStats');
  await page.click('#btnTimelapse');
  assert.equal(await page.isVisible('#tlbar'), true);
  await page.waitForFunction(() => /1\/1/.test(document.getElementById('tlDate').textContent), null, {
    timeout: 15000,
  });
  await page.click('#btnBack');
  assert.equal(await page.isHidden('#tlbar'), true);
});

test('switching to Kazakh translates the interface', async () => {
  await page.click('.top [data-lang="kk"]');
  assert.equal(await page.getAttribute('html', 'lang'), 'kk');
  assert.notEqual(await page.textContent('[data-mode="draw"]'), 'Draw');
});

test('no errors on the page', () => {
  assert.deepEqual(app.errors, []);
});
