// First-person walking: keyboard, drag-to-look, on-screen joystick, simple collision.
export const EYE = 1.6;
export const TOP = 9; // highest eye level: well above the 4 m plates, a view from above like the museum's terrace
const PITCH = 1.5; // how far you can look up or down: almost straight (about 86°)
const CLIMB = 1.6; // m/s going up or down
const OVER = 4.4; // above this eye level you fly over the plates instead of bumping into them
const RADIUS = 0.38;
const SPEED = 2.4; // m/s walking
const BOUND = 22; // keep visitors in the hall

export class Walker {
  constructor(camera, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    // start somewhere random: around the sculpture or inside its corridors
    Object.assign(this, randomStart(colliders));
    this.y = EYE; // eye height: go up (E / Space) to draw higher on the walls
    this.rise = 0; // -1..1 from the touch buttons
    this.pitch = -0.05;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 }; // left stick: walk
    this.turn = { x: 0, y: 0 }; // right stick: look around
    this.enabled = true;
    addEventListener('keydown', e => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    this.apply();
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0042;
    this.pitch = Math.max(-PITCH, Math.min(PITCH, this.pitch - dy * 0.0042));
    this.apply();
  }

  update(dt) {
    if (!this.enabled) return;
    const k = this.keys;
    let f = 0,
      s = 0,
      turn = 0;
    if (k.has('KeyW')) f += 1;
    if (k.has('KeyS')) f -= 1;
    if (k.has('KeyA')) s -= 1;
    if (k.has('KeyD')) s += 1;
    if (k.has('ArrowLeft')) turn += 1;
    if (k.has('ArrowRight')) turn -= 1;
    f += -this.joy.y;
    s += this.joy.x;
    this.yaw += turn * dt * 1.8 - this.turn.x * dt * 2.2;
    let tilt = -this.turn.y;
    // arrows turn the head: left / right, and up / down
    if (k.has('ArrowUp')) tilt += 1;
    if (k.has('ArrowDown')) tilt -= 1;
    if (tilt) this.pitch = Math.max(-PITCH, Math.min(PITCH, this.pitch + tilt * dt * 1.4));
    const len = Math.hypot(f, s);
    if (len > 1) {
      f /= len;
      s /= len;
    }
    const run = k.has('ShiftLeft') || k.has('ShiftRight') ? 1.8 : 1;
    const sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    let up = this.rise;
    if (k.has('KeyE') || k.has('Space')) up += 1;
    if (k.has('KeyQ') || k.has('KeyC')) up -= 1;
    if (up) this.y = Math.max(EYE, Math.min(TOP, this.y + Math.sign(up) * CLIMB * dt));
    let nx = this.x + (-sin * f + cos * s) * SPEED * run * dt;
    let nz = this.z + (-cos * f - sin * s) * SPEED * run * dt;
    if (this.y < OVER) [nx, nz] = this.collide(nx, nz);
    const r = Math.hypot(nx, nz);
    if (r > BOUND) {
      nx *= BOUND / r;
      nz *= BOUND / r;
    }
    this.x = nx;
    this.z = nz;
    this.apply();
  }

  collide(x, z) {
    for (let iter = 0; iter < 3; iter++) {
      for (const c of this.colliders) {
        const dx = c.bx - c.ax,
          dz = c.bz - c.az,
          l2 = dx * dx + dz * dz;
        const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / l2));
        const px = c.ax + dx * t,
          pz = c.az + dz * t;
        const ex = x - px,
          ez = z - pz,
          d = Math.hypot(ex, ez);
        if (d < RADIUS && d > 1e-6) {
          x = px + (ex / d) * RADIUS;
          z = pz + (ez / d) * RADIUS;
        }
      }
    }
    return [x, z];
  }

  apply() {
    this.camera.position.set(this.x, this.y, this.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}

// A random place to start: anywhere between the centre and the ring outside the sculpture, clear of
// the plates, looking the way with the most open space (down a corridor rather than into a wall).
export function randomStart(colliders, rnd = Math.random) {
  const clearance = (x, z) =>
    Math.min(
      ...colliders.map(c => {
        const dx = c.bx - c.ax,
          dz = c.bz - c.az;
        const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t);
      }),
    );
  let x = 0,
    z = 17;
  for (let i = 0; i < 200; i++) {
    const a = rnd() * Math.PI * 2,
      r = 17 * rnd(); // even over the distance, not the area: about a quarter of starts land in the corridors
    x = Math.sin(a) * r;
    z = Math.cos(a) * r;
    if (clearance(x, z) > 1.2) break;
  }
  // look along the longest free line of sight (forward is -sin(yaw), -cos(yaw))
  let yaw = 0,
    best = -1;
  for (let k = 0; k < 24; k++) {
    const y = (k / 24) * Math.PI * 2;
    let d = 0.5;
    while (d < 14 && clearance(x - Math.sin(y) * d, z - Math.cos(y) * d) > 0.4) d += 0.5;
    if (d > best) [best, yaw] = [d, y];
  }
  return { x, z, yaw };
}

// Hold-to-climb buttons for touch screens
export function attachClimb(upEl, downEl, walker) {
  for (const [el, dir] of [
    [upEl, 1],
    [downEl, -1],
  ]) {
    el.addEventListener('pointerdown', e => {
      el.setPointerCapture(e.pointerId);
      walker.rise = dir;
      e.preventDefault();
    });
    const stop = () => {
      if (walker.rise === dir) walker.rise = 0;
    };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  }
}

// Virtual joystick for touch screens; `out` gets x and y in -1..1 (walker.joy to walk, walker.turn to look)
export function attachJoystick(el, out) {
  const knob = el.querySelector('.knob');
  let id = null,
    cx = 0,
    cy = 0;
  let R = 46;
  el.addEventListener('pointerdown', e => {
    id = e.pointerId;
    R = el.offsetWidth / 2 - 10; // the stick's size changes with the screen
    el.setPointerCapture(id);
    const r = el.getBoundingClientRect();
    cx = r.left + r.width / 2;
    cy = r.top + r.height / 2;
    move(e);
    e.preventDefault();
  });
  const move = e => {
    if (e.pointerId !== id) return;
    let dx = e.clientX - cx,
      dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) {
      dx *= R / d;
      dy *= R / d;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    out.x = dx / R;
    out.y = dy / R;
  };
  const end = e => {
    if (e.pointerId !== id) return;
    id = null;
    knob.style.transform = '';
    out.x = out.y = 0;
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
