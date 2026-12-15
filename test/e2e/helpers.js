// Shared setup for the browser tests: opens a built page in headless Chromium (software WebGL).
import { chromium, devices } from 'playwright';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'junction-e2e-'));
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

export const MOCK = readFileSync(new URL('../fixtures/mock-claude.js', import.meta.url), 'utf8');

// Writes dist/<target>/index.html with `headScript` injected first in <head>, and opens it.
// `setup(context)` runs before the page opens (for request routing).
export async function openApp({ target = 'artifact', headScript = '', device, viewport, setup } = {}) {
  const html = readFileSync(`dist/${target}/index.html`, 'utf8').replace(
    '<head>',
    () => `<head><script>${headScript}</script>`,
  );
  const file = join(dir, `${target}-${Math.random().toString(36).slice(2)}.html`);
  writeFileSync(file, html);
  const browser = await chromium.launch({ args: ARGS });
  const context = await browser.newContext(
    device ? devices[device] : { viewport: viewport || { width: 1280, height: 800 } },
  );
  if (setup) await setup(context);
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  // E2E_SLOW=6 slows the CPU down six times, to see how the tests fare on a slow CI runner
  const slow = Number(process.env.E2E_SLOW);
  if (slow > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
  }
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + file);
  await page.waitForFunction(() => window.__junction && document.getElementById('loading').hidden, null, {
    timeout: 30000,
  });
  return { browser, page, errors, close: () => browser.close() };
}

// Puts the visitor in front of the south outer plate, close enough to draw (within REACH).
export async function standAtWall(page) {
  await page.evaluate(() => {
    const w = window.__junction.walker;
    Object.assign(w, { x: 0, z: 10.2, y: 1.6, yaw: 0, pitch: 0 });
    w.apply();
  });
}

export async function drag(page, points) {
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 1 });
  await page.mouse.up();
}

export const visibleKeys = page =>
  page.evaluate(() => window.__junction.state.visibleAll.map(s => s.key).sort());
