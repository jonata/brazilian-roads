// Draws the backlands planned by caatinga.js: scrub that has dropped its leaves, cacti, boulders,
// stick fences, the bridges over the dry creeks, cracked reservoirs, cisterns, goats, windmills and
// the monoliths or mesas on the horizon. Scrub is cut-out cards in the trees' atlas, fences are
// strips: a stretch of road is a handful of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, WORLD_HALF, mulberry32, smooth, vnoise } from './terrain.js';
import { FAR, LINE, PARAPET, fencedAt, openAt, outback, soilTone } from './caatinga.js';
import { floraCard, FLORA } from './flora.js';
import { Strips, hills, tint } from './countryside.js';
import { rockMaterial } from './serra.js';
import { scatterGLB, bakedModel } from '../gfx/bake.js';
import * as P from './props.js';

const STRETCH = 300;

// ---- stone ----
// Granite that has been rained on for ever: a rounded lump, flat underneath.
function boulder(v, detail) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, col = [], uv = [], s = v * 17.3;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.3 * vnoise(x * 1.1 + s, z * 1.1 + y * 0.9) + 0.1 * vnoise(x * 3 + s, z * 3 + y * 2.7) + 0.03 * vnoise(x * 9 + y * 7, z * 9 + s);
    const q = [x * n * (1 + (v % 2) * 0.35), Math.max(-0.25, y * n * (0.62 + (v % 3) * 0.12)), z * n];
    p.setXYZ(i, ...q);
    const l = 0.7 + 0.3 * smooth(-0.3, 0.7, q[1]) + 0.14 * vnoise(x * 4 + s, y * 4 + z * 3), warm = 0.5 + 0.5 * vnoise(x * 1.7, z * 1.7 + s);
    col.push(0.27 * l, (0.225 + 0.01 * warm) * l, (0.175 - 0.02 * warm) * l);
    uv.push(q[0] * 0.55 + q[1] * 0.3, q[2] * 0.55 + q[1] * 0.4);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return weld(g);
}

// Vertex normals across the seams of a geometry without an index.
function weld(g) {
  const p = g.attributes.position, sum = new Map(), key = i => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  g.computeVertexNormals();
  const n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { const k = key(i); sum.set(k, (sum.get(k) || new THREE.Vector3()).add(v.fromBufferAttribute(n, i))); }
  for (let i = 0; i < p.count; i++) { v.copy(sum.get(key(i))).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

// A mountain on its own in the plain. `mono`: a dome of bare granite streaked by the rain, as round
// Quixadá; otherwise a mesa of layered sandstone on a skirt of rubble. `ground(x, z)`: height under it.
export function peak(kind, R, H, seed, ground = () => 0, low = false) {
  const SEG = low ? 28 : 44, RINGS = low ? 12 : 18, pos = [], col = [], uv = [], idx = [], mono = kind === 'monolith';
  for (let r = 0; r <= RINGS; r++) for (let k = 0; k <= SEG; k++) {
    const t = r / RINGS, a = ((k % SEG) / SEG) * Math.PI * 2, cx = Math.cos(a), sz = Math.sin(a);
    const lobe = 1 + (mono ? 0.4 : 0.26) * vnoise(cx * 1.3 + seed, sz * 1.3) + 0.1 * vnoise(cx * 4 + seed, sz * 4);
    let rad, y;
    if (mono) {
      // steep faces under a lopsided crown, gullies worn down them, fallen blocks round the foot
      const q = Math.min(1, t / 0.84), foot = Math.max(0, t - 0.84) / 0.16, lean = 1 + 0.3 * cx * Math.cos(seed) + 0.3 * sz * Math.sin(seed);
      const gully = smooth(0.1, 0.7, vnoise(cx * 5 + seed, sz * 5) + 0.6 * vnoise(cx * 13, sz * 13 + seed) - 0.15) * smooth(0.25, 0.7, q);
      rad = R * lobe * (Math.sin(q * Math.PI / 2) ** 0.9 * (1 - 0.1 * gully) * 0.86 + foot * 0.3) + R * 0.035 * vnoise(a * 7 + seed, t * 9) * smooth(0, 0.3, t);
      y = H * (0.13 + 0.87 * Math.cos(q * Math.PI / 2) ** 0.75) * (foot ? 1 - foot : 1) * (1 - (1 - lean) * Math.sin(q * Math.PI) * 0.7) + H * 0.09 * vnoise(cx * t * 3.2 + seed, sz * t * 3.2) * (1 - foot);
      if (foot) y += H * 0.05 * vnoise(cx * 14, sz * 14 + t * 20);
    } else {
      // a flat top, a cliff in ledges and a long skirt
      const [tr, ty] = t < 0.25 ? [t / 0.25 * 0.52, 1] : t < 0.6 ? [0.52 + (t - 0.25) * 0.16, 1 - (t - 0.25) / 0.35 * 0.5] : [0.576 + (t - 0.6) / 0.4 * 0.424, 0.5 * (1 - (t - 0.6) / 0.4) ** 1.5];
      rad = R * lobe * tr * (1 + (t >= 0.25 && t < 0.62 ? 0.05 * vnoise(a * 9 + seed, t * 6) + 0.02 * Math.sign(vnoise(1, t * 26)) : 0));
      y = H * ty * (t < 0.25 ? 1 + 0.03 * vnoise(cx * t * 9 + seed, sz * t * 9) : 1);
    }
    const x = cx * rad, z = sz * rad;
    pos.push(x, y + ground(x, z) - (r === RINGS ? 5 : 1), z);
    // the seam between the last column and the first has to have the same colour
    const n1 = vnoise(cx * 9 + seed, sz * 9), n2 = vnoise(cx * 3 + y * 0.05, sz * 3 + seed);
    let c;
    if (mono) {
      const streak = smooth(-0.1, 0.5, n1) * smooth(0.1, 0.4, t) * smooth(0.95, 0.7, t), l = 0.8 - 0.5 * streak + 0.2 * n2;
      c = [0.4 * l, 0.35 * l, 0.295 * l];
      const green = smooth(0.78, 0.9, t) * 0.85; // scrub at the foot
      c = [c[0] * (1 - green) + 0.16 * green, c[1] * (1 - green) + 0.125 * green, c[2] * (1 - green) + 0.075 * green];
    } else if (t < 0.24 || t > 0.62) { const l = 0.9 + 0.25 * n2; c = [0.27 * l, 0.215 * l, 0.125 * l]; }
    else { const l = 0.85 + 0.3 * vnoise(3.7, y * 0.42 + seed) + 0.12 * n1; c = [0.47 * l, 0.25 * l, 0.135 * l]; }
    col.push(...c);
    uv.push(a * R / 9, (y + rad * 0.4) / 9);
  }
  const w = SEG + 1;
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < SEG; k++) { const a = r * w + k, b = a + w; if (r) idx.push(a, a + 1, b); idx.push(a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry();
  for (const [k, v, s] of [['position', pos, 3], ['color', col, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
  g.setIndex(idx); g.computeVertexNormals();
  // one normal on both sides of the seam
  const n = g.attributes.normal;
  for (let r = 0; r <= RINGS; r++) { const a = r * w, b = a + SEG, v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

// ---- cracked mud ----
let clay = null;
function clayMaterial() {
  if (clay) return clay;
  const N = 512, cells = 9, c = document.createElement('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), img = x.createImageData(N, N), rnd = mulberry32(5);
  const table = Array.from({ length: 4 }, () => Float32Array.from({ length: cells * cells }, rnd)), h = (i, j, k) => table[k][((j + cells) % cells) * cells + ((i + cells) % cells)];
  for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) {
    // plates between the two nearest cell centres, their rims curled up to the light
    const fx = (px / N) * cells + 0.12 * Math.sin((py / N) * 6.2832 * 7), fy = (py / N) * cells + 0.12 * Math.sin((px / N) * 6.2832 * 6), ix = Math.floor(fx), iy = Math.floor(fy);
    let a = 9, b = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const d = Math.hypot(ix + i + 0.15 + 0.7 * h(ix + i, iy + j, 1) - fx, iy + j + 0.15 + 0.7 * h(ix + i, iy + j, 2) - fy);
      if (d < a) { b = a; a = d; id = h(ix + i, iy + j, 3); } else if (d < b) b = d;
    }
    const e = b - a, crack = smooth(0.03, 0.1, e), rim = smooth(0.1, 0.16, e) * smooth(0.34, 0.2, e);
    const l = (0.16 + 0.84 * crack) * (0.84 + 0.2 * id + 0.12 * rim + 0.07 * (rnd() - 0.5)), o = (py * N + px) * 4;
    img.data[o] = 205 * l; img.data[o + 1] = 180 * l; img.data[o + 2] = 145 * l; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  return (clay = new THREE.MeshStandardMaterial({ map, roughness: 0.95, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
}

// The bottom of a reservoir: plates of mud, damp towards the last puddle in the middle.
function panGeometry(t, p) {
  const u = (p.u0 + p.u1) / 2, ru = (p.u1 - p.u0) / 2 - 0.4, rz = (p.z1 - p.z0) / 2 - 0.4, RINGS = 9, SEG = 40, pos = [], uv = [], col = [], idx = [];
  for (let r = 0; r <= RINGS; r++) for (let k = 0; k < SEG; k++) {
    const q = r / RINGS, a = (k / SEG) * Math.PI * 2, wob = 1 - 0.13 * (0.5 + 0.5 * vnoise(Math.cos(a) * 2 + p.z, Math.sin(a) * 2)), z = p.z + Math.sin(a) * rz * q * wob, x = t.xAt(p.side * (u + Math.cos(a) * ru * q * wob), z);
    pos.push(x, p.y + 0.035, z); uv.push(x / 7, z / 7);
    const damp = 0.45 + 0.55 * smooth(0.12, 0.5, q);
    col.push(damp, damp * 0.97, damp * 0.93, smooth(1, 0.82, q));
    if (r < RINGS) { const i = r * SEG + k, j = r * SEG + (k + 1) % SEG; idx.push(i, j, i + SEG, j, j + SEG, i + SEG); }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, v, s] of [['position', pos, 3], ['uv', uv, 2], ['color', col, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(p.side > 0 ? idx : idx.reverse()); // face up on either side of the road
  return g;
}

// ---- fence of sticks ----
let sticks = null;
function stickMaterial() {
  if (sticks) return sticks;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const x = c.getContext('2d');
  let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pole = (x0, y0, x1, y1, w, l) => {
    const g = x.createLinearGradient(x0 - w / 2, 0, x0 + w / 2, 0), f = k => `rgb(${150 * l * k},${134 * l * k},${112 * l * k})`;
    g.addColorStop(0, f(0.5)); g.addColorStop(0.4, f(1.15)); g.addColorStop(1, f(0.42));
    x.strokeStyle = Math.abs(x1 - x0) > 100 ? f(0.75) : g; x.lineWidth = w; x.lineCap = 'round';
    x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo((x0 + x1) / 2 + (rnd() - 0.5) * 12, (y0 + y1) / 2 + (rnd() - 0.5) * 6, x1, y1); x.stroke();
  };
  for (const y of [90, 185]) for (let k = 0; k < 4; k++) pole(k * 256 - 10, y + (rnd() - 0.5) * 14, k * 256 + 270, y + (rnd() - 0.5) * 14, 11, 0.8);
  for (let k = 0; k < 62; k++) { const px = k * 16.6 + rnd() * 7, big = k % 9 === 0; pole(px, 262, px + (rnd() - 0.5) * 22, big ? 8 : 24 + rnd() * 62, big ? 17 : 8 + rnd() * 6, 0.75 + rnd() * 0.4); }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
  sticks = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  sticks.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'); };
  sticks.customProgramCacheKey = () => 'crop';
  return sticks;
}

function fences(t, group, rnd, low) {
  const strips = new Strips(), posts = [], wire = [];
  for (const f of t.sertao.fences) {
    let last = null;
    for (let z = f.z0; z < f.z1; z += f.sticks ? 2.5 : low ? 4.4 : 3.2) {
      if (!fencedAt(t, f, z)) { last = null; continue; }
      const u = f.side * (LINE + 0.35 * vnoise(z * 0.13, f.z0)), x = t.xAt(u, z), y = t.heightLocal(u, z), lean = (rnd() - 0.5) * 0.3;
      const p = [x, y - 0.12, z], top = [x + lean * 0.4, y + 1.15 + rnd() * 0.2, z];
      if (f.sticks) { if (last) strips.quad(last[0], p, top, last[1], [0.004, 0.99], last[2] / 5, z / 5, 0.72, 1.12); }
      else {
        posts.push({ x, y: y - 0.2, z, rot: rnd() * 6.28, scale: 0.85 + rnd() * 0.4 });
        if (last) for (const h of [0.4, 0.75, 1.08]) wire.push(last[0][0], last[0][1] + h + 0.12, last[0][2], x, y + h, z);
      }
      last = [p, top, z];
    }
  }
  group.add(...strips.build(stickMaterial()));
  // a branch with its bark on, never quite straight
  const g = new THREE.CylinderGeometry(0.045, 0.075, 1.5, 5, 3).translate(0, 0.75, 0), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) { const h = a.getY(i); a.setX(i, a.getX(i) + 0.07 * Math.sin(h * 2.6)); a.setZ(i, a.getZ(i) + 0.05 * Math.sin(h * 3.7 + 1)); }
  g.computeVertexNormals();
  scatterGLB(group, new THREE.Group().add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a7a66, roughness: 1 }))), posts, { shadows: false, grounded: false, chunk: STRETCH });
  if (wire.length) {
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    group.add(new THREE.LineSegments(w, new THREE.LineBasicMaterial({ color: 0x5c5a55, transparent: true, opacity: 0.7 })));
  }
}

// ---- things people built ----
const solid = parts => new THREE.Group().add(new THREE.Mesh(mergeGeometries(parts.map(p => { return p.userData.round ? weld(p) : (p.computeVertexNormals(), p); })), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })));
const block = (hex, w, h, d, x, y, z) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const round = (hex, a, b, h, x, y, z, seg = 10) => { const g = tint(new THREE.CylinderGeometry(a, b, h, seg).translate(x, y, z), hex); return g; };

// Whitewashed cement cistern that keeps the roof's rain for the dry months.
function cistern() {
  const profile = [[1.75, 0], [1.75, 1.35], [1.82, 1.38], [1.82, 1.5], [1.6, 1.62], [1.1, 1.85], [0.4, 2.02], [0.4, 2.12], [0, 2.14]].map(p => new THREE.Vector2(...p));
  const body = new THREE.LatheGeometry(profile, 22), g = tint(body, 0xe6e2d8), p = g.attributes.position, c = g.attributes.color;
  // red earth splashed up its foot
  for (let i = 0; i < p.count; i++) { const k = smooth(0.7, 0, p.getY(i)) * 0.55; c.setXYZ(i, c.getX(i) * (1 - k * 0.45), c.getY(i) * (1 - k * 0.75), c.getZ(i) * (1 - k * 0.88)); }
  g.userData.round = true;
  return solid([g, round(0x7fa7bd, 0.05, 0.05, 1.7, 1.86, 0.85, 0, 6), block(0x4f7d9c, 0.7, 0.5, 0.05, 0, 0.8, 1.76)]);
}

function windmill() {
  const parts = [], H = 8.5;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const leg = new THREE.CylinderGeometry(0.045, 0.055, H, 5);
    leg.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-z * 0.09, 0, x * 0.09))).translate(x * 0.48, H / 2, z * 0.48);
    parts.push(tint(leg, 0x9a9c98));
  }
  for (const y of [1.6, 3.6, 5.6]) { const s = 0.86 - y * 0.085; for (const k of [-1, 1]) parts.push(block(0x8d8f8b, s * 2, 0.05, 0.05, 0, y, k * s), block(0x8d8f8b, 0.05, 0.05, s * 2, k * s, y, 0)); }
  for (let k = 0; k < 14; k++) {
    const b = new THREE.BoxGeometry(0.3, 1.05, 0.02).rotateY(0.45).translate(0, 0.95, 0).rotateZ((k / 14) * Math.PI * 2).translate(0, H + 0.1, 0.55);
    parts.push(tint(b, k % 5 === 3 ? 0x9b5a36 : 0xc2c6c4));
  }
  parts.push(round(0x77736a, 0.14, 0.14, 0.4, 0, H + 0.1, 0, 8), block(0xb0402c, 0.03, 0.75, 1.1, 0, H + 0.1, -1.5), block(0x8d8f8b, 0.05, 0.05, 1.6, 0, H + 0.1, -0.5), round(0xb9b4a6, 1.1, 1.1, 0.7, 2.4, 0.3, 0, 16));
  return solid(parts);
}

// The cross a family leaves where the road took somebody, with its ribbon and paper flowers.
const cross = () => solid([block(0xf0ece2, 0.12, 1.5, 0.1, 0, 0.7, 0), block(0xf0ece2, 0.8, 0.12, 0.1, 0, 1.05, 0), block(0xcfc9ba, 0.8, 0.22, 0.6, 0, 0.05, 0),
  ...[[0, 1.05, 0xd83a56], [-0.2, 0.28, 0xf2b632], [0.16, 0.3, 0xe85d9a], [0, 0.26, 0x5b7fd1]].map(([x, y, h]) => tint(new THREE.IcosahedronGeometry(0.1, 1).translate(x, y, 0.1), h))]);

// An ox that did not see the rain come back.
function skull() {
  const parts = [tint(new THREE.SphereGeometry(0.15, 9, 7).scale(1, 0.75, 1.1).translate(0, 0.13, 0), 0xe4dcc8), tint(new THREE.CylinderGeometry(0.12, 0.07, 0.36, 8).rotateX(Math.PI / 2).translate(0, 0.1, 0.24), 0xddd3bc)];
  for (const s of [-1, 1]) parts.push(tint(new THREE.TorusGeometry(0.17, 0.03, 5, 8, 2).rotateZ(s > 0 ? -0.5 : Math.PI - 1.5).translate(s * 0.24, 0.24, -0.02), 0xb8a98c), tint(new THREE.SphereGeometry(0.045, 6, 5).translate(s * 0.095, 0.15, 0.09), 0x2a221a));
  for (let k = 0; k < 5; k++) parts.push(tint(new THREE.TorusGeometry(0.26 - k * 0.015, 0.018, 4, 8, 2.6).rotateZ(0.27).translate(0, 0.02, -0.55 - k * 0.17), 0xd9cfb8));
  return solid(parts);
}

// Concrete rails over the culvert, the mouths of the pipes, and the slab under it all.
function bridge(t, c, group) {
  for (const side of [-1, 1]) {
    const u = side * PARAPET, h = t.heading(c.z), len = (c.w * 2) / Math.cos(h), parts = [], base = -0.1;
    for (let k = 0, n = Math.round(len / 1.7); k <= n; k++) parts.push(block(k === 0 || k === n ? 0xf2c230 : 0xd8d3c6, 0.24, 0.92, 0.24, 0, base + 0.46, -len / 2 + (k / n) * len));
    for (const y of [0.42, 0.78]) parts.push(block(0xcfcabd, 0.13, 0.15, len, 0, base + y, 0));
    parts.push(block(0xa8a294, 0.5, 0.5, len, side * 0.05, base - 0.2, 0));
    const rail = solid(parts);
    rail.position.set(t.xAt(u, c.z), t.heightLocal(u, c.z), c.z); rail.rotation.y = h;
    group.add(rail);
    // a head wall set into the bank, its top level with the shoulder
    const wall = c.w * 1.3, mouth = [block(0x9a9486, 0.9, 2.6, wall, 0, -1.36, 0), block(0xb4ae9f, 1.05, 0.14, wall + 0.2, 0, -0.05, 0)], pipe = 0.5 - c.depth;
    for (const dz of [-1.7, 0, 1.7]) mouth.push(tint(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 16).rotateZ(Math.PI / 2).translate(side * 0.45, pipe, dz), 0xb4ae9f), tint(new THREE.CylinderGeometry(0.5, 0.5, 0.12, 16).rotateZ(Math.PI / 2).translate(side * 0.46, pipe, dz), 0x0c0a08));
    const m = solid(mouth);
    m.position.set(t.xAt(side * (ROAD_HALF + 2.3), c.z), t.heightLocal(u, c.z) + 0.02, c.z); m.rotation.y = h;
    group.add(m);
  }
}

export function buildSertao(group, t, quality, rnd, ground, lang) {
  const low = !quality.surfaceMaps, high = quality.shadows > 1, { sertao } = t, monolith = t.route.theme.peaks === 'monolith';
  group.add(...hills(t, ground, { height: outback, tone: (tt, u, z) => ({ color: soilTone(tt, u, z), bare: 0 }) }));

  // ---- scrub ----
  const plants = {}, plant = (kind, u, z, scale, sink = 0.08) => (plants[kind] ||= []).push({ x: t.xAt(u, z), y: outback(t, u, z) - sink * scale, z, rot: rnd() * 6.28, scale });
  // it grows in thickets with bare ground between them
  const thick = (u, z) => 0.5 + 0.5 * vnoise(u * 0.055 + sertao.seed, z * 0.045) + 0.25 * vnoise(u * 0.17, z * 0.16 + sertao.seed);
  const mix = monolith
    ? [['garrancho', 0.4], ['mato', 0.2], ['caatinga', 0.15], ['galhada', 0.11], ['mandacaru', 0.06], ['xiquexique', 0.05], ['juazeiro', 0.012]]
    : [['garrancho', 0.33], ['mato', 0.17], ['xiquexique', 0.17], ['mandacaru', 0.14], ['caatinga', 0.11], ['galhada', 0.07], ['juazeiro', 0.006]];
  const pick = () => { let r = rnd(); for (const [k, w] of mix) if ((r -= w) <= 0) return k; return 'garrancho'; };
  const SMALL = { mato: 1, xiquexique: 1, garrancho: 1 };
  for (let z = t.start - 40; z < t.end + 40; z += high ? 0.085 : low ? 0.26 : 0.13) {
    const side = rnd() < 0.5 ? -1 : 1, au = ROAD_HALF + 2.6 + rnd() ** 1.5 * (WORLD_HALF - ROAD_HALF - 4), u = side * au, kind = pick();
    if (rnd() > thick(u, z) * 1.25 || !openAt(t, u, z, 1.6)) continue;
    if (au < (SMALL[kind] ? ROAD_HALF + 2.6 : LINE + 1.2) || Math.abs(au - LINE) < 0.8) continue;
    plant(kind, u, z, (SMALL[kind] && au < LINE ? 0.35 + rnd() * 0.35 : 0.65 + rnd() * 0.6) * (kind === 'juazeiro' ? 0.6 : 1));
  }
  // thinner and in clumps out to the horizon
  for (let z = t.start - 90; z < t.end + 260; z += low ? 1.1 : 0.55) {
    const u = (rnd() < 0.5 ? -1 : 1) * (WORLD_HALF + rnd() ** 1.4 * 150);
    if (rnd() < thick(u, z)) plant(rnd() < 0.5 ? 'caatinga' : rnd() < 0.7 ? 'garrancho' : rnd() < 0.18 ? 'juazeiro' : 'mandacaru', u, z, 0.9 + rnd() * 0.6, 0.2);
  }
  // the one green tree is by the house, and along the creek where the roots find water
  for (const h of t.houses) plant('juazeiro', h.side * (h.pad.u1 + 3.5), h.z + (rnd() - 0.5) * 8, 0.6 + rnd() * 0.2);
  for (const c of sertao.creeks) for (let k = 0; k < 9; k++) {
    const side = k % 2 ? 1 : -1, u = side * (LINE + 2 + rnd() * 50); let z = c.z + (rnd() < 0.5 ? -1 : 1) * (c.w - 2);
    for (let i = 0; i < 14 && t.creek(u, z) > 0.03; i++) z += Math.sign(z - c.z);
    if (!t.padAt(u, z, 2)) plant(k % 3 ? 'mato' : 'juazeiro', u, z, k % 3 ? 0.8 + rnd() * 0.7 : 0.35 + rnd() * 0.4, k % 3 ? 0.08 : 0.9);
  }

  // ---- stone ----
  const rock = rockMaterial(true), stones = [[], [], []], put = (u, z, s) => stones[Math.floor(rnd() * 3)].push({ x: t.xAt(u, z), y: t.heightLocal(u, z) + 0.02 * s, z, rot: rnd() * 6.28, scale: s });
  for (let z = t.start; z < t.end; z += (monolith ? 13 : 21) * (0.5 + rnd())) {
    const side = rnd() < 0.5 ? -1 : 1, u = side * (LINE + 3 + rnd() * 42), n = 2 + Math.floor(rnd() * 6), big = 0.5 + rnd() ** 2 * (monolith ? 2.6 : 1.5);
    for (let k = 0; k < n; k++) { const uu = u + (rnd() - 0.5) * big * 6, zz = z + (rnd() - 0.5) * big * 6, s = k ? big * (0.2 + rnd() * 0.5) : big; if (Math.abs(uu) > LINE + 1 + s * 1.4 && openAt(t, uu, zz, 1 + s)) put(uu, zz, s); }
  }
  // pebbles the last flood left in the beds
  for (const c of sertao.creeks) for (let k = 0; k < (low ? 26 : 60); k++) {
    const u = (rnd() < 0.5 ? -1 : 1) * (ROAD_HALF + 4 + rnd() ** 1.5 * 45), z = c.z + (rnd() - 0.5) * c.w * 2;
    if (t.creek(u, z) > c.depth * 0.55) put(u, z, 0.12 + rnd() ** 3 * 0.6);
  }
  stones.forEach((list, v) => scatterGLB(group, new THREE.Group().add(new THREE.Mesh(boulder(v, low ? 1 : 2), rock)), list, { shadows: high, grounded: false, chunk: high ? STRETCH : 600 }));
  // ---- the horizon ----
  let side = rnd() < 0.5 ? -1 : 1;
  for (let z = 90 + rnd() * 60; z < t.end + 240; z += 120 + rnd() * 110, side = -side) {
    const R = monolith ? 26 + rnd() * 34 : 55 + rnd() * 45, H = monolith ? R * (0.75 + rnd() * 0.6) : 24 + rnd() * 18, u = side * (WORLD_HALF + R * 1.35 + 12 + rnd() * 55), x = t.xAt(u, z);
    const under = (dx, dz) => { const l = t.toLocal(x + dx, z + dz); return Math.abs(l.u) < FAR - 5 ? outback(t, l.u, l.z) : outback(t, Math.sign(l.u) * (FAR - 5), l.z); };
    const m = new THREE.Mesh(peak(monolith ? 'monolith' : 'mesa', R, H, rnd() * 90, under, low), rock);
    m.position.set(x, 0, z);
    group.add(m);
  }

  // ---- people's things ----
  fences(t, group, rnd, low);
  for (const c of sertao.creeks) bridge(t, c, group);
  if (sertao.pans.length) {
    const m = new THREE.Mesh(mergeGeometries(sertao.pans.map(p => panGeometry(t, p))), clayMaterial());
    m.receiveShadow = true;
    group.add(m);
  }
  const spot = (u, z, rot = rnd() * 6.28, scale = 1) => ({ x: t.xAt(u, z), y: t.heightLocal(u, z) - 0.03, z, rot, scale });
  const cisterns = t.houses.filter((_, i) => i % 3 !== 2).map(h => spot(h.side * (h.pad.u0 + 2.2), h.z + 6.2 * (h.z % 2 < 1 ? 1 : -1))).filter(s => { const l = t.toLocal(s.x, s.z); return Math.abs(l.u) > ROAD_HALF + 4.5; });
  scatterGLB(group, cistern(), cisterns, { shadows: quality.shadows > 0, grounded: false, chunk: 600 });
  const bones = sertao.pans.flatMap(p => [spot(p.side * (p.u0 + 5 + rnd() * 5), p.z + (rnd() - 0.5) * 14), spot(p.side * (p.u0 + 12), p.z + 6)]);
  scatterGLB(group, skull(), bones, { shadows: high, grounded: false, chunk: 2000 });
  scatterGLB(group, windmill(), sertao.pans.map(p => spot(p.side * (p.u1 + 4), p.z + 5, t.heading(p.z) + (p.side > 0 ? -1.9 : 1.9))), { shadows: high, grounded: false, chunk: 2000 });
  const crosses = [];
  for (const k of [0.18, 0.52, 0.86]) { const z = t.length * (k + rnd() * 0.05), s = rnd() < 0.5 ? -1 : 1; if (openAt(t, s * (ROAD_HALF + 3), z, 2)) crosses.push(spot(s * (ROAD_HALF + 3), z, t.heading(z) + Math.PI)); }
  scatterGLB(group, cross(), crosses, { shadows: high, grounded: false, chunk: 2000 });
  // goats in twos and fives, nosing about for something green
  const herd = [];
  for (let z = 50 + rnd() * 40; z < t.length; z += 60 + rnd() * 70) {
    const u = (rnd() < 0.5 ? -1 : 1) * (LINE + 2 + rnd() * 9);
    for (let k = 0, n = 2 + Math.floor(rnd() * 4); k < n; k++) { const uu = u + (rnd() - 0.5) * 5, zz = z + (rnd() - 0.5) * 9; if (Math.abs(uu) > LINE + 0.8 && openAt(t, uu, zz, 1)) herd.push(spot(uu, zz, undefined, 0.75 + rnd() * 0.35)); }
  }
  for (const coat of [0, 1]) scatterGLB(group, bakedModel(P.goat({ coat }), { smooth: true }), herd.filter((_, i) => i % 2 === coat), { shadows: high, grounded: false, chunk: 150, far: bakedModel(P.goat({ far: true, coat }), { smooth: true }), lods: (group.userData.lods ||= []) });

  for (const [k, list] of Object.entries(plants)) scatterGLB(group, floraCard(k), list, { height: FLORA[k].height, shadows: false, chunk: STRETCH });
  const say = lang === 'en' ? ['DRY RIVER: NO SWIMMING', 'RESERVOIR (BRING YOUR OWN WATER)'] : ['RIO SECO: PROIBIDO NADAR', 'AÇUDE (TRAGA SUA ÁGUA)'];
  const board = (text, u, z) => { const s = P.signPost(text, { bg: '#1d4f8f', w: 2.6, h: 1 }); s.position.set(t.xAt(u, z), t.heightLocal(u, z), z); s.rotation.y = t.heading(z); group.add(s); };
  for (const c of sertao.creeks) { const z = c.z - c.w - 4; if (!t.padAt(-(ROAD_HALF + 2.2), z, 1)) board(say[0], -(ROAD_HALF + 2.2), z); }
  for (const p of sertao.pans) board(say[1], p.side * (ROAD_HALF + 3.4), p.z0 + 2);
}

