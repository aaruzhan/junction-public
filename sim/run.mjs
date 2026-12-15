// Runs scripted visitors at the same time against the sandbox and records what happens.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { text, shapes as S } from './shapes.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASE = 'http://localhost:8787';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const T0 = Date.now();
const sec = () => ((Date.now() - T0) / 1000).toFixed(0);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = s => sleep(Math.max(0, T0 + s * 1000 - Date.now()));
const events = [];
const ev = (who, what, extra = {}) => {
  const e = { t: Number(sec()), who, what, ...extra };
  events.push(e);
  console.log(`[${e.t}s] ${who}: ${what}`);
};

const browser = await chromium.launch({
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
});

async function visitor(uid, { admin = false, fps = 0.5, lang = 'en', w = 480, h = 320, video = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    ...(video ? { recordVideo: { dir: OUT, size: { width: w, height: h } } } : {}),
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => ev(uid, 'PAGE ERROR ' + e.message));
  await page.goto(`${BASE}/?uid=${uid}&admin=${admin ? 1 : 0}&fps=${fps}&lang=${lang}`, {
    waitUntil: 'domcontentloaded',
    timeout: 120000,
  });
  await page.waitForFunction(
    () => window.__junction && window.__junction.sim && window.__junction.sim.ready(),
    null,
    { timeout: 120000 },
  );
  await page.evaluate(() => {
    document.getElementById('intro').hidden = true;
  });
  return { uid, page, ctx };
}
// draw a list of strokes, one after another, like a person would
async function draw(v, face, strokes, style, gapMs = 700) {
  const keys = [];
  // lay drawings out as the person sees the wall (some faces run right-to-left in wall coordinates)
  const [dir, len] = await v.page.evaluate(
    f => [window.__junction.sim.faceDir(f), window.__junction.sim.faceLen(f)],
    face,
  );
  if (dir < 0) strokes = strokes.map(line => line.map(([x, y]) => [len - x, y]));
  await v.page.evaluate(
    ([f, s]) => {
      const p = s.flat();
      window.__junction.sim.standAt(f, p[0], p[1]);
    },
    [face, strokes[0]],
  );
  for (const st of strokes) {
    const pts = st.flat();
    keys.push(await v.page.evaluate(([f, p, o]) => window.__junction.sim.draw(f, p, o), [face, pts, style]));
    await sleep(gapMs * (0.6 + Math.random() * 0.8));
  }
  return keys;
}
const profile = (v, city, quote) =>
  v.page.evaluate(([c, q]) => window.__junction.sim.profile(c, q), [city, quote]);
const visibleKeys = v => v.page.evaluate(() => window.__junction.state.visibleAll.map(s => s.key));
const wander = async (v, seconds) => {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    await v.page.evaluate(() => {
      const w = window.__junction.walker;
      const a = Math.random() * Math.PI * 2,
        r = 6 + Math.random() * 11;
      w.x = Math.cos(a) * r;
      w.z = Math.sin(a) * r;
      w.yaw = Math.atan2(w.x, w.z);
      w.apply();
    });
    await sleep(2500);
  }
};

const results = { keys: {}, observer: [], checks: [] };
const milestone = {};
const reached = {};
const mark = name => {
  milestone[name] = Number(sec());
  (reached[name] || []).forEach(f => f());
};
const waitFor = name =>
  milestone[name] !== undefined
    ? Promise.resolve()
    : new Promise(r => (reached[name] = reached[name] || []).push(r));
const W = (c, wd, b = 0) => ({ c, w: wd, b });

// ---------------- personas ----------------
const personas = [
  async () => {
    await until(5);
    const v = await visitor('aigerim', { lang: 'kk' });
    ev('Aigerim (artist, Almaty)', 'arrives, paints the Alatau mountains and a sun');
    const k1 = await draw(v, 10, S.mountains(140, 120, 220, 110), W('#ffffff', 6, 2));
    const k2 = await draw(v, 10, S.sun(420, 250, 26), W('#f2c230', 7, 1));
    const k3 = await draw(v, 10, S.flower(300, 60, 22), W('#e23b2e', 4));
    results.keys.aigerim = [...k1, ...k2, ...k3];
    await profile(v, 'Almaty', 'Тау мен күн — Алматы осындай.');
    await sleep(20000);
    await v.ctx.close();
    ev('Aigerim', 'leaves');
  },

  async () => {
    await until(15);
    const v = await visitor('timur', { lang: 'ru' });
    ev('Timur (tagger, Almaty)', 'arrives, tags four walls');
    const keys = [];
    keys.push(
      ...(await draw(
        v,
        10,
        [...S.tag(560, 150, 110), ...text('TIMA', 570, 200, 32)],
        W('#111111', 5, 1),
        400,
      )),
    );
    keys.push(...(await draw(v, 3, S.tag(300, 130, 120), W('#111111', 5, 1), 400)));
    keys.push(
      ...(await draw(
        v,
        12,
        [...text('TIMA', 200, 150, 36), ...S.tag(200, 120, 140)],
        W('#7a4bd0', 5, 1),
        400,
      )),
    );
    keys.push(...(await draw(v, 6, S.tag(420, 140, 100), W('#111111', 5, 1), 400)));
    results.keys.timur = keys;
    await profile(v, 'Алматы', 'Наконец-то можно, и никто не ругает.');
    await sleep(10000);
    await v.ctx.close();
    ev('Timur', 'leaves');
  },

  async () => {
    await until(25);
    const v = await visitor('dana', { lang: 'kk' });
    ev('Dana (9, Shymkent, with her mum)', 'draws her house, family and a heart, low on the wall');
    const k = [];
    k.push(...(await draw(v, 10, S.house(60, 25, 45), W('#1f8fd8', 4))));
    k.push(...(await draw(v, 10, S.sun(150, 105, 12), W('#f2c230', 4))));
    k.push(...(await draw(v, 10, [...S.person(200, 25, 60), ...S.person(235, 25, 45)], W('#e46aa8', 4))));
    k.push(...(await draw(v, 10, S.heart(285, 60, 18), W('#e23b2e', 5))));
    results.keys.dana = k;
    await profile(v, 'Шымкент', 'Мен үйімді салдым');
    await sleep(15000);
    await v.ctx.close();
    ev('Dana', 'leaves');
  },

  async () => {
    await until(40);
    const v = await visitor('lukas');
    ev('Lukas (tourist, Berlin)', 'writes HELLO ALMATY');
    const k = await draw(v, 9, text('HELLO ALMATY', 120, 150, 38), W('#1f8fd8', 4), 350);
    const wobbly = await draw(v, 9, S.heart(620, 170, 22), W('#e23b2e', 4));
    await sleep(2500);
    await v.page.evaluate(() => window.__junction.sim.undo());
    ev('Lukas', 'undoes a wobbly heart and redraws it');
    const heart = await draw(v, 9, S.heart(625, 168, 24), W('#e23b2e', 5));
    results.keys.lukas = [...k, ...heart];
    results.keys.lukasUndone = wobbly;
    await profile(v, 'Berlin', 'Saw the news about the graffiti. This is a better answer.');
    await sleep(15000);
    await v.ctx.close();
    ev('Lukas', 'leaves');
  },

  async () => {
    await until(55);
    const v = await visitor('arman', { lang: 'kk' });
    ev('Arman (student, Astana)', 'writes МЕН ОСЫНДА БОЛДЫМ ("I was here")');
    results.keys.arman = await draw(v, 1, text('МЕН ОСЫНДА БОЛДЫМ', 90, 160, 34), W('#3db34a', 4), 300);
    await profile(v, 'Астана', 'Музейге бара алмадым, бірақ осында болдым.');
    await sleep(10000);
    await v.ctx.close();
    ev('Arman', 'leaves');
  },

  async () => {
    await until(70);
    const v = await visitor('olga', { lang: 'ru' });
    ev('Olga (teacher, Karaganda)', 'writes ИСКУССТВО ДЛЯ ВСЕХ ("art for everyone")');
    results.keys.olga = await draw(v, 5, text('ИСКУССТВО ДЛЯ ВСЕХ', 60, 170, 32), W('#ffffff', 4), 300);
    await profile(v, 'Караганда', 'Показала ученикам — им понравилось.');
    await sleep(10000);
    await v.ctx.close();
    ev('Olga', 'leaves');
  },

  async () => {
    await until(90);
    const v = await visitor('troll');
    ev('Troll (anonymous)', 'scribbles over Aigerim’s mountains and Lukas’ text, writes LOL');
    const scribble = await draw(v, 10, S.scribble(250, 180, 90), W('#111111', 9));
    const lol = await draw(v, 10, text('LOL', 330, 290, 60), W('#111111', 8), 300);
    const scribble2 = await draw(v, 9, S.scribble(300, 165, 120), W('#111111', 9));
    results.keys.troll = { scribble: scribble[0], lol, scribble2: scribble2[0] };
    mark('troll');
    await sleep(5000);
    await v.ctx.close();
    ev('Troll', 'leaves without saying anything');
  },

  async () => {
    await until(100);
    const v = await visitor('daniyar');
    ev('Daniyar (architect, Almaty)', 'traces curves that follow the steel');
    const k = [];
    for (let i = 0; i < 5; i++)
      k.push(...(await draw(v, 2, S.curve(60, 60 + i * 45, 680, 25 + i * 8), W('#ffffff', 2, 2), 300)));
    for (let i = 0; i < 4; i++)
      k.push(
        ...(await draw(v, 13, S.curve(80 + i * 30, 90 + i * 40, 600, -20 - i * 6), W('#00a6a0', 3, 2), 300)),
      );
    results.keys.daniyar = k;
    await profile(v, 'Almaty', 'The steel bends, so should the lines.');
    await sleep(10000);
    await v.ctx.close();
    ev('Daniyar', 'leaves');
  },

  // lurker: walks around for a while, never draws
  async () => {
    await until(10);
    const v = await visitor('bekzat');
    ev('Bekzat (lurker)', 'walks around looking, never draws');
    await wander(v, 230);
    await v.ctx.close();
    ev('Bekzat', 'leaves');
  },

  // reporters arrive once the troll's marks have passed the review window
  ...[
    ['saule', 'Almaty', 115, S.star(700, 160, 25), '#f2c230'],
    ['nurlan', 'Taraz', 125, S.wave(450, 60, 240, 12), '#1f8fd8'],
    ['ainur', 'Almaty', 135, null, null],
  ].map(([uid, city, at, shape, color]) => async () => {
    await waitFor('troll');
    await until(milestone.troll + at);
    const v = await visitor(uid, { lang: uid === 'nurlan' ? 'ru' : 'kk' });
    ev(uid, `arrives (${city})`);
    const target = results.keys.troll && results.keys.troll.scribble;
    let seen = false;
    for (let i = 0; i < 30 && !seen; i++) {
      seen = (await visibleKeys(v)).includes(target);
      if (!seen) await sleep(1000);
    }
    if (seen) {
      await v.page.evaluate(k => window.__junction.sim.report(k), target);
      ev(uid, 'reports the scribble over Aigerim’s mountains');
      if (uid === 'ainur') mark('reported');
    } else {
      ev(uid, 'could not see the scribble (already hidden)');
      if (uid === 'ainur') mark('reported');
    }
    if (uid === 'ainur' && results.keys.timur) {
      await v.page.evaluate(k => window.__junction.sim.report(k), results.keys.timur[0]);
      ev(uid, 'also reports one of Timur’s tags');
    }
    if (shape) {
      const k = await draw(v, 10, shape, W(color, 4));
      results.keys[uid] = k;
      await profile(v, city, uid === 'saule' ? 'Жақсы идея!' : 'Хорошо, что плохое быстро убирают.');
    }
    await sleep(15000);
    await v.ctx.close();
    ev(uid, 'leaves');
  }),
];

// ---------------- admin (you) ----------------
const adminRun = async () => {
  const v = await visitor('aruzhan', { admin: true, fps: 1 });
  ev('Aruzhan (admin)', 'opens the site');
  await waitFor('reported');
  await sleep(20000);
  const troll = results.keys.troll;
  for (const k of [...(troll.lol || []), troll.scribble2])
    await v.page.evaluate(key => window.__junction.sim.hide(key), k);
  ev('Aruzhan (admin)', 'hides the LOL and the second scribble (only 0–1 reports, so they were still up)');
  await sleep(3000);
  await v.page.setViewportSize({ width: 1100, height: 720 });
  await v.page.evaluate(() => window.__junction.sim.toggle('adminPanel'));
  await sleep(2500);
  await v.page.screenshot({ path: OUT + 'admin-panel.png' });
  await v.page.evaluate(() => window.__junction.sim.toggle('adminPanel'));
  results.adminView = await v.page.evaluate(() => ({
    hidden: [...window.__junction.state.hidden],
    reports: [...window.__junction.state.reportCounts],
  }));
  return v;
};

// ---------------- observer: a neutral visitor who keeps looking at the main wall ----------------
const observerRun = async () => {
  const v = await visitor('observer', { fps: 3, w: 960, h: 600 });
  const look = () =>
    v.page.evaluate(() => {
      const w = window.__junction.walker;
      w.x = 2.4;
      w.z = 15.4;
      w.yaw = 0.12;
      w.pitch = 0.02;
      w.apply();
    });
  await look();
  const snap = async name => {
    await look();
    await sleep(1500);
    await v.page.screenshot({ path: `${OUT}${name}.png` });
  };
  const measure = async () => {
    const keys = await visibleKeys(v);
    const byWho = {};
    for (const k of keys) {
      const who = k.split('/')[0];
      byWho[who] = (byWho[who] || 0) + 1;
    }
    const tk = results.keys.troll || {};
    const row = {
      t: Number(sec()),
      total: keys.length,
      byWho,
      trollScribbleVisible: keys.includes(tk.scribble),
      lolVisible: !!(tk.lol && tk.lol.some(k => keys.includes(k))),
    };
    results.observer.push(row);
    ev(
      'observer',
      `sees ${keys.length} marks ${JSON.stringify(byWho)}${row.trollScribbleVisible ? ' [troll scribble visible]' : ''}${row.lolVisible ? ' [LOL visible]' : ''}`,
    );
  };
  let stop = false;
  (async () => {
    while (!stop) {
      try {
        await measure();
      } catch {
        break;
      }
      await sleep(20000);
    }
  })();
  await until(60);
  await snap('wall-1-early');
  await until(150);
  await snap('wall-2-first-marks');
  await v.page.evaluate(() => {
    const w = window.__junction.walker;
    w.x = 0;
    w.z = 19;
    w.yaw = 0;
    w.pitch = -0.08;
    w.apply();
  });
  await sleep(2500);
  await v.page.screenshot({ path: OUT + 'visitors-walking.png' });
  await waitFor('troll');
  await until(milestone.troll + 124);
  await measure();
  await snap('wall-3-troll-visible');
  await waitFor('reported');
  await sleep(3000);
  await measure();
  await snap('wall-4-after-reports');
  await waitFor('adminHid');
  await sleep(3000);
  await measure();
  await snap('wall-5-after-admin');
  stop = true;
  return v;
};

const all = Promise.all([
  ...personas.map(p => p().catch(e => ev('sim', 'persona error ' + e.message))),
  observerRun(),
  adminRun(),
]);
const [, obs, adm] = await all.then(r => [r, r[r.length - 2], r[r.length - 1]]);

// ---------------- late joiner + final captures ----------------
await sleep(20000);
const late = await visitor('zhanna', { fps: 4, w: 1100, h: 720, lang: 'kk' });
ev('Zhanna (late joiner)', 'arrives after everyone left');
const lateKeys = await visibleKeys(late);
results.late = { visible: lateKeys.length };
const faceCounts = await late.page.evaluate(() => {
  const c = {};
  window.__junction.state.visibleAll.forEach(s => {
    c[s.f] = (c[s.f] || 0) + 1;
  });
  return c;
});
results.faceCounts = faceCounts;
for (const f of Object.keys(faceCounts)
  .map(Number)
  .sort((a, b) => faceCounts[b] - faceCounts[a])) {
  await late.page.evaluate(face => {
    const J = window.__junction;
    const list = J.state.visibleByFace.get(face);
    let xs = [],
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
      hh = cy / 100,
      t = F.pos(sN, hh),
      n = F.nrm(sN),
      w = J.walker;
    const span = Math.max(3.2, ((Math.max(...xs) - Math.min(...xs)) / 100) * 0.85);
    w.x = t.x + n.x * span;
    w.z = t.z + n.z * span;
    w.yaw = Math.atan2(-(t.x - w.x), -(t.z - w.z));
    w.pitch = Math.atan2(hh - 1.6, span);
    w.apply();
  }, f);
  await sleep(1500);
  await late.page.screenshot({ path: `${OUT}face-${String(f).padStart(2, '0')}.png` });
}
await late.page.evaluate(() => window.__junction.sim.enterCinema('overview'));
await sleep(2500);
await late.page.screenshot({ path: OUT + 'overview.png' });
await late.page.evaluate(() => window.__junction.sim.exitCinema());
await late.page.evaluate(() => window.__junction.sim.toggle('statsPanel'));
await sleep(1500);
await late.page.screenshot({ path: OUT + 'stats-panel.png' });
results.stats = await late.page.evaluate(() => ({
  marks: document.getElementById('nMarks').textContent,
  people: document.getElementById('nPeople').textContent,
}));
await late.ctx.close();
await obs.ctx.close();
await adm.ctx.close();

// ---------------- time-lapse video ----------------
const rec = await visitor('recorder', { fps: 0, w: 960, h: 600, video: true });
await rec.page.evaluate(() => window.__junction.sim.enterCinema('timelapse'));
const dur = await rec.page.evaluate(() =>
  Math.min(45000, Math.max(9000, window.__junction.state.visibleAll.length * 120)),
);
await sleep(dur + 3000);
const vid = rec.page.video();
await rec.ctx.close();
results.video = await vid.path();

results.events = events;
results.log = await (await fetch(BASE + '/log')).json();
writeFileSync(OUT + 'results.json', JSON.stringify(results, null, 1));
ev('sim', 'done');
await browser.close();
