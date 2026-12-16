// Procedural "after Serra" labyrinth: curved, torqued weathering-steel plates.
// This is an abstracted homage, not a replica of Junction (2011).
import * as THREE from 'three';

export const PLATE_HEIGHT = 4.0; // metres
export const PLATE_THICK = 0.05; // ~2 inches, like Serra's plate
export const PX_PER_M = 96; // paint canvas resolution (~1 cm per px)

// Each plate: arc of circle centred at C (radius r) between angles a0..a1,
// leaning by tilt0..tilt1 degrees (positive = leaning away from C).
function plateDefs() {
  const defs = [];
  // Inner ring: 4 plates on the diagonals, convex side facing the centre.
  for (let k = 0; k < 4; k++) {
    const dir = Math.PI / 4 + (k * Math.PI) / 2;
    const d = 3.4,
      r = 7.0,
      span = 0.58;
    const cx = Math.cos(dir) * (d + r),
      cz = Math.sin(dir) * (d + r);
    const back = dir + Math.PI; // angle from C toward the origin
    // all four twist the same way, from leaning in to leaning out: if neighbours twisted in opposite
    // directions, their tips would lean into each other and cross near the top
    defs.push({ cx, cz, r, a0: back - span, a1: back + span, tilt0: -9, tilt1: 7 });
  }
  // Outer ring: 4 longer plates on the axes, concentric with the centre.
  for (let k = 0; k < 4; k++) {
    const dir = (k * Math.PI) / 2;
    const r = 8.6,
      span = 0.56;
    defs.push({
      cx: 0,
      cz: 0,
      r,
      a0: dir - span,
      a1: dir + span,
      tilt0: k % 2 ? 6 : -8,
      tilt1: k % 2 ? -8 : 6,
    });
  }
  return defs;
}

export function buildSculpture(rustTexture) {
  const group = new THREE.Group();
  const faces = []; // paintable faces: {id, mesh(wall), paintMesh, L, H, canvas, ctx, texture}
  const colliders = []; // 2D segments [{ax,az,bx,bz}]
  const SEG = 72;
  const wallMat = new THREE.MeshStandardMaterial({
    map: rustTexture,
    roughness: 0.92,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x4a2716, roughness: 0.95, metalness: 0.1 });

  plateDefs().forEach((p, pi) => {
    const L = p.r * (p.a1 - p.a0);
    // position of the plate's mid-surface at (s, h)
    const at = (s, h, off) => {
      const a = p.a0 + (p.a1 - p.a0) * s;
      const nx = Math.cos(a),
        nz = Math.sin(a); // outward from C
      const tilt = THREE.MathUtils.degToRad(p.tilt0 + (p.tilt1 - p.tilt0) * s);
      const lean = h * Math.tan(tilt) + off;
      return new THREE.Vector3(p.cx + nx * (p.r + lean), h, p.cz + nz * (p.r + lean));
    };

    // two broad faces: side 0 = away from C, side 1 = toward C
    for (let side = 0; side < 2; side++) {
      const off = side === 0 ? PLATE_THICK / 2 : -PLATE_THICK / 2;
      const pos = [],
        uvRust = [],
        uvPaint = [],
        idx = [];
      for (let i = 0; i <= SEG; i++) {
        const s = i / SEG;
        for (let j = 0; j <= 1; j++) {
          const h = j * PLATE_HEIGHT;
          const v = at(s, h, off);
          pos.push(v.x, v.y, v.z);
          uvRust.push((s * L) / 1.6 + pi * 0.37 + side * 0.5, h / 1.6 + pi * 0.21);
          uvPaint.push(s, j);
        }
      }
      for (let i = 0; i < SEG; i++) {
        const a = i * 2,
          b = a + 1,
          c = a + 2,
          d = a + 3;
        if (side === 0) idx.push(a, c, b, b, c, d);
        else idx.push(a, b, c, b, d, c);
      }
      const gWall = new THREE.BufferGeometry();
      gWall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gWall.setAttribute('uv', new THREE.Float32BufferAttribute(uvRust, 2));
      gWall.setIndex(idx);
      gWall.computeVertexNormals();
      const gPaint = new THREE.BufferGeometry();
      gPaint.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      gPaint.setAttribute('uv', new THREE.Float32BufferAttribute(uvPaint, 2));
      gPaint.setIndex(idx);
      gPaint.computeVertexNormals();

      const mesh = new THREE.Mesh(gWall, wallMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(L * PX_PER_M);
      canvas.height = Math.round(PLATE_HEIGHT * PX_PER_M);
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      const paintMat = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        roughness: 0.6,
        metalness: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const paintMesh = new THREE.Mesh(gPaint, paintMat);
      paintMesh.renderOrder = 1;
      const id = pi * 2 + side;
      mesh.userData.faceId = id;
      group.add(mesh, paintMesh);
      const sign = side === 0 ? 1 : -1;
      const posAt = (s, h) => at(s, h, off);
      const nrm = s => {
        const a = p.a0 + (p.a1 - p.a0) * s;
        return new THREE.Vector3(Math.cos(a) * sign, 0, Math.sin(a) * sign);
      };
      faces[id] = {
        id,
        plate: pi,
        side,
        mesh,
        paintMesh,
        L,
        H: PLATE_HEIGHT,
        canvas,
        ctx,
        texture,
        pos: posAt,
        nrm,
      };
    }

    // top edge + end caps (not paintable)
    const edgePos = [],
      edgeIdx = [];
    for (let i = 0; i <= SEG; i++) {
      const s = i / SEG;
      const o = at(s, PLATE_HEIGHT, PLATE_THICK / 2),
        n = at(s, PLATE_HEIGHT, -PLATE_THICK / 2);
      edgePos.push(o.x, o.y, o.z, n.x, n.y, n.z);
    }
    for (let i = 0; i < SEG; i++) {
      const a = i * 2;
      edgeIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    for (const s of [0, 1]) {
      const pts = [
        at(s, 0, PLATE_THICK / 2),
        at(s, 0, -PLATE_THICK / 2),
        at(s, PLATE_HEIGHT, PLATE_THICK / 2),
        at(s, PLATE_HEIGHT, -PLATE_THICK / 2),
      ];
      const b = edgePos.length / 3;
      pts.forEach(v => edgePos.push(v.x, v.y, v.z));
      edgeIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    const gEdge = new THREE.BufferGeometry();
    gEdge.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
    gEdge.setIndex(edgeIdx);
    gEdge.computeVertexNormals();
    const edge = new THREE.Mesh(gEdge, edgeMat);
    edge.material.side = THREE.DoubleSide;
    edge.castShadow = true;
    group.add(edge);

    // collision polyline at roughly chest height
    let prev = at(0, 1.1, 0);
    for (let i = 1; i <= 24; i++) {
      const cur = at(i / 24, 1.1, 0);
      colliders.push({ ax: prev.x, az: prev.z, bx: cur.x, bz: cur.z });
      prev = cur;
    }
  });

  return { group, faces, colliders };
}

// ---------- procedural, tileable weathering-steel texture ----------
function periodicNoise(size, cells, seed) {
  // value noise on a periodic grid
  const rnd = mulberry32(seed);
  const g = new Float32Array(cells * cells).map(() => rnd());
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells,
        fy = (y / size) * cells;
      const x0 = Math.floor(fx),
        y0 = Math.floor(fy);
      const tx = smooth(fx - x0),
        ty = smooth(fy - y0);
      const x1 = (x0 + 1) % cells,
        y1 = (y0 + 1) % cells;
      const a = g[y0 * cells + x0],
        b = g[y0 * cells + x1],
        c = g[y1 * cells + x0],
        d = g[y1 * cells + x1];
      out[y * size + x] = (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
    }
  return out;
}
const smooth = t => t * t * (3 - 2 * t);
export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeRustTexture(size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const n1 = periodicNoise(size, 4, 11),
    n2 = periodicNoise(size, 16, 23),
    n3 = periodicNoise(size, 64, 37),
    n4 = periodicNoise(size, 128, 41);
  // vertical streaks (rain run-off): noise varying mostly along x
  const streak = periodicNoise(size, 64, 53);
  const dark = [84, 38, 20],
    mid = [134, 62, 30],
    hot = [172, 88, 44],
    pale = [156, 112, 82];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const f = n1[i] * 0.22 + n2[i] * 0.33 + n3[i] * 0.27 + n4[i] * 0.18;
      const st = streak[x]; // first row only: varies by column, giving vertical run-off streaks
      let col;
      if (f < 0.45) col = lerp3(dark, mid, f / 0.45);
      else if (f < 0.7) col = lerp3(mid, hot, (f - 0.45) / 0.25);
      else col = lerp3(hot, pale, Math.min(1, (f - 0.7) / 0.3));
      const s = 0.88 + 0.18 * st;
      img.data[i * 4] = Math.min(255, col[0] * s);
      img.data[i * 4 + 1] = Math.min(255, col[1] * s);
      img.data[i * 4 + 2] = Math.min(255, col[2] * s);
      img.data[i * 4 + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function makeFloorTexture(size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const n = periodicNoise(size, 32, 7),
    m = periodicNoise(size, 128, 9);
  for (let i = 0; i < size * size; i++) {
    const v = 196 + (n[i] - 0.5) * 18 + (m[i] - 0.5) * 10;
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v - 2;
    img.data[i * 4 + 2] = v - 6;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
