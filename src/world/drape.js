// Geometry laid on the ground: it follows the terrain under every vertex instead of standing flat
// at one height.
import * as THREE from 'three';
import { ROAD_HALF } from './terrain.js';

// A dune (or, with h 0, the surface of a pool) that follows the ground under every vertex, so no
// edge hangs in the air over a slope. It sinks away before the road and around the house plots.
export function mound(terrain, u, z, { yaw = 0, rx, rz, h = 0, lift = 0 }) {
  const RINGS = 8, SEG = 24, pos = [], idx = [], shown = [], x0 = terrain.xAt(u, z), c = Math.cos(yaw), s = Math.sin(yaw);
  for (let r = 0; r <= RINGS; r++) for (let k = 0; k < SEG; k++) {
    const t = r / RINGS, a = (k / SEG) * Math.PI * 2, px = Math.cos(a) * rx * t, pz = Math.sin(a) * rz * t;
    const x = x0 + px * c + pz * s, wz = z - px * s + pz * c, l = terrain.toLocal(x, wz);
    const clear = terrain.padAt(l.u, wz, 5) ? 0 : THREE.MathUtils.smoothstep(Math.abs(l.u), ROAD_HALF + 5, ROAD_HALF + 22);
    shown.push(clear > 0); // no faces where there is no dune
    // the rim ends just under the sand; near the road and the plots it dives deeper, so the wide
    // triangles in between can't cut through the verge
    pos.push(x, terrain.heightLocal(l.u, wz) + lift + (h ? h * clear * (1 - t * t) ** 1.4 - 0.4 - 4 * (1 - clear) : 0), wz);
  }
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < SEG; k++) {
    const a = r * SEG + k, b = r * SEG + (k + 1) % SEG;
    for (const f of [[a, b, a + SEG], [b, b + SEG, a + SEG]]) if (!h || f.every(i => shown[i])) idx.push(...f);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Height of a mound's surface at a point, or -Infinity beside it: what stands on a dune must be
// planted on its sand, not on the ground buried underneath. Read from the faces themselves.
export function moundTop(geo, x, z) {
  if (!geo.boundingBox) geo.computeBoundingBox();
  const bb = geo.boundingBox;
  if (x < bb.min.x || x > bb.max.x || z < bb.min.z || z > bb.max.z) return -Infinity;
  const p = geo.attributes.position.array, ix = geo.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d;
    const v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1];
  }
  return -Infinity;
}

// A strip across the road centred on z that follows its curve and surface: painted lines and
// lettering (read by a driver heading up the road), or water at a fixed height with `y`.
export function roadStrip(terrain, z, len, half, { y = null, lift = 0.02, dz = 0.25, du = 0.5 } = {}) {
  const nu = Math.ceil((half * 2) / du), nz = Math.max(1, Math.ceil(len / dz)), pos = [], uv = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nu; i++) {
    const u = half - (i / nu) * half * 2, zz = z - len / 2 + (j / nz) * len;
    pos.push(terrain.xAt(u, zz), y ?? terrain.heightLocal(u, zz) + lift, zz);
    uv.push(i / nu, j / nz);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
