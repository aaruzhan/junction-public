import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomStart } from '../../src/controls.js';
import { mulberry32 } from '../../src/sculpture.js';

// a stand-in for the sculpture (which needs a browser to build): a ring of wall at 8.6 m with four gaps,
// and a cross of walls through the middle
const colliders = [];
for (let k = 0; k < 64; k++) {
  if (k % 16 < 2) continue; // gaps
  const a = (k / 64) * Math.PI * 2,
    b = ((k + 1) / 64) * Math.PI * 2;
  colliders.push({
    ax: Math.cos(a) * 8.6,
    az: Math.sin(a) * 8.6,
    bx: Math.cos(b) * 8.6,
    bz: Math.sin(b) * 8.6,
  });
}
colliders.push({ ax: -6, az: 0, bx: 6, bz: 0 }, { ax: 0, az: -6, bx: 0, bz: 6 });

test('random starts are clear of the plates, and often inside the sculpture', () => {
  const rnd = mulberry32(42);
  let inside = 0;
  for (let i = 0; i < 200; i++) {
    const { x, z, yaw } = randomStart(colliders, rnd);
    const r = Math.hypot(x, z);
    assert.ok(r <= 17.01, `start ${x},${z} is outside the hall`);
    assert.ok(Number.isFinite(yaw));
    for (const c of colliders) {
      const dx = c.bx - c.ax,
        dz = c.bz - c.az;
      const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / (dx * dx + dz * dz)));
      assert.ok(Math.hypot(x - c.ax - dx * t, z - c.az - dz * t) > 1.2, `start ${x},${z} is in a plate`);
    }
    if (r < 8.6) inside++;
  }
  assert.ok(inside > 40, `only ${inside} of 200 starts inside the sculpture`);
});
