// Hand-made single-stroke lettering (Latin + the Cyrillic/Kazakh letters we need) and simple drawings.
// Glyphs are polylines in a box 0..0.6 wide, 0..1 tall (y up).
const arc = (cx, cy, rx, ry, a0, a1, n = 10) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + (a1 - a0) * (i / n);
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
const P = Math.PI;
const G = {
  A: [
    [
      [0, 0],
      [0.3, 1],
      [0.6, 0],
    ],
    [
      [0.12, 0.4],
      [0.48, 0.4],
    ],
  ],
  B: [
    [[0, 0], [0, 1], [0.35, 1], ...arc(0.35, 0.76, 0.2, 0.24, P / 2, -P / 2, 6), [0, 0.52]],
    [[0, 0.52], [0.38, 0.52], ...arc(0.38, 0.26, 0.22, 0.26, P / 2, -P / 2, 6), [0, 0]],
  ],
  C: [arc(0.33, 0.5, 0.3, 0.5, P * 0.3, P * 1.7, 14)],
  D: [[[0, 0], [0, 1], [0.25, 1], ...arc(0.25, 0.5, 0.33, 0.5, P / 2, -P / 2, 10), [0, 0]]],
  E: [
    [
      [0.55, 1],
      [0, 1],
      [0, 0],
      [0.55, 0],
    ],
    [
      [0, 0.5],
      [0.42, 0.5],
    ],
  ],
  F: [
    [
      [0.55, 1],
      [0, 1],
      [0, 0],
    ],
    [
      [0, 0.5],
      [0.42, 0.5],
    ],
  ],
  G: [[...arc(0.33, 0.5, 0.3, 0.5, P * 0.25, P * 1.9, 14), [0.6, 0.45], [0.35, 0.45]]],
  H: [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0.55, 0],
      [0.55, 1],
    ],
    [
      [0, 0.5],
      [0.55, 0.5],
    ],
  ],
  I: [
    [
      [0.15, 0],
      [0.15, 1],
    ],
  ],
  K: [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0.55, 1],
      [0, 0.45],
      [0.55, 0],
    ],
  ],
  L: [
    [
      [0, 1],
      [0, 0],
      [0.5, 0],
    ],
  ],
  M: [
    [
      [0, 0],
      [0, 1],
      [0.3, 0.45],
      [0.6, 1],
      [0.6, 0],
    ],
  ],
  N: [
    [
      [0, 0],
      [0, 1],
      [0.55, 0],
      [0.55, 1],
    ],
  ],
  O: [arc(0.3, 0.5, 0.3, 0.5, 0, 2 * P, 18)],
  P: [[[0, 0], [0, 1], [0.32, 1], ...arc(0.32, 0.74, 0.24, 0.26, P / 2, -P / 2, 8), [0, 0.48]]],
  R: [
    [
      [0, 0],
      [0, 1],
      [0.32, 1],
      ...arc(0.32, 0.74, 0.24, 0.26, P / 2, -P / 2, 8),
      [0, 0.48],
      [0.2, 0.48],
      [0.58, 0],
    ],
  ],
  S: [
    [...arc(0.3, 0.75, 0.27, 0.25, P * 0.1, P * 1.5, 8), ...arc(0.3, 0.25, 0.29, 0.25, P * 0.5, -P * 0.9, 8)],
  ],
  T: [
    [
      [0, 1],
      [0.6, 1],
    ],
    [
      [0.3, 1],
      [0.3, 0],
    ],
  ],
  U: [[[0, 1], [0, 0.3], ...arc(0.28, 0.3, 0.28, 0.3, P, 2 * P, 8), [0.56, 1]]],
  V: [
    [
      [0, 1],
      [0.3, 0],
      [0.6, 1],
    ],
  ],
  W: [
    [
      [0, 1],
      [0.15, 0],
      [0.3, 0.6],
      [0.45, 0],
      [0.6, 1],
    ],
  ],
  Y: [
    [
      [0, 1],
      [0.3, 0.5],
      [0.6, 1],
    ],
    [
      [0.3, 0.5],
      [0.3, 0],
    ],
  ],
  Z: [
    [
      [0, 1],
      [0.58, 1],
      [0, 0],
      [0.6, 0],
    ],
  ],
  '!': [
    [
      [0.1, 1],
      [0.1, 0.3],
    ],
    [
      [0.1, 0.06],
      [0.1, 0],
    ],
  ],
  // Cyrillic
  Б: [[[0.55, 1], [0, 1], [0, 0], [0.32, 0], ...arc(0.32, 0.27, 0.26, 0.27, -P / 2, P / 2, 8), [0, 0.54]]],
  Д: [
    [
      [0, -0.15],
      [0, 0],
      [0.62, 0],
      [0.62, -0.15],
    ],
    [
      [0.08, 0],
      [0.18, 1],
      [0.5, 1],
      [0.5, 0],
    ],
  ],
  И: [
    [
      [0, 1],
      [0, 0],
      [0.55, 1],
      [0.55, 0],
    ],
  ],
  Л: [
    [
      [0, 0],
      [0.12, 1],
      [0.55, 1],
      [0.55, 0],
    ],
  ],
  Ы: [
    [[0, 1], [0, 0], [0.22, 0], ...arc(0.22, 0.27, 0.2, 0.27, -P / 2, P / 2, 6), [0, 0.54]],
    [
      [0.62, 1],
      [0.62, 0],
    ],
  ],
  Я: [
    [[0.55, 0], [0.55, 1], [0.25, 1], ...arc(0.25, 0.74, 0.25, 0.26, P / 2, P * 1.5, 8), [0.55, 0.48]],
    [
      [0.3, 0.48],
      [0, 0],
    ],
  ],
  У: [
    [
      [0, 1],
      [0.3, 0.42],
    ],
    [
      [0.6, 1],
      [0.1, 0],
    ],
  ],
  Х: [
    [
      [0, 1],
      [0.6, 0],
    ],
    [
      [0.6, 1],
      [0, 0],
    ],
  ],
  Қ: [
    [
      [0, 0],
      [0, 1],
    ],
    [
      [0.55, 1],
      [0, 0.45],
      [0.5, 0],
      [0.62, 0],
      [0.62, -0.15],
    ],
  ],
  Ж: [
    [
      [0.35, 0],
      [0.35, 1],
    ],
    [
      [0, 1],
      [0.35, 0.5],
      [0.7, 1],
    ],
    [
      [0, 0],
      [0.35, 0.5],
      [0.7, 0],
    ],
  ],
};
const CYR = { А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T' };

// Returns strokes: arrays of [x,y] in cm on a wall, starting at (x0,y0) with letter height h.
export function text(str, x0, y0, h, jitter = 0.03, rnd = Math.random) {
  const out = [];
  let x = x0;
  for (const ch0 of str.toUpperCase()) {
    if (ch0 === ' ') {
      x += h * 0.55;
      continue;
    }
    const g = G[ch0] || G[CYR[ch0]];
    if (!g) {
      x += h * 0.5;
      continue;
    }
    let maxX = 0;
    const slant = (rnd() - 0.5) * 0.12;
    for (const line of g) {
      out.push(
        line.map(([u, v]) => {
          maxX = Math.max(maxX, u);
          return [
            x + (u + v * slant) * h + (rnd() - 0.5) * jitter * h,
            y0 + v * h + (rnd() - 0.5) * jitter * h,
          ];
        }),
      );
    }
    x += (maxX + 0.28) * h;
  }
  return out;
}

export const shapes = {
  heart: (cx, cy, s) => [
    Array.from({ length: 41 }, (_, i) => {
      const t = (i / 40) * 2 * P;
      return [
        cx + (s * 16 * Math.sin(t) ** 3) / 16,
        cy + (s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))) / 16,
      ];
    }),
  ],
  sun: (cx, cy, r) => [
    arc(cx, cy, r, r, 0, 2 * P, 20),
    ...Array.from({ length: 10 }, (_, i) => {
      const a = (i / 10) * 2 * P;
      return [
        [cx + Math.cos(a) * r * 1.3, cy + Math.sin(a) * r * 1.3],
        [cx + Math.cos(a) * r * 1.9, cy + Math.sin(a) * r * 1.9],
      ];
    }),
  ],
  spiral: (cx, cy, r, turns = 4) => [
    Array.from({ length: turns * 24 }, (_, i) => {
      const a = (i / 24) * 2 * P;
      const rr = r * (i / (turns * 24));
      return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
    }),
  ],
  flower: (cx, cy, r) => [
    ...Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * 2 * P;
      return arc(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, r * 0.42, r * 0.42, 0, 2 * P, 12);
    }),
    arc(cx, cy, r * 0.25, r * 0.25, 0, 2 * P, 10),
    [
      [cx, cy - r * 0.3],
      [cx + r * 0.1, cy - r * 2.2],
    ],
  ],
  star: (cx, cy, r) => [
    Array.from({ length: 11 }, (_, i) => {
      const a = P / 2 + (i * 4 * P) / 5;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }),
  ],
  house: (x, y, s) => [
    [
      [x, y],
      [x, y + s],
      [x + s / 2, y + s * 1.6],
      [x + s, y + s],
      [x + s, y],
      [x, y],
    ],
    [
      [x + s * 0.4, y],
      [x + s * 0.4, y + s * 0.45],
      [x + s * 0.6, y + s * 0.45],
      [x + s * 0.6, y],
    ],
  ],
  person: (x, y, s) => [
    arc(x, y + s * 0.85, s * 0.15, s * 0.15, 0, 2 * P, 10),
    [
      [x, y + s * 0.7],
      [x, y + s * 0.3],
    ],
    [
      [x - s * 0.25, y + s * 0.55],
      [x, y + s * 0.6],
      [x + s * 0.25, y + s * 0.55],
    ],
    [
      [x - s * 0.2, y],
      [x, y + s * 0.3],
      [x + s * 0.2, y],
    ],
  ],
  wave: (x, y, len, amp, n = 4) => [
    Array.from({ length: 60 }, (_, i) => [x + (len * i) / 59, y + Math.sin((i / 59) * n * 2 * P) * amp]),
  ],
  mountains: (x, y, len, h) => [
    [
      [x, y],
      [x + len * 0.2, y + h * 0.7],
      [x + len * 0.32, y + h * 0.45],
      [x + len * 0.5, y + h],
      [x + len * 0.68, y + h * 0.5],
      [x + len * 0.8, y + h * 0.75],
      [x + len, y],
    ],
    [
      [x + len * 0.43, y + h * 0.82],
      [x + len * 0.5, y + h],
      [x + len * 0.57, y + h * 0.82],
      [x + len * 0.5, y + h * 0.86],
      [x + len * 0.43, y + h * 0.82],
    ],
  ],
  scribble: (cx, cy, r, rnd = Math.random) => [
    Array.from({ length: 70 }, (_, i) => [
      cx + Math.sin(i * 0.9 + rnd()) * r * (0.4 + rnd() * 0.6),
      cy + Math.cos(i * 1.3 + rnd()) * r * 0.6 * (0.4 + rnd() * 0.6),
    ]),
  ],
  tag: (x, y, w, rnd = Math.random) => [
    Array.from({ length: 40 }, (_, i) => [
      x + (w * i) / 39 + Math.sin(i * 1.7) * 6,
      y + Math.sin(i * 0.8 + rnd()) * 18 + (i % 7 === 0 ? 20 : 0),
    ]),
    [
      [x - 5, y - 25],
      [x + w + 10, y - 18],
    ],
  ],
  curve: (x, y, len, bend) => [
    Array.from({ length: 30 }, (_, i) => {
      const t = i / 29;
      return [x + len * t, y + Math.sin(t * P) * bend];
    }),
  ],
};

export const flat = strokes => strokes.map(line => line.flat());
