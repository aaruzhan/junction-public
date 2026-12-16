import * as THREE from 'three';
import { buildSculpture, makeRustTexture, makeFloorTexture } from './sculpture.js';
import { drawStroke, redrawFace, strokeDistance, strokeCentroid, MAX_POINTS } from './paint.js';
import { Walker, attachJoystick, attachClimb, EYE, TOP } from './controls.js';
import { T, pickLang } from './i18n.js';
import { CFG, REACH, AUTO_HIDE, COLORS } from './config.js';
import { isVisible } from './visibility.js';
import { topCities } from './cities.js';
import { relativeTime, toCsv } from './format.js';
import { createLocalAdapter } from './storage/local.js';

const $ = id => document.getElementById(id);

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
    document.querySelectorAll('[data-t-aria]').forEach(el => {
      el.setAttribute('aria-label', t(el.dataset.tAria));
      if (el.closest('.climb, .modes')) el.title = t(el.dataset.tAria); // icon-only buttons get a tooltip
    });
    document.querySelectorAll('[data-lang]').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
    const names = t('colorNames') || [];
    $('swatches')
      .querySelectorAll('button')
      .forEach((b, i) => {
        const name = names[i] || COLORS[i];
        b.setAttribute('aria-label', name);
        b.title = name;
      });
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
  // Phones can drop the 3D context under memory pressure. three.js restores it when the browser
  // allows; if that does not happen quickly, offer a reload instead of a frozen picture.
  let glLostT = 0;
  canvas.addEventListener('webglcontextlost', () => {
    glLostT = setTimeout(() => ($('gllost').hidden = false), 3000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(glLostT);
    $('gllost').hidden = true;
    faces.forEach(f => (f.texture.needsUpdate = true));
  });
  $('btnReload').addEventListener('click', () => location.reload());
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
    $('joyLook').hidden = false;
    attachJoystick($('joy'), walker.joy);
    attachJoystick($('joyLook'), walker.turn);
  } else {
    // with a mouse: a small card with the keys, so nobody has to discover flying by accident
    document.body.classList.add('desk');
    let keysOpen = true;
    try {
      keysOpen = localStorage.getItem('junction-keys') !== '0';
    } catch {
      // storage blocked: show it
    }
    const showKeys = open => {
      $('keys').hidden = !open;
      $('btnKeys').hidden = open;
      try {
        localStorage.setItem('junction-keys', open ? '1' : '0');
      } catch {
        // not remembered
      }
    };
    showKeys(keysOpen);
    $('keysClose').addEventListener('click', () => showKeys(false));
    $('btnKeys').addEventListener('click', () => showKeys(true));
    // light up the keys as they are pressed, so the card teaches as you go
    const lit = (e, on) => {
      for (const k of document.querySelectorAll(`#keys kbd[data-code~="${e.code}"]`))
        k.classList.toggle('down', on);
    };
    addEventListener('keydown', e => lit(e, true));
    addEventListener('keyup', e => lit(e, false));
  }
  // up / down buttons for everyone: on a laptop too, flying should be visible, not a secret key
  $('climb').hidden = false;
  attachClimb($('btnUp'), $('btnDown'), walker);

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
  const hiddenGhosts = new Map(); // keep data of hidden marks so admins can restore them
  let adapter = null,
    me = { id: null, isAdmin: false, canWrite: false };
  let storeState = 'connecting';

  // ---------- painting the walls ----------
  const drawn = new Map(); // faceId -> keys in drawn order
  let active = null; // stroke in progress
  let cinema = null; // 'timelapse' | 'overview' | null

  function refresh() {
    const view = { ...S, me, now: Date.now() };
    const byFace = new Map();
    const all = [];
    for (const s of S.strokes.values()) {
      if (!isVisible(s, view) || !faces[s.f]) continue;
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
      // a mark that changed (e.g. resized by a migration) counts as different, so the wall is redrawn
      const keys = list.map(s =>
        s === active ? 'active' : `${s.key}|${s.w}|${s.p.length}|${s.p[0]}|${s.p[1]}`,
      );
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
  // the mark nearest to a tap (within 10 cm), optionally only among marks that pass `ok`
  function pickStroke(h, ok = () => true) {
    let best = null,
      bd = 10;
    for (const s of S.visibleByFace.get(h.face.id) || []) {
      if (!ok(s)) continue;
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
    width = 2;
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
  let drawHintShown = false;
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
    if (m === 'report' || m === 'erase') $('modes').classList.add('more'); // e.g. from the keyboard
    document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    $('tools').classList.toggle('off', m !== 'draw');
    canvas.style.cursor = m === 'walk' ? 'grab' : m === 'draw' ? 'crosshair' : 'pointer';
    if (m === 'draw' && !drawHintShown) {
      drawHintShown = true;
      toast(t('drawHint'));
    }
    if (m === 'report') toast(t('reportHint'));
    if (m === 'erase') toast(t(me.isAdmin ? 'eraseHint' : 'eraseHintMine'));
  }
  document
    .querySelectorAll('[data-mode]')
    .forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
  // reporting (and removing, for moderators) is there, but tucked away behind a small "…"
  $('btnMore').addEventListener('click', () => {
    const open = !$('modes').classList.contains('more');
    $('modes').classList.toggle('more', open);
    $('btnMore').setAttribute('aria-expanded', String(open));
    if (!open && (mode === 'report' || mode === 'erase')) setMode('walk');
  });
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
      if (!me.hasProfile && !S.people.some(pp => pp.id && pp.id === me.id))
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
      // too far: a tap (not a drag) walks you up to that spot, see pointerup
      g = {
        type: 'look',
        id: e.pointerId,
        lx: e.clientX,
        ly: e.clientY,
        sx: e.clientX,
        sy: e.clientY,
        far: h,
      };
      return;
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
    if (g.type === 'look' && g.far) {
      if (Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6) {
        goTo({ f: g.far.face.id, p: [g.far.x, g.far.y] }, { smooth: true, dist: 1.0 });
        toast(t('walkedCloser'));
      } else toast(t('tooFar'));
    }
    if (
      g.type === 'look' &&
      Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 6 &&
      (mode === 'report' || mode === 'erase')
    ) {
      const h = hitAt(e.clientX, e.clientY);
      const mine = x => x.author === me.id;
      const any = h && pickStroke(h);
      if (!any) toast(t('nothingHere'));
      else if (mode === 'erase') {
        // moderators hide any mark; everyone else removes their own
        const s = me.isAdmin ? any : pickStroke(h, mine);
        if (!s) toast(t('notYours'));
        else if (me.isAdmin && !mine(s)) {
          S.hidden.add(s.key);
          refresh();
          adapter.setHidden(s.key, true).catch(() => toast(t('saveFail')));
        } else {
          S.strokes.delete(s.key);
          optimistic.delete(s.key);
          refresh();
          adapter.deleteMyStroke(s.id).catch(() => toast(t('saveFail')));
        }
      } else if (mode === 'report') {
        const s = pickStroke(h, x => !mine(x));
        if (!s) toast(t('yourMark'));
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
    // profiles are loaded only when someone looks at them
    if (id === 'statsPanel' && !$(id).hidden && adapter?.refreshPeople)
      adapter.refreshPeople().catch(e => console.warn(e));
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
  // "Your data": the anonymous ID and a way to delete everything this visitor made
  function renderMyData() {
    const can = !!(adapter && adapter.deleteMyData && me.id);
    $('myData').hidden = !can;
    $('myId').textContent = me.id || '—';
    $('privacyWeb').hidden = !(adapter && adapter.kind === 'supabase');
    $('privacyCaptcha').hidden = !CFG.turnstileSiteKey;
  }
  const openAbout = e => {
    e && e.preventDefault();
    renderMyData();
    $('about').hidden = false;
  };
  let deleteArmed = 0;
  $('btnDeleteMine').addEventListener('click', async () => {
    const b = $('btnDeleteMine');
    if (!deleteArmed) {
      // first click arms the button, a second one within 5 seconds deletes
      b.textContent = t('sure');
      b.classList.add('armed');
      deleteArmed = setTimeout(() => {
        deleteArmed = 0;
        b.classList.remove('armed');
        b.textContent = t('deleteMine');
      }, 5000);
      return;
    }
    clearTimeout(deleteArmed);
    deleteArmed = 0;
    b.disabled = true;
    try {
      await adapter.deleteMyData();
      for (const [k, s] of S.strokes) if (s.author === me.id) S.strokes.delete(k);
      optimistic.clear();
      S.myReports.clear();
      me.hasProfile = false;
      refresh();
      toast(t('deleted'));
      // the hosted version signs out: start again with a new anonymous ID
      if (adapter.kind === 'supabase') setTimeout(() => location.reload(), 1800);
    } catch (e) {
      console.warn(e);
      toast(t('deleteFail'));
    } finally {
      b.disabled = false;
      b.classList.remove('armed');
      b.textContent = t('deleteMine');
    }
  });
  $('aboutLink').addEventListener('click', openAbout);
  $('aboutClose').addEventListener('click', () => {
    $('about').hidden = true;
    if (location.hash === '#about') history.replaceState(null, '', location.pathname + location.search);
  });
  if (location.hash === '#about') openAbout();

  // Escape closes the topmost dialog or panel. Opening one moves keyboard focus into it, and
  // closing it puts focus back where it was.
  const overlays = ['profile', 'about', 'intro', 'statsPanel', 'adminPanel'];
  let lastFocus = null;
  new MutationObserver(ms => {
    for (const m of ms) {
      const el = m.target;
      if (!overlays.includes(el.id)) continue;
      if (!el.hidden) {
        if (document.activeElement && !el.contains(document.activeElement))
          lastFocus = document.activeElement;
        const first = el.querySelector('input, textarea, .primary, button:not([hidden])');
        if (first && !coarse) setTimeout(() => first.focus({ preventScroll: true }), 30);
      } else if (lastFocus && document.contains(lastFocus) && el.contains(document.activeElement)) {
        lastFocus.focus({ preventScroll: true });
        lastFocus = null;
      } else if (el.contains(document.activeElement)) document.activeElement.blur();
    }
  }).observe(document.body, { subtree: true, attributeFilter: ['hidden'] });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const open = overlays.find(id => !$(id).hidden);
    if (!open) return;
    e.preventDefault();
    if (open === 'profile') $('pSkip').click();
    else if (open === 'about') $('aboutClose').click();
    else if (open === 'intro') $('btnEnter').click();
    else $(open).hidden = true;
  });

  // pressed state of toggle buttons, for screen readers
  const pressable = '[data-mode], [data-brush], [data-lang], #swatches button';
  const syncPressed = el => el.setAttribute('aria-pressed', el.classList.contains('on') ? 'true' : 'false');
  document.querySelectorAll(pressable).forEach(syncPressed);
  new MutationObserver(ms => ms.forEach(m => m.target.matches(pressable) && syncPressed(m.target))).observe(
    document.body,
    { subtree: true, attributeFilter: ['class'] },
  );
  if (CFG.contact) {
    $('contactBox').hidden = false;
    $('contactText').textContent = String(CFG.contact);
  }
  $('btnEnter').addEventListener('click', () => {
    $('intro').hidden = true;
    canvas.focus?.();
  });

  const ago = ms => relativeTime(ms, lang);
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
      if (typeof S.participants === 'number') $('nPeople').textContent = S.participants;
      else {
        const authors = new Set(S.visibleAll.map(s => s.author));
        S.people.forEach(p => p.id && authors.add(p.id));
        $('nPeople').textContent = authors.size;
      }
      const cl = $('cityList');
      cl.replaceChildren();
      const top = topCities(S.people);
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

  $('btnDelay').addEventListener('click', () => {
    const m = Math.max(0, Math.min(1440, Number($('delayIn').value) || 0));
    S.delayMs = m * 60000;
    refresh();
    applyLang();
    adapter.setConfig({ delayMs: S.delayMs }).catch(() => toast(t('saveFail')));
  });

  // Stand in front of a mark (or any point on a face) and look at it; smooth: walk there briefly.
  let goAnim = 0;
  function goTo(s, { smooth = false, dist = 2.2 } = {}) {
    const face = faces[s.f];
    const c = strokeCentroid(s);
    const sNorm = c.x / 100 / face.L,
      h = c.y / 100;
    const target = face.pos(Math.min(1, Math.max(0, sNorm)), h);
    const nr = face.nrm(sNorm);
    const to = { x: target.x + nr.x * dist, z: target.z + nr.z * dist };
    to.yaw = Math.atan2(-(target.x - to.x), -(target.z - to.z));
    to.y = Math.max(EYE, Math.min(TOP, h)); // rise to a high mark
    to.pitch = Math.atan2(h - to.y, dist) * 0.8;
    cancelAnimationFrame(goAnim);
    if (cinema) exitCinema();
    if (!smooth || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(walker, to);
      walker.apply();
      return;
    }
    const from = { x: walker.x, y: walker.y, z: walker.z, yaw: walker.yaw, pitch: walker.pitch };
    let dy = to.yaw - from.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy)); // turn the short way round
    const t0 = performance.now(),
      ms = 700;
    const step = now => {
      const k = Math.min(1, (now - t0) / ms),
        e = k * k * (3 - 2 * k);
      walker.x = from.x + (to.x - from.x) * e;
      walker.z = from.z + (to.z - from.z) * e;
      walker.y = from.y + (to.y - from.y) * e;
      walker.yaw = from.yaw + dy * e;
      walker.pitch = from.pitch + (to.pitch - from.pitch) * e;
      walker.apply();
      if (k < 1) goAnim = requestAnimationFrame(step);
    };
    goAnim = requestAnimationFrame(step);
  }

  // ---------- profile ----------
  $('profileForm').addEventListener('submit', e => {
    e.preventDefault();
    const city = $('pCity').value.trim().slice(0, 60),
      quote = $('pQuote').value.trim().slice(0, 280);
    $('profile').hidden = true;
    if (city || quote) {
      me.hasProfile = true;
      adapter.saveProfile({ city, quote, lang }).catch(() => toast(t('saveFail')));
    }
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
    const csv = toCsv({
      strokes: S.strokes.values(),
      hidden: S.hidden,
      reportCounts: S.reportCounts,
      people: S.people,
    });
    saveFile(
      `junction-public-data-${new Date().toISOString().slice(0, 10)}.csv`,
      new Blob([csv], { type: 'text/csv' }),
    );
  });

  // ---------- presence: other visitors walking around ----------
  let room = null,
    myHue = Math.floor(Math.random() * 360);
  // Other visitors are shown, if you want, as a clear glass sphere at head height on a thin line down to
  // the floor (so you can tell where someone stands, even when they fly): no bodies, no names.
  const ghosts = new Map();
  const headGeo = new THREE.SphereGeometry(0.14, 24, 16);
  const stemGeo = new THREE.CylinderGeometry(0.015, 0.015, 1, 8);
  stemGeo.translate(0, 0.5, 0); // grows up from the floor
  const GONE_MS = 4000; // keep someone a moment after they drop out of the list: updates can blink
  function ghostFor(id) {
    let gObj = ghosts.get(id);
    if (!gObj) {
      const headMat = new THREE.MeshStandardMaterial({
        color: 0x3b82c4,
        transparent: true,
        opacity: 0.55,
        roughness: 0.15,
        metalness: 0.1,
        depthWrite: false,
      });
      const stemMat = new THREE.MeshBasicMaterial({
        color: 0x3b82c4,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      });
      const head = new THREE.Mesh(headGeo, headMat);
      const stem = new THREE.Mesh(stemGeo, stemMat);
      const mesh = new THREE.Group();
      mesh.add(head, stem);
      mesh.visible = false;
      scene.add(mesh);
      gObj = { mesh, head, stem, x: 0, y: EYE, z: 0, tx: 0, ty: EYE, tz: 0, fresh: true, missing: 0 };
      ghosts.set(id, gObj);
    }
    return gObj;
  }
  function dropGhost(id) {
    const gObj = ghosts.get(id);
    if (!gObj) return;
    scene.remove(gObj.mesh);
    gObj.head.material.dispose();
    gObj.stem.material.dispose();
    ghosts.delete(id);
  }
  // one peer's position: [x, z] or [x, z, eye height]; their hue colours the sphere
  function placeGhost(id, pos, hue) {
    if (!Array.isArray(pos) || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) return;
    const gObj = ghostFor(id);
    gObj.missing = 0;
    gObj.tx = Math.max(-30, Math.min(30, pos[0]));
    gObj.tz = Math.max(-30, Math.min(30, pos[1]));
    gObj.ty = Number.isFinite(pos[2]) ? Math.max(EYE, Math.min(TOP, pos[2])) : EYE;
    if (gObj.fresh) [gObj.x, gObj.y, gObj.z, gObj.fresh] = [gObj.tx, gObj.ty, gObj.tz, false];
    if (Number.isFinite(Number(hue))) {
      const h = (Number(hue) % 360) / 360;
      gObj.head.material.color.setHSL(h, 0.6, 0.5); // clear colours: they show on white walls and on rust
      gObj.stem.material.color.setHSL(h, 0.6, 0.45);
    }
  }
  // the whole list at once (the website's "others" channel). Someone missing from it is only removed after
  // GONE_MS, so a blink while they move doesn't make them vanish and reappear.
  function setPeers(list) {
    const seen = new Set();
    for (const p of list.slice(0, 200)) {
      seen.add(p.id);
      placeGhost(p.id, p.p, p.hue);
    }
    const now = performance.now();
    for (const [id, gObj] of ghosts) if (!seen.has(id) && !gObj.missing) gObj.missing = now;
    if (!list.length) for (const id of [...ghosts.keys()]) dropGhost(id); // left the channel
    updateOthersCount();
  }
  function updateOthersCount() {
    const n = [...ghosts.values()].filter(g => !g.missing).length;
    $('btnOthers').textContent = showOthers && n ? `${t('others')} \u00b7 ${n}` : t('others');
  }

  // "Others" toggle: off unless you turn it on; remembered in this browser
  let showOthers = false,
    othersSession = null;
  try {
    showOthers = localStorage.getItem('junction-others') === '1';
  } catch {
    // storage blocked: just start with it off
  }
  function setOthers(on, quiet = false) {
    showOthers = on;
    $('btnOthers').classList.toggle('on', on);
    $('btnOthers').setAttribute('aria-pressed', String(on));
    try {
      localStorage.setItem('junction-others', on ? '1' : '0');
    } catch {
      // not remembered, that's fine
    }
    if (on && adapter && adapter.joinOthers && !othersSession) {
      othersSession = adapter.joinOthers(setPeers);
      lastSent = '';
    } else if (!on && othersSession) {
      othersSession.leave();
      othersSession = null;
    }
    if (on && !quiet) toast(t(adapter && adapter.joinOthers ? 'othersOnShared' : 'othersOn'));
    updateOthersCount();
  }
  $('btnOthers').addEventListener('click', () => setOthers(!showOthers));
  let hereCount = 0;
  function updateHere() {
    if (!room && !hereCount) return;
    const n = room ? room.peers().length : hereCount;
    $('here').hidden = n < 1;
    $('here').textContent = t('here', Math.max(1, n));
  }
  // where you are, for others: about four times a second while you move, nothing while you stand still
  let lastSent = '';
  setInterval(() => {
    if (!room && !othersSession) return;
    const r = v => Math.round(v * 10) / 10;
    const msg = [r(walker.x), r(walker.z), r(walker.y)];
    const k = msg.join(',');
    if (k === lastSent) return;
    lastSent = k;
    if (room) room.presence({ p: msg, hue: myHue }).catch(() => {});
    if (othersSession) othersSession.move({ p: msg, hue: myHue });
  }, 250);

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
          const sN = Math.min(0.95, Math.max(0.05, strokeCentroid(cur).x / 100 / F.L));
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
    for (const [id, gObj] of ghosts) {
      if (gObj.missing && now - gObj.missing > GONE_MS) {
        dropGhost(id);
        updateOthersCount();
        continue;
      }
      const k = Math.min(1, dt * 10); // catch up within about a tenth of a second: smooth, not laggy
      gObj.x += (gObj.tx - gObj.x) * k;
      gObj.y += (gObj.ty - gObj.y) * k;
      gObj.z += (gObj.tz - gObj.z) * k;
      gObj.mesh.position.set(gObj.x, 0, gObj.z);
      gObj.head.position.y = gObj.y - 0.1;
      gObj.stem.scale.y = Math.max(0.01, gObj.y - 0.24);
      gObj.mesh.visible = showOthers && !cinema;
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
  window.__junction = { walker, faces, state: S, ghosts, setPeers }; // handy for debugging and tests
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
  setOthers(showOthers, true);
  $('btnAdmin').hidden = !me.isAdmin;
  // everyone who can draw can remove their own marks; moderators can hide anyone's
  document.querySelector('[data-mode="erase"]').hidden = !me.isAdmin && !me.canWrite;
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
    participants(n) {
      S.participants = n;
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
      renderMyData();
    },
  });
  renderStatus();
  renderMyData();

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
            for (const p of ch.left) dropGhost(p.peer);
            for (const p of ch.peers) {
              if (p.sameTab || p.kind !== 'viewer' || !p.presence) continue;
              placeGhost(p.peer, p.presence.p, p.presence.hue);
            }
            updateOthersCount();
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
