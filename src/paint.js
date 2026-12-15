// Rendering strokes onto per-face canvases.
// Stroke format (shared by all backends):
// { id, f: faceId, c: '#rrggbb', w: width cm, b: brush (0 marker, 1 spray, 2 chalk),
//   p: [x0,y0,x1,y1,...] in centimetres on the face (x along plate, y up), t: ms epoch }
import { PX_PER_M, mulberry32 } from './sculpture.js';

export const BRUSHES = ['marker', 'spray', 'chalk'];
export const MAX_POINTS = 400;

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const toPx = (face, x, y) => [(x / 100) * PX_PER_M, face.canvas.height - (y / 100) * PX_PER_M];

// Draw a whole stroke, or just the segment starting at point index `from`.
export function drawStroke(face, s, from = 0) {
  const ctx = face.ctx;
  const p = s.p;
  const n = p.length / 2;
  if (!n) return;
  const wpx = Math.max(1, (s.w / 100) * PX_PER_M);
  const color = /^#[0-9a-fA-F]{6}$/.test(s.c) ? s.c : '#ffffff';
  ctx.save();
  if (s.b === 1 || s.b === 2) {
    // spray / chalk: deterministic dots so every viewer sees the same mark
    ctx.fillStyle = color;
    const spray = s.b === 1;
    const start = Math.max(0, from - 1);
    const base = hash(String(s.id));
    for (let i = start; i < n; i++) {
      if (i + 1 >= n && n > 1) break; // segment i -> i+1; a lone point is a single dab
      const rnd = mulberry32(base + i * 7919);
      const [x0, y0] = toPx(face, p[i * 2], p[i * 2 + 1]);
      const [x1, y1] = i + 1 < n ? toPx(face, p[i * 2 + 2], p[i * 2 + 3]) : [x0, y0];
      const len = Math.hypot(x1 - x0, y1 - y0);
      const dots = Math.ceil((spray ? 10 : 6) * (1 + len / 2) * (wpx / 8));
      for (let k = 0; k < dots; k++) {
        const t = rnd();
        const ang = rnd() * Math.PI * 2;
        const rad = spray ? Math.sqrt(rnd()) * wpx : (rnd() - 0.5) * wpx * 0.9;
        const cx = x0 + (x1 - x0) * t + Math.cos(ang) * rad;
        const cy = y0 + (y1 - y0) * t + Math.sin(ang) * (spray ? rad : rad * 0.4);
        ctx.globalAlpha = spray ? 0.18 + rnd() * 0.25 : 0.35 + rnd() * 0.4;
        const r = spray ? 0.6 + rnd() * 0.9 : 0.5 + rnd() * 1.2;
        ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  } else {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = wpx;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.93;
    if (n === 1) {
      const [x, y] = toPx(face, p[0], p[1]);
      ctx.beginPath();
      ctx.arc(x, y, wpx / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      const st = Math.max(0, from - 1);
      const [sx, sy] = toPx(face, p[st * 2], p[st * 2 + 1]);
      ctx.moveTo(sx, sy);
      for (let i = st + 1; i < n; i++) {
        const [x, y] = toPx(face, p[i * 2], p[i * 2 + 1]);
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
  face.texture.needsUpdate = true;
}

export function redrawFace(face, strokes) {
  face.ctx.clearRect(0, 0, face.canvas.width, face.canvas.height);
  for (const s of strokes) drawStroke(face, s);
  face.texture.needsUpdate = true;
}

// distance (cm) from point to nearest segment of a stroke
export function strokeDistance(s, x, y) {
  const p = s.p,
    n = p.length / 2;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const ax = p[i * 2],
      ay = p[i * 2 + 1];
    if (i + 1 >= n) {
      best = Math.min(best, Math.hypot(x - ax, y - ay));
      break;
    }
    const bx = p[i * 2 + 2],
      by = p[i * 2 + 3];
    const dx = bx - ax,
      dy = by - ay,
      l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2));
    best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return best - s.w / 2;
}

// sanitise a stroke coming from shared storage (untrusted)
export function cleanStroke(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const f = Number(raw.f),
    w = Number(raw.w),
    b = Number(raw.b) || 0,
    t = Number(raw.t) || 0;
  if (!Number.isInteger(f) || f < 0 || f > 63) return null;
  if (!Array.isArray(raw.p) || raw.p.length < 2 || raw.p.length > MAX_POINTS * 2) return null;
  const p = raw.p.map(v => Math.round(Number(v))).filter(v => Number.isFinite(v));
  if (p.length % 2) p.pop();
  return {
    id: String(raw.id || '').slice(0, 40),
    f,
    c: /^#[0-9a-fA-F]{6}$/.test(raw.c) ? raw.c : '#ffffff',
    w: Math.max(0.5, Math.min(40, w || 3)),
    b: [0, 1, 2].includes(b) ? b : 0,
    p,
    t,
  };
}

// average position of a stroke's points, in cm on its face
export function strokeCentroid(s) {
  const n = s.p.length / 2;
  let x = 0,
    y = 0;
  for (let i = 0; i < n; i++) {
    x += s.p[i * 2];
    y += s.p[i * 2 + 1];
  }
  return { x: x / n, y: y / n };
}
