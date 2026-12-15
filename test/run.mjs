import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, writeFileSync } from 'node:fs';
const mode = process.argv[2] || 'artifact';
const html = readFileSync('dist/artifact/index.html', 'utf8');
const mock = readFileSync('test/mock-claude.js', 'utf8');
const page_html =
  mode === 'mock' ? html.replace('<head>', '<head><script>window.__admin=true;' + mock + '</script>') : html;
writeFileSync('/tmp/t.html', page_html);
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => {
  if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
});
await page.goto('file:///tmp/t.html');
await page.waitForTimeout(2500);
await page.screenshot({ path: `test/${mode}-1-intro.png` });
console.log('t', Date.now() % 100000);
await page.click('#btnEnter');
await page.waitForTimeout(500);
await page.screenshot({ path: `test/${mode}-2-start.png` });
// walk forward toward the south outer plate
await page.keyboard.down('KeyW');
await page.waitForTimeout(600);
await page.keyboard.up('KeyW');
await page.evaluate(() => {
  const w = window.__junction.walker;
  w.x = 0;
  w.z = 11.2;
  w.yaw = 0;
  w.pitch = 0;
  w.apply();
});
await page.waitForTimeout(300);
await page.click('[data-mode="draw"]');
await page.click('#swatches button:nth-child(3)');
// draw a zigzag
await page.mouse.move(500, 380);
await page.mouse.down();
for (let i = 0; i <= 30; i++) await page.mouse.move(500 + i * 10, 380 + (i % 2 ? 40 : -40), { steps: 1 });
await page.mouse.up();
await page.waitForTimeout(1000);
const profileVisible = await page.isVisible('#profile');
await page.screenshot({ path: `test/${mode}-3a-profile.png` });
if (profileVisible) {
  await page.fill('#pCity', 'Almaty');
  await page.fill('#pQuote', 'Steel is for everyone');
  await page.click('#profileForm button[type=submit]');
}
// spray
await page.click('[data-brush="1"]');
await page.click('#swatches button:nth-child(4)');
await page.mouse.move(520, 520);
await page.mouse.down();
for (let i = 0; i <= 20; i++) await page.mouse.move(520 + i * 12, 520 - i * 4, { steps: 1 });
await page.mouse.up();
await page.waitForTimeout(1200);
await page.waitForTimeout(500);
await page.screenshot({ path: `test/${mode}-3-drawn.png` });
await page.click('#btnStats');
await page.waitForTimeout(400);
await page.screenshot({ path: `test/${mode}-4-stats.png` });
const stats = await page.evaluate(() => ({
  marks: document.getElementById('nMarks').textContent,
  people: document.getElementById('nPeople').textContent,
  status: document.getElementById('status').textContent,
}));
if (mode === 'mock') {
  await page.click('#btnAdmin');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `test/${mode}-5-admin.png` });
  const store = await page.evaluate(() => JSON.stringify([...window.__store.entries()]).slice(0, 600));
  console.log('STORE', store);
}
await page.click('#statsPanel [data-close]').catch(() => {});
await page.click('#btnStats');
await page.click('#btnTimelapse');
await page.waitForTimeout(4000);
await page.screenshot({ path: `test/${mode}-6-timelapse.png` });
await page.click('#btnBack');
await page.click('[data-lang="kk"]');
await page.waitForTimeout(300);
await page.screenshot({ path: `test/${mode}-7-kk.png` });
console.log('STATS', JSON.stringify(stats), 'PROFILE', profileVisible);
console.log('ERRORS', JSON.stringify(errors));
await browser.close();
