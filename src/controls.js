// First-person walking: keyboard, drag-to-look, on-screen joystick, simple collision.
export const EYE = 1.6;
export const TOP = 4.4; // highest eye level: a little above the 4 m plates, so you can reach their top edge
const CLIMB = 1.2; // m/s going up or down
const RADIUS = 0.38;
const SPEED = 2.4; // m/s walking
const BOUND = 22; // keep visitors in the hall

export class Walker {
  constructor(camera, colliders) {
    this.camera = camera;
    this.colliders = colliders;
    // start somewhere random around the sculpture, outside the outer plates, facing the centre
    const a = Math.random() * Math.PI * 2;
    this.x = Math.sin(a) * 17;
    this.z = Math.cos(a) * 17;
    this.yaw = a;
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
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - dy * 0.0042));
    this.apply();
  }

  update(dt) {
    if (!this.enabled) return;
    const k = this.keys;
    let f = 0,
      s = 0,
      turn = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyA')) s -= 1;
    if (k.has('KeyD')) s += 1;
    if (k.has('ArrowLeft')) turn += 1;
    if (k.has('ArrowRight')) turn -= 1;
    f += -this.joy.y;
    s += this.joy.x;
    this.yaw += turn * dt * 1.8 - this.turn.x * dt * 2.2;
    if (this.turn.y) this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - this.turn.y * dt * 1.4));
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
    [nx, nz] = this.collide(nx, nz);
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
  const R = 46;
  el.addEventListener('pointerdown', e => {
    id = e.pointerId;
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
