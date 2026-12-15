import * as THREE from 'three';
import { buildSculpture, makeRustTexture, makeFloorTexture } from './sculpture.js';
import { drawStroke, redrawFace, strokeDistance, MAX_POINTS } from './paint.js';
import { Walker, attachJoystick } from './controls.js';
import { T, LANGS, pickLang } from './i18n.js';
import { createLocalAdapter } from './storage/local.js';

const REACH = 3.0; // metres: you have to walk up to the wall
const AUTO_HIDE = 3; // reports before a mark is hidden for everyone
const COLORS = [
  '#ffffff',
  '#111111',
  '#e23b2e',
  '#f2c230',
  '#1f8fd8',
  '#00a6a0',
  '#3db34a',
  '#e46aa8',
  '#7a4bd0',
];
const $ = id => document.getElementById(id);
// "Алматы", "almaty" and "Almaty " count as one city in the stats
const TR = {
  а: 'a',
  ә: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  қ: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  ң: 'n',
  о: 'o',
  ө: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ұ: 'u',
  ү: 'u',
  ф: 'f',
  х: 'h',
  һ: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'y',
  і: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};
const ALIAS = {
  alma: 'almaty',
  'alma-ata': 'almaty',
  almaata: 'almaty',
  nursultan: 'astana',
  'nur-sultan': 'astana',
  karagandy: 'karaganda',
  karaganda: 'karaganda',
  chimkent: 'shymkent',
};
function cityKey(c) {
  const k = c
    .toLowerCase()
    .replace(/[\s.,]+$/g, '')
    .trim()
    .split('')
    .map(ch => TR[ch] ?? ch)
    .join('')
    .replace(/[^a-z0-9-]/g, '');
  return ALIAS[k] || k;
}
const CFG = window.JUNCTION_CONFIG || {};

export async function start(adapterFactories) {
  // ---------- language ----------
  let lang = pickLang();
  const t = (k, ...a) => {
    const v = (T[lang] || T.en)[k] ?? T.en[k];
    return typeof v === 'function' ? v(...a) : v;
  };
  function applyLang() {
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-t]').forEach(el => {
      el.textContent = t(el.dataset.t);
    });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
    $('introDelay').textContent =
      S.delayMs > 0 ? t('delayNote', Math.max(1, Math.round(S.delayMs / 60000))) : t('delayNow');
    renderStatus();
    renderPanels();
    updateHere();
  }
  document.querySelectorAll('[data-lang]').forEach(b =>
    b.addEventListener('click', () => {
      lang = b.dataset.lang;
      try {
        localStorage.setItem('junction-lang', lang);
      } catch {
        /* ignore */
      }
      applyLang();
    }),
  );

  function applyLangEarly() {
    document.querySelectorAll('[data-t]').forEach(el => {
      const v = (T[lang] || T.en)[el.dataset.t];
      if (typeof v === 'string') el.textContent = v;
    });
  }
  applyLangEarly();
  // ---------- scene ----------
  const canvas = $('gl');
  const coarse = matchMedia('(pointer: coarse)').matches;
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
  } catch (e) {
    $('loading').hidden = true;
    $('nogl').hidden = false;
    applyLangEarly();
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe7e3dd);
  scene.fog = new THREE.Fog(0xe7e3dd, 26, 62);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 200);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb6ada2, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1e0, 1.9);
  sun.position.set(-9, 22, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 1024 : 2048, coarse ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 60 });
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(60, 64),
    new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.85 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  // the hall: a soft white enclosure
  const hall = new THREE.Mesh(
    new THREE.CylinderGeometry(30, 30, 14, 64, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xf3f0ea, side: THREE.BackSide, roughness: 1 }),
  );
  hall.position.y = 7;
  scene.add(hall);

  const { group, faces, colliders } = buildSculpture(makeRustTexture());
  scene.add(group);
  const paintMeshes = faces.map(f => f.paintMesh);
  const faceByMesh = new Map(faces.map(f => [f.paintMesh, f]));

  const walker = new Walker(camera, colliders);
  if (coarse) {
    $('joy').hidden = false;
    attachJoystick($('joy'), walker);
  }

  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 80 : 70;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  new ResizeObserver(() =>
    document.documentElement.style.setProperty('--tb', $('toolbar').offsetHeight + 'px'),
  ).observe($('toolbar'));

  // ---------- state ----------
  const S = {
    strokes: new Map(),
    hidden: new Set(),
    restored: new Set(),
    banned: new Set(),
    reportCounts: new Map(),
    myReports: new Set(),
    people: [],
    delayMs: typeof CFG.delayMs === 'number' ? CFG.delayMs : 0,
    visibleByFace: new Map(),
    visibleAll: [],
  };
  const optimistic = new Map(); // my marks not yet confirmed by the backend
  let adapter = null,
    me = { id: null, isAdmin: false, canWrite: false };
  let storeState = 'connecting';

  function isVisible(s, now) {
    if (S.hidden.has(s.key)) return false;
    if (S.banned.has(s.author)) return false;
    const mine = s.author === me.id;
    if (!mine && S.myReports.has(s.key)) return false;
    if (!mine && (S.reportCounts.get(s.key) || 0) >= AUTO_HIDE && !S.restored.has(s.key)) return false;
    if (mine || me.isAdmin) return true;
    return now - s.t >= S.delayMs;
  }

  // ---------- painting the walls ----------
  const drawn = new Map(); // faceId -> keys in drawn order
  let active = null; // stroke in progress
  let cinema = null; // 'timelapse' | 'overview' | null

  function refresh() {
    const now = Date.now();
    const byFace = new Map();
    const all = [];
    for (const s of S.strokes.values()) {
      if (!isVisible(s, now) || !faces[s.f]) continue;
      all.push(s);
      if (!byFace.has(s.f)) byFace.set(s.f, []);
      byFace.get(s.f).push(s);
    }
    for (const list of byFace.values()) list.sort((a, b) => a.t - b.t || (a.key < b.key ? -1 : 1));
    all.sort((a, b) => a.t - b.t);
    S.visibleByFace = byFace;
    S.visibleAll = all;
    if (cinema === 'timelapse') return;
    for (const face of faces) {
      const list = (byFace.get(face.id) || []).slice();
      if (active && active.f === face.id) list.push(active);
      const keys = list.map(s => s.key);
      const prev = drawn.get(face.id) || [];
      let prefix = prev.length <= keys.length;
      for (let i = 0; prefix && i < prev.length; i++) if (prev[i] !== keys[i]) prefix = false;
      if (prefix) {
        for (let i = prev.length; i < list.length; i++) drawStroke(face, list[i]);
      } else redrawFace(face, list);
      drawn.set(face.id, keys);
    }
    renderPanels();
  }
  setInterval(refresh, 10000); // reveal marks whose review window has passed

  // ---------- picking ----------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hitAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(paintMeshes, false)[0];
    if (!h || !h.uv) return null;
    const face = faceByMesh.get(h.object);
    return {
      face,
      x: Math.round(h.uv.x * face.L * 1000) / 10,
      y: Math.round(h.uv.y * face.H * 1000) / 10,
      dist: h.distance,
    };
  }
  function pickStroke(h) {
    let best = null,
      bd = 10;
    for (const s of S.visibleByFace.get(h.face.id) || []) {
      const d = strokeDistance(s, h.x, h.y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  // ---------- tools ----------
  let mode = 'walk',
    color = COLORS[0],
    brush = 0,
    width = 4;
  const sw = $('swatches');
  COLORS.forEach((c, i) => {
    const b = document.createElement('button');
    b.style.background = c;
    b.setAttribute('aria-label', c);
    if (i === 0) b.classList.add('on');
    b.addEventListener('click', () => {
      color = c;
      sw.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      setMode('draw');
    });
    sw.appendChild(b);
  });
  document.querySelectorAll('[data-brush]').forEach(b =>
    b.addEventListener('click', () => {
      brush = Number(b.dataset.brush);
      document.querySelectorAll('[data-brush]').forEach(x => x.classList.toggle('on', x === b));
      setMode('draw');
    }),
  );
  $('size').addEventListener('input', e => {
    width = Number(e.target.value);
  });
  function setMode(m) {
    if (m === 'draw' && !me.canWrite) {
      toast(
        storeState === 'connecting'
          ? '…'
          : adapter && adapter.kind !== 'artifact'
            ? t('statusNoConn')
            : t('statusReadonly'),
      );
      return;
    }
    mode = m;
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    $('tools').classList.toggle('off', m !== 'draw');
    canvas.style.cursor = m === 'walk' ? 'grab' : m === 'draw' ? 'crosshair' : 'pointer';
    if (m === 'report') toast(t('reportHint'));
    if (m === 'erase') toast(t('eraseHint'));
  }
  document
    .querySelectorAll('[data-mode]')
    .forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  $('tools').classList.add('off');
  canvas.style.cursor = 'grab';

  addEventListener('keydown', e => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.key === '1') setMode('walk');
    if (e.key === '2') setMode('draw');
    if (e.key === '3') setMode('report');
    if (((e.key === 'z' || e.key === 'Z') && (e.ctrlKey || e.metaKey)) || e.key === 'u') {
      e.preventDefault();
      undo();
    }
  });

  // ---------- drawing ----------
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function beginStroke(h) {
    active = {
      id: newId(),
      key: 'active',
      author: me.id,
      f: h.face.id,
      c: color,
      w: width,
      b: brush,
      p: [Math.round(h.x), Math.round(h.y)],
      t: Date.now(),
    };
    const keys = drawn.get(h.face.id) || [];
    keys.push('active');
    drawn.set(h.face.id, keys);
    drawStroke(h.face, active);
  }
  function extendStroke(h) {
    const p = active.p,
      n = p.length / 2;
    const x = Math.round(h.x),
      y = Math.round(h.y);
    if (Math.hypot(x - p[n * 2 - 2], y - p[n * 2 - 1]) < Math.max(1, active.w * 0.3)) return;
    p.push(x, y);
    drawStroke(faces[active.f], active, n);
    if (p.length / 2 >= MAX_POINTS) {
      endStroke();
      beginStroke(h);
    }
  }
  let firstMarkThisVisit = true;
  function endStroke() {
    if (!active) return;
    const s = active;
    active = null;
    s.key = me.id + '/' + s.id;
    const keys = drawn.get(s.f) || [];
    const i = keys.lastIndexOf('active');
    if (i >= 0) keys[i] = s.key;
    S.strokes.set(s.key, s);
    optimistic.set(s.key, s);
    const { id, f, c, w, b, p, t: time } = s;
    adapter.addStroke({ id, f, c, w, b, p, t: time }).catch(err => {
      S.strokes.delete(s.key);
      optimistic.delete(s.key);
      refresh();
      toast(
        err && err.code === 'my_limit'
          ? t('limit')
          : err && err.code === 'rate_limited'
            ? t('rate')
            : err && err.code === 'invalid_argument'
              ? t('statusReadonly')
              : t('saveFail'),
      );
    });
    refresh();
    if (firstMarkThisVisit) {
      firstMarkThisVisit = false;
      if (!S.people.some(pp => pp.id === me.id))
        setTimeout(() => {
          $('profile').hidden = false;
          $('pCity').focus();
        }, 600);
    }
  }
  function undo() {
    let last = null;
    for (const s of S.strokes.values())
      if (s.author === me.id && !S.hidden.has(s.key) && (!last || s.t > last.t)) last = s;
    if (!last || !adapter) return;
    S.strokes.delete(last.key);
    optimistic.delete(last.key);
    refresh();
    adapter.deleteMyStroke(last.id).catch(() => toast(t('saveFail')));
  }
  $('btnUndo').addEventListener('click', undo);

  // ---------- pointer input ----------
  let g = null;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (g || cinema === 'timelapse') return;
    if (cinema === 'overview') {
      g = { type: 'orbit', id: e.pointerId, lx: e.clientX, ly: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    if (mode === 'draw' && e.button === 0 && me.canWrite) {
      const h = hitAt(e.clientX, e.clientY);
      if (h && h.dist <= REACH) {
        beginStroke(h);
        g = { type: 'draw', id: e.pointerId };
        return;
      }
      if (h) toast(t('tooFar'));
    }
    g = { type: 'look', id: e.pointerId, lx: e.clientX, ly: e.clientY, sx: e.clientX, sy: e.clientY };
  });
  canvas.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    if (g.type === 'draw') {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs.length ? evs : [e]) {
        const h = hitAt(ev.clientX, ev.clientY);
        if (h && active && h.face.id === active.f && h.dist <= REACH + 1) extendStroke(h);
      }
    } else if (g.type === 'look') {
      walker.look(e.clientX - g.lx, e.clientY - g.ly);
      g.lx = e.clientX;
      g.ly = e.clientY;
    } else if (g.type === 'orbit') {
      orbit.a -= (e.clientX - g.lx) * 0.006;
      orbit.e = Math.max(0.25, Math.min(1.45, orbit.e + (e.clientY - g.ly) * 0.004));
      g.lx = e.clientX;
      g.ly = e.clientY;
    }
  });
  const up = e => {
    if (!g || e.pointerId !== g.id) return;
    if (g.type === 'draw') endStroke();
    if (
      g.type === 'look' &&
      Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6 &&
      (mode === 'report' || mode === 'erase')
    ) {
      const h = hitAt(e.clientX, e.clientY);
      const s = h && pickStroke(h);
      if (!s) toast(t('nothingHere'));
      else if (mode === 'erase' && me.isAdmin) {
        S.hidden.add(s.key);
        refresh();
        adapter.setHidden(s.key, true).catch(() => toast(t('saveFail')));
      } else if (mode === 'report') {
        if (s.author === me.id) toast(t('nothingHere'));
        else {
          S.myReports.add(s.key);
          refresh();
          toast(t('reported'));
          adapter.report(s.key).catch(() => {});
        }
      }
    }
    g = null;
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', e => {
    if (g && g.type === 'draw') endStroke();
    up(e);
  });

  // ---------- toast & status ----------
  let toastTimer = 0;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }
  let sharedShown = false;
  function renderStatus() {
    const el = $('status');
    let msg = '',
      warn = false;
    if (storeState === 'connecting') msg = '…';
    else if (adapter && adapter.kind === 'local') {
      msg = t('statusLocal');
      warn = true;
    } else if (storeState === 'slow' || storeState === 'error') {
      msg = t('statusSlow');
      warn = true;
    } else if (!me.canWrite) {
      msg = adapter && adapter.kind === 'artifact' ? t('statusReadonly') : t('statusNoConn');
      warn = true;
    } else if (!sharedShown) {
      msg = t('statusShared');
      sharedShown = true;
      setTimeout(() => {
        if (!el.classList.contains('warn')) el.hidden = true;
      }, 5000);
    } else {
      el.hidden = true;
      return;
    }
    el.textContent = msg;
    el.classList.toggle('warn', warn);
    el.hidden = false;
  }

  // ---------- panels ----------
  const panels = ['statsPanel', 'adminPanel'];
  const toggle = id => {
    panels.forEach(p => {
      $(p).hidden = p === id ? !$(p).hidden : true;
    });
    renderPanels();
  };
  $('btnStats').addEventListener('click', () => toggle('statsPanel'));
  $('btnAdmin').addEventListener('click', () => toggle('adminPanel'));
  document.querySelectorAll('[data-close]').forEach(b =>
    b.addEventListener('click', () => {
      b.closest('.panel').hidden = true;
    }),
  );
  $('btnInfo').addEventListener('click', () => {
    $('intro').hidden = false;
  });
  const openAbout = e => {
    e && e.preventDefault();
    $('about').hidden = false;
  };
  $('aboutLink').addEventListener('click', openAbout);
  $('aboutClose').addEventListener('click', () => {
    $('about').hidden = true;
    if (location.hash === '#about') history.replaceState(null, '', location.pathname + location.search);
  });
  if (location.hash === '#about') openAbout();
  if (CFG.contact) {
    $('contactBox').hidden = false;
    $('contactText').textContent = String(CFG.contact);
  }
  $('btnEnter').addEventListener('click', () => {
    $('intro').hidden = true;
    canvas.focus?.();
  });

  const ago = ms => {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
    if (s < 60) return rtf.format(-Math.round(s), 'second');
    if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
    if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
    return rtf.format(-Math.round(s / 86400), 'day');
  };
  const li = text => {
    const el = document.createElement('li');
    el.textContent = text;
    return el;
  };
  function modItem(s, hiddenNow) {
    const el = document.createElement('li');
    const dot = document.createElement('span');
    dot.className = 'sw';
    dot.style.background = s.c;
    const meta = document.createElement('span');
    meta.className = 'meta';
    const n = S.reportCounts.get(s.key) || 0;
    const auto = n >= AUTO_HIDE && !S.restored.has(s.key) && !hiddenNow;
    meta.textContent = `${ago(s.t)} · ${String(s.author).slice(0, 6)}${n ? ` · ⚑ ${n}` : ''}${auto ? ` · ${t('autoHidden')}` : ''}`;
    const go = document.createElement('button');
    go.textContent = '→';
    go.title = 'Go';
    go.addEventListener('click', () => goTo(s));
    const act = document.createElement('button');
    act.textContent = hiddenNow ? t('unhide') : t('hide');
    act.addEventListener('click', () => {
      if (hiddenNow) {
        S.hidden.delete(s.key);
        S.restored.add(s.key);
      } else {
        S.hidden.add(s.key);
        S.restored.delete(s.key);
      }
      refresh();
      adapter.setHidden(s.key, !hiddenNow).catch(() => toast(t('saveFail')));
    });
    el.append(dot, meta, go);
    if (auto) {
      // auto-hidden by reports: the admin decides whether it comes back
      const back = document.createElement('button');
      back.textContent = t('restore');
      back.addEventListener('click', () => {
        S.restored.add(s.key);
        S.hidden.delete(s.key);
        refresh();
        adapter.setHidden(s.key, false).catch(() => toast(t('saveFail')));
      });
      el.append(back);
    }
    el.append(act);
    if (adapter.banAuthor && s.author !== me.id) {
      // two clicks: "Ban" then "Sure?" — hides everything this person drew and stops them drawing
      const ban = document.createElement('button');
      ban.textContent = t('ban');
      let armed = false;
      ban.addEventListener('click', () => {
        if (!armed) {
          armed = true;
          ban.textContent = t('sure');
          setTimeout(() => {
            armed = false;
            ban.textContent = t('ban');
          }, 3000);
          return;
        }
        S.banned.add(s.author);
        refresh();
        toast(t('banned'));
        adapter.banAuthor(s.author).catch(() => toast(t('saveFail')));
      });
      el.append(ban);
    }
    return el;
  }
  function renderPanels() {
    if (!$('statsPanel').hidden) {
      $('nMarks').textContent = S.visibleAll.length;
      const authors = new Set(S.visibleAll.map(s => s.author));
      S.people.forEach(p => authors.add(p.id));
      $('nPeople').textContent = authors.size;
      const cities = new Map();
      for (const p of S.people) {
        const c = String(p.city || '')
          .trim()
          .slice(0, 60);
        if (!c) continue;
        const k = cityKey(c);
        const e = cities.get(k) || { name: c.charAt(0).toLocaleUpperCase() + c.slice(1), n: 0 };
        e.n++;
        cities.set(k, e);
      }
      const cl = $('cityList');
      cl.replaceChildren();
      const top = [...cities.values()].sort((a, b) => b.n - a.n).slice(0, 12);
      if (!top.length) cl.append(li(t('none')));
      top.forEach(c => cl.append(li(`${c.name} — ${c.n}`)));
      const ql = $('quoteList');
      ql.replaceChildren();
      const qs = S.people
        .filter(p => String(p.quote || '').trim())
        .sort((a, b) => (b.t || 0) - (a.t || 0))
        .slice(0, 15);
      if (!qs.length) ql.append(li(t('none')));
      qs.forEach(p => {
        const el = li(String(p.quote).slice(0, 280));
        if (p.city) {
          const sm = document.createElement('small');
          sm.textContent = String(p.city).slice(0, 60);
          el.append(sm);
        }
        ql.append(el);
      });
      $('myId').textContent = me.id || '—';
    }
    if (!$('adminPanel').hidden && me.isAdmin) {
      $('delayIn').value = Math.round(S.delayMs / 60000);
      const now = Date.now();
      const strokes = [...S.strokes.values()];
      const fill = (id, list, hiddenNow) => {
        const el = $(id);
        el.replaceChildren();
        if (!list.length) el.append(li(t('none')));
        list.forEach(s => el.append(modItem(s, hiddenNow)));
      };
      fill(
        'repList',
        strokes
          .filter(s => (S.reportCounts.get(s.key) || 0) > 0 && !S.hidden.has(s.key))
          .sort((a, b) => S.reportCounts.get(b.key) - S.reportCounts.get(a.key))
          .slice(0, 30),
        false,
      );
      fill(
        'pendList',
        strokes
          .filter(s => now - s.t < S.delayMs && !S.hidden.has(s.key))
          .sort((a, b) => b.t - a.t)
          .slice(0, 30),
        false,
      );
      fill(
        'recentList',
        strokes
          .filter(s => !S.hidden.has(s.key))
          .sort((a, b) => b.t - a.t)
          .slice(0, 20),
        false,
      );
      fill(
        'hidList',
        [...S.hidden]
          .map(k => S.strokes.get(k) || hiddenGhosts.get(k))
          .filter(Boolean)
          .slice(0, 40),
        true,
      );
    }
  }
  const hiddenGhosts = new Map(); // keep data of hidden marks so admins can restore them

  $('btnDelay').addEventListener('click', () => {
    const m = Math.max(0, Math.min(1440, Number($('delayIn').value) || 0));
    S.delayMs = m * 60000;
    refresh();
    applyLang();
    adapter.setConfig({ delayMs: S.delayMs }).catch(() => toast(t('saveFail')));
  });

  function goTo(s) {
    const face = faces[s.f];
    let cx = 0,
      cy = 0;
    const n = s.p.length / 2;
    for (let i = 0; i < n; i++) {
      cx += s.p[i * 2];
      cy += s.p[i * 2 + 1];
    }
    const sNorm = cx / n / 100 / face.L,
      h = cy / n / 100;
    const target = face.pos(Math.min(1, Math.max(0, sNorm)), h);
    const nr = face.nrm(sNorm);
    walker.x = target.x + nr.x * 2.2;
    walker.z = target.z + nr.z * 2.2;
    walker.yaw = Math.atan2(-(target.x - walker.x), -(target.z - walker.z));
    walker.pitch = Math.atan2(h - 1.6, 2.2) * 0.8;
    walker.apply();
    if (cinema) exitCinema();
  }

  // ---------- profile ----------
  $('profileForm').addEventListener('submit', e => {
    e.preventDefault();
    const city = $('pCity').value.trim().slice(0, 60),
      quote = $('pQuote').value.trim().slice(0, 280);
    $('profile').hidden = true;
    if (city || quote) adapter.saveProfile({ city, quote, lang }).catch(() => toast(t('saveFail')));
  });
  $('pSkip').addEventListener('click', () => {
    $('profile').hidden = true;
  });

  // ---------- time-lapse & overview ----------
  const orbit = { a: 0.6, e: 0.95, r: 24 };
  let tl = null;
  function enterCinema(kind) {
    cinema = kind;
    walker.enabled = false;
    document.body.classList.add('cinema');
    $('tlbar').hidden = false;
    $('statsPanel').hidden = true;
    $('tlDate').textContent = '';
    if (kind === 'timelapse') {
      const list = S.visibleAll.slice();
      faces.forEach(f => {
        f.ctx.clearRect(0, 0, f.canvas.width, f.canvas.height);
        f.texture.needsUpdate = true;
      });
      drawn.clear();
      tl = {
        list,
        i: 0,
        start: performance.now(),
        dur: Math.min(60000, Math.max(10000, list.length * 180)),
        cam: camera.position.clone(),
        look: new THREE.Vector3(0, 1.2, 0),
      };
    }
  }
  function exitCinema() {
    cinema = null;
    tl = null;
    walker.enabled = true;
    walker.apply();
    document.body.classList.remove('cinema');
    $('tlbar').hidden = true;
    drawn.clear();
    refresh();
  }
  $('btnTimelapse').addEventListener('click', () => enterCinema('timelapse'));
  $('btnOverview').addEventListener('click', () => enterCinema('overview'));
  $('btnBack').addEventListener('click', exitCinema);
  addEventListener('keydown', e => {
    if (e.key === 'Escape' && cinema) exitCinema();
  });

  // ---------- downloads (snapshot / CSV) ----------
  let downloads = null;
  async function saveFile(filename, blob) {
    if (downloads) {
      try {
        await downloads.save({ filename, data: blob });
      } catch {
        /* declined */
      }
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $('btnSnapshot').addEventListener('click', () => {
    renderer.render(scene, camera);
    canvas.toBlob(
      b => b && saveFile(`junction-public-${new Date().toISOString().slice(0, 10)}.png`, b),
      'image/png',
    );
  });
  $('btnExport').addEventListener('click', () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [
      ['key', 'author', 'face', 'color', 'width_cm', 'brush', 'points', 'created', 'hidden', 'reports'].join(
        ',',
      ),
    ];
    for (const s of S.strokes.values())
      rows.push(
        [
          s.key,
          s.author,
          s.f,
          s.c,
          s.w,
          s.b,
          s.p.length / 2,
          new Date(s.t).toISOString(),
          S.hidden.has(s.key),
          S.reportCounts.get(s.key) || 0,
        ]
          .map(q)
          .join(','),
      );
    rows.push('', ['participant', 'city', 'quote', 'lang', 'joined'].join(','));
    for (const p of S.people)
      rows.push([p.id, p.city, p.quote, p.lang, p.t ? new Date(p.t).toISOString() : ''].map(q).join(','));
    saveFile(
      `junction-public-data-${new Date().toISOString().slice(0, 10)}.csv`,
      new Blob(['﻿' + rows.join('\n')], { type: 'text/csv' }),
    );
  });

  // ---------- presence: other visitors walking around ----------
  let room = null,
    myHue = Math.floor(Math.random() * 360);
  const ghosts = new Map();
  const ghostGeo = new THREE.CapsuleGeometry(0.22, 1.1, 4, 10);
  function ghostFor(peer) {
    let gObj = ghosts.get(peer.peer);
    if (!gObj) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x888888,
        transparent: true,
        opacity: 0.75,
        roughness: 0.5,
      });
      const mesh = new THREE.Mesh(ghostGeo, mat);
      mesh.castShadow = true;
      scene.add(mesh);
      gObj = { mesh, x: 0, z: 0, tx: 0, tz: 0 };
      ghosts.set(peer.peer, gObj);
    }
    return gObj;
  }
  let hereCount = 0;
  function updateHere() {
    if (!room && !hereCount) return;
    const n = room ? room.peers().length : hereCount;
    $('here').hidden = n < 1;
    $('here').textContent = t('here', Math.max(1, n));
  }
  let lastSent = '';
  setInterval(() => {
    if (!room) return;
    const msg = [Math.round(walker.x * 10) / 10, Math.round(walker.z * 10) / 10];
    const k = msg.join(',');
    if (k !== lastSent) {
      lastSent = k;
      room.presence({ p: msg, hue: myHue }).catch(() => {});
    }
  }, 300);

  // ---------- loop ----------
  let last = performance.now();
  // a camera spot from which nothing blocks the view of a point on a wall
  const wallMeshes = faces.map(f => f.mesh);
  const vRay = new THREE.Raycaster();
  function viewpointFor(target, nr) {
    for (const [d, y] of [
      [4.6, 6.2],
      [3.4, 4.8],
      [6.5, 7.5],
      [2.6, 3.2],
      [8.5, 9],
    ]) {
      const cam = target.clone().addScaledVector(nr, d);
      cam.y = y;
      const from = target.clone().addScaledVector(nr, 0.08);
      const dir = cam.clone().sub(from);
      const len = dir.length();
      dir.normalize();
      vRay.set(from, dir);
      vRay.far = len;
      if (!vRay.intersectObjects(wallMeshes, false).length) return cam;
    }
    const cam = target.clone().addScaledVector(nr, 3);
    cam.y = 9;
    return cam;
  }
  let lastRender = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (cinema) {
      if (!g) orbit.a += dt * 0.08;
      const orbitPos = new THREE.Vector3(
        Math.sin(orbit.a) * orbit.r * Math.cos(orbit.e),
        1.5 + Math.sin(orbit.e) * orbit.r,
        Math.cos(orbit.a) * orbit.r * Math.cos(orbit.e),
      );
      if (tl && tl.i < tl.list.length && tl.i > 0) {
        // follow the action: cut to the wall where marks are being made (each shot lasts at least 1.8 s)
        const cur = tl.list[tl.i - 1];
        if (!tl.shot || (cur.f !== tl.shot.f && now - tl.shot.at > 1800)) {
          const F = faces[cur.f];
          let cx = 0,
            cy = 0;
          const n = cur.p.length / 2;
          for (let i = 0; i < n; i++) {
            cx += cur.p[i * 2];
            cy += cur.p[i * 2 + 1];
          }
          const sN = Math.min(0.95, Math.max(0.05, cx / n / 100 / F.L));
          const target = F.pos(sN, 1.6);
          tl.shot = { f: cur.f, at: now, target, cam: viewpointFor(target, F.nrm(sN)) };
          tl.cam.copy(tl.shot.cam);
          tl.look.copy(target);
        }
        // slow push-in during the shot
        tl.cam.lerp(tl.shot.target, Math.min(1, dt * 0.04));
      } else if (tl) {
        tl.cam.lerp(orbitPos, Math.min(1, dt * 1.2));
        tl.look.lerp(new THREE.Vector3(0, 1.2, 0), Math.min(1, dt * 1.5));
      }
      if (tl) {
        camera.position.copy(tl.cam);
        camera.lookAt(tl.look);
      } else {
        camera.position.copy(orbitPos);
        camera.lookAt(0, 1.2, 0);
      }
      if (tl) {
        const k = Math.min(1, (now - tl.start) / tl.dur);
        const upto = Math.floor(k * tl.list.length);
        while (tl.i < upto) {
          const s = tl.list[tl.i++];
          drawStroke(faces[s.f], s);
        }
        const cur = tl.list[Math.max(0, tl.i - 1)];
        $('tlDate').textContent = cur
          ? new Date(cur.t).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' }) +
            ` · ${tl.i}/${tl.list.length}`
          : t('none');
      }
    } else walker.update(dt);
    for (const gObj of ghosts.values()) {
      gObj.x += (gObj.tx - gObj.x) * Math.min(1, dt * 6);
      gObj.z += (gObj.tz - gObj.z) * Math.min(1, dt * 6);
      gObj.mesh.position.set(gObj.x, 0.8, gObj.z);
      gObj.mesh.visible = !cinema;
    }
    const fps = window.__JUNCTION_SIM && window.__JUNCTION_SIM.fps;
    if (!fps || now - lastRender >= 1000 / fps) {
      renderer.render(scene, camera);
      lastRender = now;
      if (!$('loading').hidden) $('loading').hidden = true;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  applyLang();
  window.__junction = { walker, faces, state: S }; // handy for debugging and tests
  if (window.__JUNCTION_SIM) {
    // Simulation hooks: let scripted test visitors use the same code paths as real input.
    window.__junction.sim = {
      me: () => me,
      ready: () => !!adapter && storeState === 'ok',
      draw(f, pts, o = {}) {
        if (!me.canWrite || !faces[f] || pts.length < 2) return null;
        active = {
          id: newId(),
          key: 'active',
          author: me.id,
          f,
          c: o.c || '#ffffff',
          w: o.w || 4,
          b: o.b || 0,
          p: pts.map(v => Math.round(v)).slice(0, MAX_POINTS * 2),
          t: Date.now(),
        };
        const keys = drawn.get(f) || [];
        keys.push('active');
        drawn.set(f, keys);
        drawStroke(faces[f], active);
        const id = active.id;
        endStroke();
        return me.id + '/' + id;
      },
      profile(city, quote) {
        $('profile').hidden = true;
        return adapter.saveProfile({ city, quote, lang });
      },
      report(key) {
        S.myReports.add(key);
        refresh();
        return adapter.report(key);
      },
      hide(key, v = true) {
        if (v) S.hidden.add(key);
        else S.hidden.delete(key);
        refresh();
        return adapter.setHidden(key, v);
      },
      undo,
      goTo,
      enterCinema,
      exitCinema,
      toggle,
      setLang(l) {
        lang = l;
        applyLang();
      },
      standAt(f, xcm, ycm) {
        goTo({ f, p: [xcm, ycm] });
      },
      // +1 if the face's x axis runs to the right for someone standing in front of it, -1 if it runs left
      faceDir(f) {
        const F = faces[f],
          a = F.pos(0.5, 1.5),
          b = F.pos(0.51, 1.5),
          n = F.nrm(0.5);
        const right = new THREE.Vector3().crossVectors(n.clone().negate(), new THREE.Vector3(0, 1, 0));
        return b.sub(a).dot(right) >= 0 ? 1 : -1;
      },
      faceLen(f) {
        return faces[f].L * 100;
      },
    };
  }

  // ---------- connect storage ----------
  for (const make of adapterFactories) {
    try {
      adapter = await make(CFG);
    } catch (e) {
      console.warn(e);
      adapter = null;
    }
    if (adapter) break;
  }
  if (!adapter) adapter = createLocalAdapter();
  me = adapter.me;
  adapter.onReadonly = () => {
    me.canWrite = false;
    if (mode === 'draw') setMode('walk');
    renderStatus();
  };
  storeState = 'ok';
  $('btnAdmin').hidden = !me.isAdmin;
  document.querySelector('[data-mode="erase"]').hidden = !me.isAdmin;
  $('btnExport').hidden = !me.isAdmin;
  adapter.start({
    strokes(map) {
      for (const [k, s] of optimistic) {
        if (map.has(k) || Date.now() - s.t > 90000) optimistic.delete(k);
        else map.set(k, s);
      }
      S.strokes = map;
      refresh();
    },
    hidden(set, restored) {
      for (const k of set) {
        const s = S.strokes.get(k);
        if (s) hiddenGhosts.set(k, s);
      }
      S.hidden = set;
      if (restored) S.restored = restored;
      refresh();
    },
    reports(counts, mine) {
      S.reportCounts = counts;
      for (const k of mine) S.myReports.add(k);
      refresh();
    },
    people(list) {
      S.people = list;
      renderPanels();
    },
    banned(set) {
      S.banned = set;
      refresh();
    },
    here(n) {
      hereCount = n;
      updateHere();
    },
    config(c) {
      if (c && typeof c.delayMs === 'number') {
        S.delayMs = c.delayMs;
        applyLang();
        refresh();
      }
    },
    status(st) {
      storeState = st === 'ok' ? 'ok' : st;
      renderStatus();
    },
  });
  renderStatus();

  // optional capabilities (Claude artifact only)
  if (window.claude && typeof window.claude.use === 'function') {
    window.claude
      .use('downloads')
      .then(d => {
        downloads = d;
        $('btnSnapshot').hidden = !d;
        if (!d) $('btnExport').hidden = true;
      })
      .catch(() => {});
    window.claude
      .use('room')
      .then(r => {
        if (!r) return;
        room = r;
        r.onPeers(
          ch => {
            for (const p of ch.left) {
              const gObj = ghosts.get(p.peer);
              if (gObj) {
                scene.remove(gObj.mesh);
                ghosts.delete(p.peer);
              }
            }
            for (const p of ch.peers) {
              if (p.sameTab || p.kind !== 'viewer') continue;
              const pos = p.presence && Array.isArray(p.presence.p) ? p.presence.p : null;
              if (!pos || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) continue;
              const gObj = ghostFor(p);
              gObj.tx = Math.max(-30, Math.min(30, pos[0]));
              gObj.tz = Math.max(-30, Math.min(30, pos[1]));
              const hue = Number(p.presence.hue);
              if (Number.isFinite(hue)) gObj.mesh.material.color.setHSL((hue % 360) / 360, 0.55, 0.55);
            }
            updateHere();
          },
          () => {},
        );
      })
      .catch(() => {});
  } else {
    $('btnSnapshot').hidden = false;
  }
}
