// Final captures against the sandbox state left by run.mjs (one page at a time to keep the machine calm).
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = 'http://localhost:8787',
  OUT = new URL('./out/', import.meta.url).pathname;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
});
async function open(uid, { admin = false, w = 1100, h = 720, lang = 'en', video = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 1,
    ...(video ? { recordVideo: { dir: OUT, size: { width: w, height: h } } } : {}),
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('PAGE ERROR', e.message));
  page.on('crash', () => console.log('PAGE CRASH', uid));
  await page.goto(`${BASE}/?uid=${uid}&admin=${admin ? 1 : 0}&fps=0&lang=${lang}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    () => window.__junction?.sim?.ready() && window.__junction.state.strokes.size > 0,
    null,
    { timeout: 120000 },
  );
  await sleep(2500);
  await page.evaluate(() => {
    document.getElementById('intro').hidden = true;
  });
  return { page, ctx };
}
const res = {};
if (!process.env.ONLY_VIDEO) {
  // 1. the main wall after moderation, from the same spot as the earlier wall shots
  let v = await open('observer', { w: 960, h: 600 });
  await v.page.evaluate(() => {
    const w = window.__junction.walker;
    w.x = 2.4;
    w.z = 15.4;
    w.yaw = 0.12;
    w.pitch = 0.02;
    w.apply();
  });
  await sleep(2000);
  await v.page.screenshot({ path: OUT + 'wall-5-after-admin.png' });
  res.observerFinal = await v.page.evaluate(() => window.__junction.state.visibleAll.length);
  await v.ctx.close();
  // 2. late joiner tour of every wall that has marks
  v = await open('zhanna', { lang: 'kk' });
  res.faceCounts = await v.page.evaluate(() => {
    const c = {};
    window.__junction.state.visibleAll.forEach(s => {
      c[s.f] = (c[s.f] || 0) + 1;
    });
    return c;
  });
  res.lateVisible = await v.page.evaluate(() => window.__junction.state.visibleAll.length);
  for (const f of Object.keys(res.faceCounts).map(Number)) {
    await v.page.evaluate(face => {
      const J = window.__junction;
      const list = J.state.visibleByFace.get(face);
      const xs = [],
        ys = [];
      list.forEach(s => {
        for (let i = 0; i < s.p.length; i += 2) {
          xs.push(s.p[i]);
          ys.push(s.p[i + 1]);
        }
      });
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2,
        cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const F = J.faces[face],
        sN = cx / 100 / F.L,
        hh = Math.max(1.2, cy / 100),
        t = F.pos(sN, hh),
        n = F.nrm(sN),
        w = J.walker;
      const span = Math.max(3.4, ((Math.max(...xs) - Math.min(...xs)) / 100) * 0.75);
      w.x = t.x + n.x * span;
      w.z = t.z + n.z * span;
      w.yaw = Math.atan2(-(t.x - w.x), -(t.z - w.z));
      w.pitch = Math.atan2(hh - 1.6, span);
      w.apply();
    }, f);
    await sleep(1500);
    await v.page.screenshot({ path: `${OUT}face-${String(f).padStart(2, '0')}.png` });
  }
  await v.page.evaluate(() => window.__junction.sim.enterCinema('overview'));
  await sleep(3000);
  await v.page.screenshot({ path: OUT + 'overview.png' });
  await v.page.evaluate(() => window.__junction.sim.exitCinema());
  await v.page.evaluate(() => window.__junction.sim.setLang('en'));
  await v.page.evaluate(() => window.__junction.sim.toggle('statsPanel'));
  await sleep(1500);
  await v.page.screenshot({ path: OUT + 'stats-panel.png' });
  res.stats = await v.page.evaluate(() => ({
    marks: document.getElementById('nMarks').textContent,
    people: document.getElementById('nPeople').textContent,
  }));
  await v.ctx.close();
}
// 3. time-lapse video
const rec = await open('recorder', { w: 960, h: 600, video: true });
await rec.page.evaluate(() => window.__junction.sim.enterCinema('timelapse'));
const dur = await rec.page.evaluate(() =>
  Math.min(60000, Math.max(10000, window.__junction.state.visibleAll.length * 180)),
);
await sleep(dur + 3000);
const vid = rec.page.video();
await rec.ctx.close();
res.video = await vid.path();
writeFileSync(OUT + 'final.json', JSON.stringify(res, null, 1));
console.log(JSON.stringify(res));
await browser.close();
