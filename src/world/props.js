// Stylized low-poly props built from a small kit of shapes with flat-shaded PBR materials.
// Static props merge their plain parts into one mesh (mergePlain); imported scenery models come
// in through assets.js loadProps and bake.js scatterGLB.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergePlain } from '../gfx/bake.js';
import { floraCard } from './flora.js';
import { signTexture, warningTexture } from '../gfx/textures.js';

const mats = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats.has(key)) {
    mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, flatShading: true, ...opts }));
  }
  return mats.get(key);
}

const geoCache = new Map();
function geo(key, make) {
  if (!geoCache.has(key)) geoCache.set(key, make());
  return geoCache.get(key);
}

export function box(w, h, d, color, opts) {
  const m = new THREE.Mesh(geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), mat(color, opts));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
export function cyl(rt, rb, h, color, seg = 10, opts) {
  const m = new THREE.Mesh(geo(`c${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), mat(color, opts));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
export function sphere(r, color, seg = 8, opts) {
  const m = new THREE.Mesh(geo(`s${r},${seg}`, () => new THREE.SphereGeometry(r, seg, Math.max(4, seg * 0.75 | 0))), mat(color, opts));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
export function cone(r, h, color, seg = 8, opts) {
  const m = new THREE.Mesh(geo(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)), mat(color, opts));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function at(obj, x, y, z, parent) { obj.position.set(x, y, z); if (parent) parent.add(obj); return obj; }

// ---------- road furniture ----------
export function trafficCone(scale = 1) {
  const g = new THREE.Group();
  at(box(0.42, 0.04, 0.42, 0x222222), 0, 0.02, 0, g);
  at(cone(0.17, 0.62, 0xff6a13, 10), 0, 0.33, 0, g);
  const band = at(cyl(0.1, 0.125, 0.1, 0xf4f4f4, 10), 0, 0.36, 0, g);
  band.castShadow = false;
  g.scale.setScalar(scale);
  return mergePlain(g);
}

export function barrier() {
  const g = new THREE.Group();
  for (const x of [-0.9, 0.9]) at(box(0.08, 1, 0.08, 0xdddddd), x, 0.5, 0, g);
  for (let i = 0; i < 2; i++) {
    const plank = at(box(2, 0.22, 0.05, 0xff6a13), 0, 0.55 + i * 0.32, 0, g);
    plank.material = mat(0xff6a13);
  }
  return mergePlain(g);
}

// The back of a sign: bare galvanised sheet and two stiffeners, not the face's text mirrored.
function signBack(g, w, h, y, color = 0x8d9399) {
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.5 }));
  back.position.set(0, y, 0.015);
  g.add(back);
  for (const dy of [-h * 0.25, h * 0.25]) at(box(w * 0.96, 0.08, 0.04, 0x6b7076, { metalness: 0.5, roughness: 0.5 }), 0, y + dy, 0.04, g);
}

// The panels face -z: a pole of radius r must stay behind them, never through the lettering.
const behind = r => r + 0.035;

export function signPost(text, { bg, fg, w = 3, h = 1.5, poleH = 2.2, icon } = {}) {
  const g = new THREE.Group();
  const t = signTexture(text, { bg, fg, icon });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
  panel.position.y = poleH + h / 2;
  panel.rotation.y = Math.PI; // face oncoming traffic (which travels toward +Z)
  panel.castShadow = true;
  g.add(panel);
  signBack(g, w, h, panel.position.y);
  for (const x of [-w * 0.35, w * 0.35]) at(cyl(0.05, 0.05, poleH + h * 0.5, 0x8a8a8a, 6), x, (poleH + h * 0.5) / 2, behind(0.05), g);
  return mergePlain(g);
}

export function warningSign(icon, caption) {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: warningTexture(icon, caption), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  panel.position.y = 2.1;
  panel.rotation.y = Math.PI;
  g.add(panel);
  at(cyl(0.04, 0.04, 2.2, 0x8a8a8a, 6), 0, 1.1, behind(0.04), g);
  return mergePlain(g);
}

export function billboard(text, colors) {
  const g = new THREE.Group();
  const t = signTexture(text, { bg: colors?.bg || '#f4f1e6', fg: colors?.fg || '#c4161c', border: colors?.border || '#222', w: 1024, h: 384 });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(8, 3), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }));
  panel.position.y = 5.5;
  panel.rotation.y = Math.PI;
  panel.castShadow = true;
  g.add(panel);
  signBack(g, 8, 3, 5.5, 0x4a4f54);
  for (const x of [-2.8, 2.8]) at(box(0.25, 5, 0.25, 0x6b4a2b), x, 2.5, 0.15, g);
  at(box(8.2, 0.12, 0.6, 0x555555), 0, 3.95, -0.2, g);
  return mergePlain(g);
}

// ---------- vegetation & buildings ----------
export function tree(kind = 'round', scale = 1) {
  const g = new THREE.Group();
  if (kind === 'palm') {
    const trunk = at(cyl(0.12, 0.2, 5, 0x8b6a45, 6), 0, 2.5, 0, g);
    trunk.rotation.z = 0.08;
    for (let i = 0; i < 7; i++) {
      const leaf = at(box(0.5, 0.05, 2.6, 0x3e8c3a), 0, 5, 0, g);
      leaf.rotation.y = (i / 7) * Math.PI * 2;
      leaf.rotation.x = 0.5;
      leaf.translateZ(1.1);
    }
  } else if (kind === 'cactus') {
    at(cyl(0.22, 0.25, 2.6, 0x4f8a43, 8), 0, 1.3, 0, g);
    const a = at(cyl(0.14, 0.14, 1, 0x4f8a43, 8), 0.45, 1.6, 0, g);
    at(cyl(0.14, 0.14, 0.4, 0x4f8a43, 8), 0.25, 1.2, 0, g).rotation.z = Math.PI / 2;
    a.position.y = 1.7;
  } else if (kind === 'banana') {
    at(cyl(0.12, 0.16, 1.6, 0x6d8b3a, 6), 0, 0.8, 0, g);
    for (let i = 0; i < 6; i++) {
      const leaf = at(box(0.45, 0.04, 1.6, 0x58a83f), 0, 1.6, 0, g);
      leaf.rotation.y = (i / 6) * Math.PI * 2; leaf.rotation.x = -0.6; leaf.translateZ(0.6);
    }
    at(sphere(0.15, 0xe2c43c, 6), 0.15, 1.35, 0, g);
  } else if (kind === 'jungle') {
    at(cyl(0.25, 0.4, 7, 0x6b4f33, 7), 0, 3.5, 0, g);
    for (let i = 0; i < 4; i++) at(sphere(1.8 - i * 0.2, i % 2 ? 0x2f6b2a : 0x3a7d32, 7), (Math.random() - 0.5) * 2, 6.5 + i * 0.6, (Math.random() - 0.5) * 2, g);
  } else if (kind === 'dry') {
    at(cyl(0.12, 0.18, 2.4, 0x7a5f45, 5), 0, 1.2, 0, g);
    for (let i = 0; i < 4; i++) {
      const b = at(cyl(0.04, 0.06, 1.4, 0x7a5f45, 4), 0, 2.2, 0, g);
      b.rotation.z = (i - 1.5) * 0.6; b.rotation.y = i;
    }
    at(sphere(0.9, 0x8f9a55, 6), 0, 3, 0, g).scale.y = 0.5;
  } else {
    at(cyl(0.18, 0.28, 2.2, 0x7a5236, 6), 0, 1.1, 0, g);
    at(sphere(1.5, 0x3f8f3a, 7), 0, 3, 0, g);
    at(sphere(1.0, 0x4a9e40, 7), 0.6, 3.6, 0.3, g);
  }
  g.scale.setScalar(scale);
  return g;
}

export function fence(len = 10) {
  const g = new THREE.Group();
  for (let i = 0; i <= len; i += 2) at(box(0.12, 1.1, 0.12, 0x8b6a45), 0, 0.55, i - len / 2, g);
  for (const y of [0.4, 0.85]) at(box(0.04, 0.04, len, 0x9a9a9a), 0, y, 0, g);
  return g;
}

// ---------- animals (legs exposed for walk animation) ----------
function quadruped({ body, bodyColor, spots, head, legLen, legColor = bodyColor, neck = 0, tail = true }) {
  const g = new THREE.Group();
  const [bw, bh, bl] = body;
  const torso = at(box(bw, bh, bl, bodyColor), 0, legLen + bh / 2, 0, g);
  if (spots) for (let i = 0; i < 4; i++) {
    const s = at(box(bw + 0.02, bh * 0.45, bl * 0.2, spots), 0, (Math.random() - 0.5) * bh * 0.4, (Math.random() - 0.5) * bl * 0.6, torso);
    s.castShadow = false;
  }
  const headG = new THREE.Group();
  at(headG, 0, legLen + bh * 0.8 + neck, bl / 2 + head[2] * 0.3, g);
  at(box(head[0], head[1], head[2], bodyColor), 0, 0, head[2] * 0.3, headG);
  g.userData.head = headG;
  const legs = [];
  for (const [x, z] of [[bw / 2 - 0.08, bl / 2 - 0.12], [-bw / 2 + 0.08, bl / 2 - 0.12], [bw / 2 - 0.08, -bl / 2 + 0.12], [-bw / 2 + 0.08, -bl / 2 + 0.12]]) {
    const pivot = new THREE.Group();
    at(pivot, x, legLen, z, g);
    at(box(0.12, legLen, 0.12, legColor), 0, -legLen / 2, 0, pivot);
    legs.push(pivot);
  }
  if (tail) {
    const t = at(box(0.05, 0.5, 0.05, bodyColor), 0, legLen + bh * 0.7, -bl / 2 - 0.02, g);
    t.rotation.x = 0.4;
    g.userData.tail = t;
  }
  g.userData.legs = legs;
  return g;
}

export function cow() {
  const g = quadruped({ body: [0.85, 0.8, 1.8], bodyColor: 0xf4f1ea, spots: 0x222222, head: [0.45, 0.45, 0.55], legLen: 0.75, neck: 0.1 });
  const h = g.userData.head;
  at(box(0.47, 0.22, 0.2, 0xf0a0a0), 0, -0.15, 0.55, h);
  for (const x of [-0.25, 0.25]) at(cone(0.04, 0.22, 0xe8e0c8, 5), x, 0.3, 0.1, h).rotation.z = x > 0 ? -0.6 : 0.6;
  for (const x of [-0.12, 0.12]) at(box(0.06, 0.06, 0.02, 0x111111), x, 0.08, 0.49, h);
  return g;
}
export function horse(color = 0x8b5a2b) {
  const g = quadruped({ body: [0.6, 0.7, 1.7], bodyColor: color, head: [0.3, 0.35, 0.7], legLen: 1.0, neck: 0.45 });
  at(box(0.08, 0.5, 0.6, 0x2b1a0e), 0, 0.15, -0.1, g.userData.head);
  return g;
}
export function donkey() {
  const g = quadruped({ body: [0.5, 0.55, 1.2], bodyColor: 0x8d8478, head: [0.28, 0.32, 0.55], legLen: 0.65, neck: 0.25 });
  for (const x of [-0.08, 0.08]) at(box(0.06, 0.35, 0.06, 0x8d8478), x, 0.3, 0, g.userData.head);
  return g;
}
// Rounded animals (no boxes): an ellipsoid body, a head with a muzzle, capsule legs on pivots the
// obstacle code swings, and the same userData (head, legs, tail) as the boxy quadruped.
let coarse = false; // building a copy for the distance
function blob(rx, ry, rz, color, opts) {
  const m = new THREE.Mesh(coarse ? new THREE.SphereGeometry(1, 8, 5) : new THREE.SphereGeometry(1, 18, 12), mat(color, { roughness: 0.95, flatShading: false, ...opts }));
  m.scale.set(rx, ry, rz);
  m.castShadow = true;
  return m;
}
function softQuad({ body, color, belly = color, head, muzzle, legLen, legR, legColor = color }) {
  const g = new THREE.Group();
  const [bw, bh, bl] = body, by = legLen + bh * 0.42;
  at(blob(bw / 2, bh / 2, bl / 2, color), 0, by, 0, g);
  at(blob(bw * 0.42, bh * 0.3, bl * 0.4, belly), 0, by - bh * 0.18, 0, g);
  const headG = new THREE.Group();
  at(headG, 0, by + bh * 0.18, bl / 2 - 0.02, g);
  at(blob(head[0] / 2, head[1] / 2, head[2] / 2, color), 0, 0, head[2] * 0.3, headG);
  at(blob(muzzle[0] / 2, muzzle[1] / 2, muzzle[2] / 2, color), 0, -head[1] * 0.12, head[2] * 0.62, headG);
  for (const sx of [-1, 1]) {
    const eye = at(blob(0.022, 0.022, 0.022, 0x111111, { roughness: 0.2 }), sx * head[0] * 0.36, head[1] * 0.16, head[2] * 0.46, headG);
    eye.castShadow = false;
  }
  g.userData.head = headG;
  const legs = [];
  for (const [x, z] of [[bw / 2 - legR * 1.4, bl / 2 - 0.14], [-bw / 2 + legR * 1.4, bl / 2 - 0.14], [bw / 2 - legR * 1.4, -bl / 2 + 0.14], [-bw / 2 + legR * 1.4, -bl / 2 + 0.14]]) {
    const pivot = new THREE.Group();
    at(pivot, x, legLen + 0.06, z, g);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(legR, legLen - legR, coarse ? 1 : 4, coarse ? 4 : 8), mat(legColor, { roughness: 0.95, flatShading: false }));
    leg.position.y = -legLen / 2; leg.castShadow = true;
    pivot.add(leg);
    legs.push(pivot);
  }
  g.userData.legs = legs;
  return g;
}

// A goat of the sertão: deep chest, tucked flank, a neck that rises from the shoulders, a long
// roman-nosed face, swept-back horns, knees and hocks on thin legs. The coat is in the vertices.
// `far`: the same animal in a fraction of the triangles.
const GOAT_COATS = [
  { base: 0xd9cfbd, patch: 0x6e4528, legs: 0x8a7660 }, { base: 0x7a4c2b, patch: 0x2a1c13, legs: 0x2e2118 }, { base: 0x35302c, patch: 0xcfc4b2, legs: 0x1f1b18 },
];
export function goat({ far = false, coat = 0 } = {}) {
  const tones = GOAT_COATS[coat % GOAT_COATS.length], C = Object.fromEntries(Object.entries({ ...tones, hoof: 0x1d1814, horn: 0x5a4c3e, pink: 0x9a7468, eye: 0x120d08 }).map(([k, v]) => [k, new THREE.Color(v)]));
  const c = new THREE.Color(), round = far ? 7 : 24;
  const noise = (x, y, z) => Math.sin(x * 9 + z * 5 + 1.3) * Math.sin(z * 7 - y * 6 + 0.4) + 0.5 * Math.sin(x * 21 + y * 17 + z * 13);
  const group = () => { const list = []; return { list, add(g, shade) {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    const p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { shade(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); list.push(g);
  }, mesh() { const m = new THREE.Mesh(mergeGeometries(list), goatMat); m.castShadow = true; return m; } }; };
  // a closed skin over sections [z, y, half width, half height] in order, ends pinched shut
  const loft = (key, fine = far ? 1 : 4) => {
    const sec = []; key.forEach((s, i) => { if (i) for (let j = 1; j <= fine; j++) { const t = j / fine, k = (1 - Math.cos(t * Math.PI)) / 2 * 0.4 + t * 0.6; sec.push(s.map((v, q) => key[i - 1][q] + (v - key[i - 1][q]) * (q ? k : t))); } else sec.push(s); });
    const pos = [], idx = [], n = round;
    sec.forEach(([z, y, w, h], i) => { for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2; pos.push(Math.cos(a) * w, y + Math.sin(a) * h * (Math.sin(a) > 0 ? 0.92 : 1), z); } if (i) for (let k = 0; k < n; k++) { const a = (i - 1) * (n + 1) + k, b = a + n + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx); g.computeVertexNormals();
    // one smooth skin: the first and last point of each ring are the same point
    const N = g.attributes.normal; for (let i = 0; i < sec.length; i++) { const a = i * (n + 1), b = a + n, x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; for (const q of [a, b]) N.setXYZ(q, x / l, y / l, z / l); }
    return g;
  };
  const tube = (pts, r, seg = far ? 3 : 8, sides = far ? 4 : 8) => { // r(t): the radius along it
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(curve, seg, 1, sides), p = g.attributes.position;
    for (let i = 0; i <= seg; i++) { const o = curve.getPointAt(i / seg), k = r(i / seg); for (let j = 0; j <= sides; j++) { const q = i * (sides + 1) + j; p.setXYZ(q, o.x + (p.getX(q) - o.x) * k, o.y + (p.getY(q) - o.y) * k, o.z + (p.getZ(q) - o.z) * k); } }
    return g;
  };
  const fur = (dy = 0, dz = 0) => (x, y, z) => { c.copy(C.base); const k = noise(x, y + dy, z + dz); if (k > 0.25) c.lerp(C.patch, Math.min(1, (k - 0.25) * 14)); c.multiplyScalar(0.8 + 0.25 * Math.min(1, Math.max(0, (y + dy - 0.45) / 0.35))); };
  const g = new THREE.Group(), body = group();
  body.add(loft([[-0.41, 0.69, 0.005, 0.005], [-0.4, 0.68, 0.07, 0.08], [-0.34, 0.655, 0.135, 0.15], [-0.22, 0.64, 0.155, 0.17], [-0.05, 0.605, 0.19, 0.205], [0.12, 0.605, 0.175, 0.205], [0.26, 0.63, 0.145, 0.19], [0.35, 0.67, 0.1, 0.14], [0.41, 0.69, 0.055, 0.08], [0.43, 0.7, 0.005, 0.005]]), fur());
  g.add(body.mesh());
  const at3 = (o, x, y, z) => { o.position.set(x, y, z); g.add(o); return o; };
  // neck and head turn together about the withers
  const head = group(), headG = at3(new THREE.Group(), 0, 0.72, 0.3);
  head.add(tube([[0, -0.05, -0.04], [0, 0.1, 0.09], [0, 0.23, 0.15]], t => 0.105 - 0.045 * t, far ? 2 : 6, round), fur(0.72, 0.3));
  const face = loft([[0.06, 0.285, 0.004, 0.004], [0.075, 0.285, 0.045, 0.05], [0.12, 0.285, 0.062, 0.068], [0.18, 0.268, 0.058, 0.064], [0.25, 0.24, 0.042, 0.05], [0.31, 0.215, 0.034, 0.04], [0.345, 0.2, 0.026, 0.03], [0.355, 0.197, 0.004, 0.004]]);
  head.add(face, (x, y, z) => { c.copy(C.base); if (Math.abs(x) > 0.018 && z < 0.26) c.lerp(C.patch, 0.8); if (z > 0.33) c.lerp(C.pink, 0.6); });
  for (const s of [-1, 1]) {
    head.add(tube([[s * 0.028, 0.325, 0.105], [s * 0.042, 0.385, 0.075], [s * 0.065, 0.405, 0.015], [s * 0.092, 0.375, -0.035]], t => 0.02 * (1 - t * 0.8), far ? 3 : 10), (x, y, z) => c.copy(C.horn).multiplyScalar(0.85 + 0.2 * Math.sin((y - z) * 120)));
    const ear = new THREE.SphereGeometry(1, far ? 5 : 10, far ? 3 : 6).scale(0.075, 0.014, 0.032).rotateZ(-s * 0.55).translate(s * 0.115, 0.275, 0.085);
    head.add(ear, () => c.copy(C.patch).lerp(C.base, 0.25));
    if (!far) { head.add(new THREE.SphereGeometry(0.0135, 8, 6).translate(s * 0.056, 0.293, 0.165), () => c.copy(C.eye)); head.add(new THREE.SphereGeometry(0.006, 6, 4).scale(1, 0.7, 1).translate(s * 0.014, 0.205, 0.347), () => c.copy(C.eye)); }
  }
  head.add(new THREE.ConeGeometry(0.02, 0.1, far ? 4 : 7).rotateX(Math.PI - 0.1).translate(0, 0.145, 0.285), () => c.copy(C.patch)); // beard
  headG.add(head.mesh());
  g.userData.head = headG;
  g.userData.legs = [[1, 0.25, 1], [-1, 0.25, 1], [1, -0.28, 0], [-1, -0.28, 0]].map(([s, z, fore]) => {
    const leg = group(), pivot = at3(new THREE.Group(), s * 0.085, 0.58, z);
    // thigh, knee (or the hock, bent back), shin and a cloven hoof
    const pts = fore ? [[0, 0.03, 0], [0, -0.16, 0.012], [0, -0.3, 0.018], [0, -0.53, 0]] : [[0, 0.05, 0.02], [0, -0.14, 0.035], [0, -0.28, -0.055], [0, -0.53, -0.02]];
    leg.add(tube(pts, t => (t < 0.4 ? 0.078 - 0.13 * t : 0.026) + 0.008 * Math.exp(-((t - (fore ? 0.56 : 0.6)) ** 2) * 160), far ? 4 : 12), (x, y) => { fur(0.58, z)(x, y, 0); c.lerp(C.legs, Math.min(1, Math.max(0, (-y - 0.15) * 6))); });
    for (const k of far ? [0] : [-1, 1]) leg.add(new THREE.CylinderGeometry(far ? 0.026 : 0.014, far ? 0.032 : 0.019, 0.05, far ? 4 : 7).translate(k * 0.014, -0.553, pts[3][2] + 0.008), () => c.copy(C.hoof));
    pivot.add(leg.mesh());
    return pivot;
  });
  const tail = group(), tailG = at3(new THREE.Group(), 0, 0.73, -0.39);
  tail.add(new THREE.SphereGeometry(1, far ? 4 : 8, far ? 3 : 6).scale(0.022, 0.065, 0.02).rotateX(-0.7).translate(0, 0.04, -0.03), () => c.copy(C.patch));
  tailG.add(tail.mesh());
  g.userData.tail = tailG;
  return g;
}
const goatMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.6, side: THREE.DoubleSide });
export function capybara() {
  // a barrel with a big blunt square-ish head, no visible neck, tiny ears and short legs
  const g = softQuad({ body: [0.6, 0.55, 1.05], color: 0x8a5d3b, belly: 0x9c7150, head: [0.34, 0.38, 0.46], muzzle: [0.3, 0.28, 0.2], legLen: 0.24, legR: 0.07, legColor: 0x6e4a2f });
  const h = g.userData.head;
  h.position.y -= 0.04;
  for (const sx of [-1, 1]) {
    at(blob(0.045, 0.04, 0.025, 0x5a3c26), sx * 0.12, 0.17, 0.02, h);
    const nostril = at(blob(0.018, 0.012, 0.01, 0x241a12), sx * 0.05, -0.02, 0.4, h);
    nostril.castShadow = false;
  }
  return g;
}
export function dog(sleeping = true) {
  const g = quadruped({ body: [0.3, 0.3, 0.7], bodyColor: 0xc89b5d, head: [0.25, 0.25, 0.3], legLen: 0.3 });
  if (sleeping) {
    g.rotation.z = Math.PI / 2 - 0.15;
    g.position.y = 0.15;
  }
  return g;
}

// ---------- obstacles ----------
export function fallenTree(len = 6) {
  const g = new THREE.Group();
  const bark = 0x54453a, rand = i => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  // the trunk lies along x, torn out of the ground at -x, its roots still holding a disc of earth
  at(cyl(0.24, 0.42, len, bark, 12), 0, 0.4, 0, g).rotation.z = -Math.PI / 2;
  const clod = new THREE.SphereGeometry(1, 18, 12), cp = clod.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const [x, y, z] = [cp.getX(i), cp.getY(i), cp.getZ(i)], k = 1 + 0.16 * Math.sin(y * 7 + z * 3) + 0.12 * Math.sin(z * 11 - y * 4 + x * 5);
    cp.setXYZ(i, x * k * 0.32, y * k * 0.8, z * k * 0.95);
  }
  clod.computeVertexNormals();
  at(new THREE.Mesh(clod, mat(0x4a2f20, { roughness: 1 })), -len / 2, 0.5, 0, g);
  const limb = (from, to, r0, r1) => {
    const d = to.clone().sub(from), m = at(cyl(r1, r0, d.length(), bark, 7), ...from.clone().add(to).multiplyScalar(0.5).toArray(), g);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * 6.283 + rand(i) * 0.4, r = 0.95 + rand(i + 20) * 0.5;
    limb(new THREE.Vector3(-len / 2, 0.55, 0), new THREE.Vector3(-len / 2 - 0.3 - rand(i + 40) * 0.4, Math.max(0.05, 0.55 + Math.sin(a) * r), Math.cos(a) * r), 0.1, 0.03);
  }
  // branches fan out of the top end, each with bunches of leaves along it: a crown with depth from
  // every side instead of one flat picture of a tree
  const base = new THREE.Vector3(len * 0.2, 0.45, 0), leaves = [], leaf = floraCard('shrub').children[0];
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI, out = 1.1 + rand(i + 60) * 0.9;
    const from = base.clone().setX(base.x + (i % 4) * len * 0.09);
    const tip = new THREE.Vector3(from.x + 0.9 + rand(i + 80) * 1.6, 0.25 + Math.sin(a) * out, Math.cos(a) * out * 1.25);
    limb(from, tip, 0.09, 0.025);
    // the pictures' straight bottom edge stays inside the crown, their ragged tops point out of it
    for (const k of [0.4, 0.65, 0.9]) {
      const c = from.clone().lerp(tip, k), s = 0.75 + rand(i * 3 + k * 10) * 0.45;
      const dir = tip.clone().sub(base).add(new THREE.Vector3(rand(i + k * 31) - 0.5, rand(i + k * 17) * 0.7, rand(i + k * 47) - 0.5).multiplyScalar(1.2)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand(i + k * 71) * 6.28));
      leaves.push(leaf.geometry.clone().translate(0, -0.12, 0).applyMatrix4(new THREE.Matrix4().compose(c, q, new THREE.Vector3(s * 0.45, s, s * 0.45))));
    }
  }
  const crown = new THREE.Mesh(mergeGeometries(leaves), leaf.material);
  crown.castShadow = true;
  g.add(crown);
  return mergePlain(g);
}

// A tilápia: lathe-turned silver body with a darker back, forked tail, dorsal fin, eyes.
export function fish() {
  const g = new THREE.Group();
  const prof = [[0, -0.2], [0.05, -0.17], [0.085, -0.08], [0.095, 0.02], [0.08, 0.12], [0.045, 0.19], [0, 0.22]].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(prof, 12);
  geo.rotateX(Math.PI / 2);
  geo.scale(0.55, 1, 1);
  const col = new Float32Array(geo.attributes.position.count * 3), p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const up = THREE.MathUtils.clamp(p.getY(i) / 0.09 * 0.5 + 0.5, 0, 1);
    const c = new THREE.Color(0xd8dde0).lerp(new THREE.Color(0x56606a), up * up);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.35 })));
  const finMat = mat(0x8a6a4a, { roughness: 0.6, side: THREE.DoubleSide });
  // forked tail in the vertical plane behind the body
  const tail = new THREE.BufferGeometry();
  tail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.18, 0, 0.1, -0.32, 0, 0, -0.27, 0, 0, -0.18, 0, 0, -0.27, 0, -0.1, -0.32], 3));
  tail.computeVertexNormals();
  g.add(new THREE.Mesh(tail, finMat));
  const dorsal = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.05), finMat); dorsal.rotation.y = Math.PI / 2; dorsal.position.set(0, 0.085, 0.0); g.add(dorsal);
  for (const s of [-1, 1]) at(sphere(0.012, 0x111111, 6), s * 0.035, 0.02, 0.15, g);
  return g;
}

export function picnic() {
  const g = new THREE.Group();
  const blanket = at(box(2, 0.03, 1.6, 0xd03a3a), 0, 0.02, 0, g);
  blanket.receiveShadow = true;
  at(box(0.5, 0.3, 0.35, 0x9b6b3a), 0.4, 0.17, 0.2, g);
  at(cyl(0.15, 0.15, 0.25, 0x3fa0d8, 10), -0.5, 0.14, -0.2, g);
  const umb = at(cone(1.3, 0.5, 0xffd23f, 10), 0, 2.2, 0, g);
  at(cyl(0.03, 0.03, 2.2, 0xdddddd, 5), 0, 1.1, 0, g);
  umb.castShadow = true;
  return mergePlain(g);
}

export function overturnedTruck(cargo = 'melon') {
  const g = new THREE.Group();
  const cab = at(box(2.4, 2.4, 2.2, 0xd9342b), 0, 1.2, 3.6, g);
  cab.rotation.z = Math.PI / 2;
  const bed = at(box(2.5, 2.6, 6.5, cargo === 'beer' ? 0xf2c230 : 0x2f7a3b), 0, 1.25, -0.8, g);
  bed.rotation.z = Math.PI / 2;
  for (let i = 0; i < 3; i++) at(cyl(0.5, 0.5, 0.4, 0x1a1a1a, 12), 1.3, 0.5 + i * 0, -3 + i * 2.6, g).rotation.x = 0;
  return mergePlain(g);
}

// The spilled load: one small texture each, shared by every melon and every crate.
const cargoMats = new Map();
function cargoMat(key, w, h, draw, opts) {
  if (!cargoMats.has(key)) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    let seed = 11;
    draw(c.getContext('2d'), () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    cargoMats.set(key, new THREE.MeshStandardMaterial({ map, ...opts }));
  }
  return cargoMats.get(key);
}
const cargoMesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; };
// rind on the left three quarters (ragged dark stripes from end to end), flesh with pips on the right
const melonMat = () => cargoMat('melon', 256, 128, (g, rnd) => {
  g.fillStyle = '#5f8a3c'; g.fillRect(0, 0, 192, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = rnd() < 0.5 ? '#6d984566' : '#50793366'; g.fillRect(rnd() * 190, rnd() * 128, 2, 3 + rnd() * 5); }
  g.fillStyle = '#1d3f1c';
  for (let k = 0; k < 10; k++) for (let y = 0; y < 128; y += 2) { const w = 5 + rnd() * 7; g.fillRect(k * 19.2 + 9 - w / 2 + Math.sin(y * 0.35 + k * 2) * 2.5, y, w, 2); }
  g.fillStyle = '#e4e6c0'; g.fillRect(192, 0, 64, 128);
  g.fillStyle = '#c4303a'; g.beginPath(); g.arc(224, 64, 27, 0, 7); g.fill();
  g.fillStyle = '#d9525a'; g.beginPath(); g.arc(224, 64, 14, 0, 7); g.fill();
  g.fillStyle = '#1c1210';
  for (let i = 0; i < 22; i++) { const a = i * 2.4, r = 9 + (i % 3) * 6; g.beginPath(); g.ellipse(224 + Math.cos(a) * r, 64 + Math.sin(a) * r, 1.1, 2, a + 1.57, 0, 7); g.fill(); }
}, { roughness: 0.42 });
const rindUv = g => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.75); return g; };
export function melon() {
  return cargoMesh(geo('melon', () => rindUv(new THREE.SphereGeometry(0.28, 18, 12)).rotateX(Math.PI / 2).scale(1, 0.92, 1.22)), melonMat());
}
// One that did not survive: half a melon, red side up.
export function melonHalf() {
  return cargoMesh(geo('melonHalf', () => {
    const rind = rindUv(new THREE.SphereGeometry(0.28, 18, 7, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), flesh = new THREE.CircleGeometry(0.28, 18).rotateX(-Math.PI / 2), uv = flesh.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.875 + (uv.getX(i) - 0.5) * 0.24, 0.5 + (uv.getY(i) - 0.5) * 0.48);
    return mergeGeometries([rind, flesh]).scale(1, 0.75, 1.15).rotateZ(0.22).translate(0, 0.2, 0);
  }), melonMat());
}
// Yellow plastic crate: slotted sides with the brand (left half of the texture), bottle caps on top.
export function beerCrate() {
  return cargoMesh(geo('beerCrate', () => {
    const g = new THREE.BoxGeometry(0.45, 0.3, 0.32), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.5 + (i >= 8 && i < 12 ? 0.5 : 0)); // face 2 is the top
    return g;
  }), cargoMat('beer', 512, 192, (g, rnd) => {
    g.fillStyle = '#c98f16'; g.fillRect(0, 0, 512, 192);
    g.fillStyle = '#e0a920'; g.fillRect(8, 8, 240, 26); g.fillRect(8, 158, 240, 26); g.fillRect(8, 62, 240, 68);
    g.fillStyle = '#2b1c08';
    for (let i = 0; i < 6; i++) for (const y of [40, 136]) g.fillRect(16 + i * 39, y, 28, 17);
    g.fillStyle = '#a3171c'; g.font = 'bold 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('GELADA', 128, 98, 210);
    g.fillStyle = '#1d1408'; g.fillRect(266, 12, 236, 168);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
      const x = 286 + i * 39, y = 33 + j * 42;
      g.fillStyle = '#4a2a10'; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill();
      if (rnd() < 0.85) { g.fillStyle = '#d8d3c4'; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.fillStyle = '#b3222a'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
    }
    g.fillStyle = '#3a240a33';
    for (let i = 0; i < 160; i++) g.fillRect(rnd() * 512, rnd() * 192, 2 + rnd() * 9, 1 + rnd() * 2);
  }, { roughness: 0.6 }));
}

// The cart alone (planks, sides, two spoked wheels and shafts), for a rigged animal to pull.
export function cartBody() {
  const g = new THREE.Group();
  const wood = 0x8b6a45, dark = 0x5e452c;
  for (let i = 0; i < 6; i++) at(box(0.24, 0.06, 2.0, i % 2 ? wood : 0x977550, { roughness: 0.9 }), -0.62 + i * 0.25, 0.85, 0, g);
  for (const x of [-0.78, 0.78]) for (let k = 0; k < 2; k++) at(box(0.05, 0.14, 2.0, dark), x, 1.0 + k * 0.2, 0, g);
  at(box(1.6, 0.34, 0.05, dark), 0, 1.07, -1.0, g);
  for (const x of [-0.92, 0.92]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.045, 6, 18), mat(0x4a3520, { roughness: 0.9 }));
    rim.rotation.y = Math.PI / 2; rim.position.set(x, 0.56, -0.15); g.add(rim);
    for (let k = 0; k < 6; k++) { const sp = box(0.04, 1.05, 0.04, dark); sp.rotation.x = (k / 6) * Math.PI; sp.position.set(x, 0.56, -0.15); g.add(sp); }
    at(cyl(0.08, 0.08, 0.12, 0x3a2a18, 8), x, 0.56, -0.15, g).rotation.z = Math.PI / 2;
  }
  for (const x of [-0.42, 0.42]) { const sh = at(box(0.06, 0.06, 2.2, dark), x, 0.95, 1.9, g); sh.rotation.x = 0.12; }
  // a sack load: melons and a crate
  at(box(0.6, 0.35, 0.45, 0xb08a52), -0.3, 1.06, -0.4, g);
  return mergePlain(g);
}

export function cart() {
  const g = new THREE.Group();
  const h = horse(0x6e4a2a);
  h.userData.keep = true;
  h.position.z = 2.2; g.add(h);
  g.userData.legs = h.userData.legs;
  at(box(1.5, 0.15, 2, 0x8b6a45), 0, 0.8, 0, g);
  for (const x of [-0.78, 0.78]) {
    at(box(0.06, 0.45, 2, 0x8b6a45), x, 1.05, 0, g);
    const w = at(cyl(0.55, 0.55, 0.08, 0x5a3d22, 12), x * 1.06, 0.55, 0, g);
    w.rotation.z = Math.PI / 2;
  }
  for (let i = 0; i < 6; i++) at(sphere(0.2, [0x2f8a3b, 0xe8b923, 0xc0392b][i % 3], 6), (i % 3 - 1) * 0.4, 1.05, (i < 3 ? -0.4 : 0.4), g);
  at(box(0.06, 0.06, 1.6, 0x8b6a45), 0.4, 0.95, 1.6, g);
  at(box(0.06, 0.06, 1.6, 0x8b6a45), -0.4, 0.95, 1.6, g);
  return mergePlain(g);
}

// A roadside banca: a wooden table on legs, a striped canvas awning on poles, a cardboard price
// sign and the goods in rows.
let awningTex = null;
function awningTexture() {
  if (awningTex) return awningTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#f4efe2' : '#d8342c'; ctx.fillRect(i * 32, 0, 32, 64); }
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < 64; y += 4) ctx.fillRect(0, y, 256, 1); // canvas weave
  awningTex = new THREE.CanvasTexture(c); awningTex.colorSpace = THREE.SRGBColorSpace;
  return awningTex;
}
export function stall(kind = 'water') {
  const g = new THREE.Group();
  const wood = 0x8b6239, dark = 0x5a3c22;
  at(box(1.7, 0.06, 0.85, wood, { roughness: 0.85 }), 0, 0.92, 0, g); // top
  for (const x of [-0.78, 0.78]) for (const z of [-0.36, 0.36]) at(box(0.06, 0.9, 0.06, dark), x, 0.45, z, g);
  at(box(1.6, 0.04, 0.75, dark), 0, 0.3, 0, g); // shelf
  for (const x of [-0.82, 0.82]) at(cyl(0.022, 0.022, 2.4, 0x9a9a9a, 6), x, 1.2, -0.42, g);
  const aw = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.1), new THREE.MeshStandardMaterial({ map: awningTexture(), side: THREE.DoubleSide, roughness: 0.9 }));
  aw.rotation.x = -Math.PI / 2 + 0.35; aw.position.set(0, 2.28, -0.05); aw.castShadow = true; g.add(aw);
  const valance = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.16), aw.material);
  valance.position.set(0, 2.08, 0.46); g.add(valance);
  // goods
  for (let i = 0; i < 9; i++) {
    const x = -0.68 + i * 0.17;
    const item = kind === 'biscoito' ? box(0.14, 0.24, 0.07, [0x2f6fb5, 0xf2f2f2, 0xe8b22c][i % 3]) : cyl(0.045, 0.045, 0.24, [0x9fd8f5, 0x7cc4e8][i % 2], 8, { roughness: 0.15 });
    at(item, x, 1.07, 0.12, g);
  }
  at(box(0.45, 0.3, 0.32, 0x2a64c8), 0.55, 0.47, 0.05, g); // isopor on the shelf
  at(box(0.47, 0.05, 0.34, 0xf4f4f4), 0.55, 0.64, 0.05, g);
  return mergePlain(g);
}

// The ET of Varginha as the three girls told it in 1996: brown oily skin, big red eyes, three bumps
// on a swollen head, and crouching. One smooth vertex-coloured mesh; `rock` sways it as it walks.
export function et() {
  const parts = [], c = new THREE.Color(), base = new THREE.Color(0x6b4128), deep = new THREE.Color(0x2e1a10), pale = new THREE.Color(0xa06b41);
  const add = (g, shade = () => 0) => {
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    const p = g.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { const k = shade(p.getX(i), p.getY(i), p.getZ(i)); c.copy(base).lerp(k < 0 ? deep : pale, Math.min(1, Math.abs(k))); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); parts.push(g);
  };
  // a ball pulled into shape: `f` moves each point of the unit sphere
  const blob = (f, shade, w = 28, h = 20) => { const g = new THREE.SphereGeometry(1, w, h), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...f(p.getX(i), p.getY(i), p.getZ(i))); add(g, shade); };
  const limb = (pts, r0, r1, n = 12) => {
    const curve = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q))), g = new THREE.TubeGeometry(curve, n, 1, 9), p = g.attributes.position;
    for (let i = 0; i <= n; i++) { const o = curve.getPointAt(i / n), r = r0 + (r1 - r0) * i / n + 0.012 * Math.sin(i / n * Math.PI * 2) ** 2; for (let j = 0; j < 10; j++) { const k = i * 10 + j; p.setXYZ(k, o.x + (p.getX(k) - o.x) * r, o.y + (p.getY(k) - o.y) * r, o.z + (p.getZ(k) - o.z) * r); } }
    add(g, (x, y) => -0.25 + 0.3 * Math.sin(y * 40));
  };
  const bump = (x, z, x0, s) => Math.exp(-((x - x0) ** 2 + (z - 0.1) ** 2) * s);
  // head: wide above, a small jaw, three ridges over the crown, sockets for the eyes
  blob((x, y, z) => {
    const jaw = y < 0 ? 1 + y * 0.5 : 1 + 0.12 * y, socket = Math.exp(-((Math.abs(x) - 0.5) ** 2 + (y + 0.02) ** 2) * 9) * Math.max(0, z);
    const top = y > 0 ? 0.3 * (bump(x, z, 0, 16) + bump(x, z, 0.55, 16) + bump(x, z, -0.55, 16)) * y : 0;
    return [x * 0.235 * jaw, 1.17 + (y * (y > 0 ? 1 : 0.95) + top) * 0.24, 0.17 + z * 0.24 * (y < 0 ? 1 + y * 0.28 : 1) - socket * 0.05];
  }, (x, y, z) => (y > 1.34 ? 0.35 : 0) + (z > 0.3 && y < 1.1 ? 0.15 : 0) - Math.exp(-((Math.abs(x) - 0.115) ** 2 + (y - 1.165) ** 2) * 180) * 0.9, 40, 28);
  // trunk: hunched forward, ribs, a round belly
  blob((x, y, z) => [x * (0.155 + 0.03 * y), 0.68 + y * 0.27, 0.02 + z * (0.125 + (y < 0 ? 0.045 : 0)) + 0.1 * y * Math.abs(y)], (x, y, z) => (z > 0.05 ? 0.28 : -0.3) + 0.16 * Math.sin(y * 75) * (y > 0.68 ? 1 : 0));
  limb([[0, 0.86, 0.06], [0, 0.95, 0.11], [0, 1.03, 0.15]], 0.062, 0.055, 6);
  for (const s of [-1, 1]) {
    blob((x, y, z) => [s * 0.135 + x * 0.062, 0.845 + y * 0.062, 0.075 + z * 0.062], () => 0, 14, 10);
    limb([[s * 0.1, 0.87, 0.08], [s * 0.18, 0.82, 0.07], [s * 0.245, 0.66, 0.03], [s * 0.24, 0.52, 0.17], [s * 0.19, 0.44, 0.27]], 0.04, 0.024);
    for (const f of [-1, 0, 1]) limb([[s * 0.19, 0.44, 0.27], [s * 0.19 + f * 0.035, 0.385, 0.315], [s * 0.185 + f * 0.05, 0.3, 0.32]], 0.016, 0.007, 5);
    limb([[s * 0.085, 0.5, 0], [s * 0.15, 0.3, 0.13], [s * 0.12, 0.13, -0.01], [s * 0.12, 0.04, 0.02]], 0.062, 0.034);
    for (const f of [-1, 1]) limb([[s * 0.12, 0.04, 0], [s * 0.12 + f * 0.035, 0.028, 0.1], [s * 0.12 + f * 0.05, 0.015, 0.18]], 0.036, 0.014, 5);
  }
  const skin = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.25 }));
  const eyes = new THREE.Mesh(mergeGeometries([-1, 1].map(s => new THREE.SphereGeometry(1, 18, 14).scale(0.062, 0.078, 0.045).rotateZ(s * 0.35).rotateY(s * 0.4).translate(s * 0.112, 1.165, 0.352))),
    new THREE.MeshPhysicalMaterial({ color: 0x5a0a06, emissive: 0x4a0300, emissiveIntensity: 0.6, roughness: 0.06, clearcoat: 1 }));
  skin.castShadow = true; skin.receiveShadow = true;
  const g = new THREE.Group(), body = new THREE.Group();
  body.add(skin, eyes); g.add(body);
  g.userData.rock = t => { body.rotation.z = 0.07 * Math.sin(t * 7); body.rotation.y = 0.16 * Math.sin(t * 7); body.position.y = 0.025 * Math.abs(Math.sin(t * 7)); body.rotation.x = 0.05 + 0.05 * Math.sin(t * 1.3); };
  return g;
}

export function ufo() {
  // the Varginha saucer: a polished lens-shaped hull with a ring skirt, a lit glass dome, a ring of
  // glowing rim lights and a faint tractor beam, readable as a silhouette from far away
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.SphereGeometry(2.6, 32, 16), new THREE.MeshStandardMaterial({ color: 0xc9d1d9, metalness: 0.9, roughness: 0.25 }));
  hull.scale.y = 0.2; g.add(hull);
  const skirt = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.16, 8, 40), new THREE.MeshStandardMaterial({ color: 0x5b6470, metalness: 0.8, roughness: 0.35 }));
  skirt.rotation.x = Math.PI / 2; g.add(skirt);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9effd8, emissive: 0x3cffb0, emissiveIntensity: 1.4, transparent: true, opacity: 0.85, roughness: 0.1 }));
  dome.position.y = 0.38; g.add(dome);
  const lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.2, 1.2), toneMapped: false }), 12);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 12; i++) lights.setMatrixAt(i, m.makeTranslation(Math.cos(i / 12 * Math.PI * 2) * 2.45, -0.05, Math.sin(i / 12 * Math.PI * 2) * 2.45));
  g.add(lights);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 3.2, 14, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x9effd8, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.y = -7.2; g.add(beam);
  g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  hull.castShadow = true;
  return g;
}

export function policeCar() {
  const g = new THREE.Group();
  at(box(1.7, 0.7, 4.2, 0xf2f2f2), 0, 0.65, 0, g);
  at(box(1.5, 0.55, 2.0, 0x222831), 0, 1.25, -0.2, g);
  at(box(1.72, 0.2, 4.22, 0x1d3f8f), 0, 0.75, 0, g);
  const lb = at(box(0.9, 0.15, 0.25, 0xff2020, { emissive: 0xff2020, emissiveIntensity: 2 }), -0.25, 1.6, -0.2, g);
  const lr = at(box(0.45, 0.15, 0.25, 0x2040ff, { emissive: 0x2040ff, emissiveIntensity: 2 }), 0.45, 1.6, -0.2, g);
  g.userData.lights = [lb, lr];
  for (const [x, z] of [[0.8, 1.3], [-0.8, 1.3], [0.8, -1.3], [-0.8, -1.3]]) at(cyl(0.32, 0.32, 0.22, 0x1a1a1a, 12), x, 0.32, z, g).rotation.z = Math.PI / 2;
  return mergePlain(g);
}

export function radarPole() {
  const g = new THREE.Group();
  at(cyl(0.1, 0.12, 4.5, 0x777777, 8), 0, 2.25, 0, g);
  at(box(0.6, 0.6, 0.9, 0x333a40), 0, 4.6, 0.2, g);
  const lens = at(cyl(0.15, 0.15, 0.1, 0x111111, 10, { metalness: 0.6, roughness: 0.1 }), 0, 4.6, 0.68, g);
  lens.rotation.x = Math.PI / 2;
  const flash = at(box(0.3, 0.12, 0.05, 0xffffff, { emissive: 0xffffff, emissiveIntensity: 0 }), 0, 4.95, 0.66, g);
  flash.material = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0 });
  flash.userData.keep = true;
  g.userData.flash = flash;
  return mergePlain(g);
}

export function tollBooth(width = 14) {
  const g = new THREE.Group();
  const roof = at(box(width + 4, 0.5, 6, 0x1f5fa8), 0, 5.2, 0, g);
  roof.castShadow = true;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.9), new THREE.MeshStandardMaterial({ map: signTexture('PEDÁGIO — PAGAMENTO EM DANO', { bg: '#1f5fa8', w: 1024, h: 96 }), side: THREE.DoubleSide }));
  sign.position.set(0, 5.2, -3.02); sign.rotation.y = Math.PI;
  g.add(sign);
  for (const x of [-width / 2 - 1, 0, width / 2 + 1]) {
    at(box(1.4, 2.4, 2.4, 0xe7e2d5), x, 1.2, 0, g);
    at(box(1.2, 0.8, 0.05, 0x7fb3d5, { metalness: 0.4, roughness: 0.2 }), x, 1.6, -1.21, g);
    at(cyl(0.12, 0.12, 4, 0xcccccc, 8), x, 3.2, 0, g);
  }
  const arms = [];
  for (const x of [-width / 4, width / 4]) {
    const pivot = new THREE.Group();
    pivot.userData.keep = true;
    at(pivot, x - width / 4 + 0.9 * Math.sign(x), 1.05, -1.4, g);
    at(box(width / 2 - 1.4, 0.12, 0.12, 0xff3030), (width / 2 - 1.4) / 2 * -Math.sign(x), 0, 0, pivot);
    arms.push(pivot);
  }
  g.userData.arms = arms;
  return mergePlain(g);
}

// The trio elétrico: a truck carrying a wall of speakers, a lit LED banner down each side, a
// railed top deck and a lighting truss. Plain parts merge; the banner and grilles are textures.
let trioTex = null;
function trioTextures() {
  if (trioTex) return trioTex;
  const led = document.createElement('canvas'); led.width = 1024; led.height = 128;
  let ctx = led.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 1024, 0);
  ['#ff2fa0', '#ffb000', '#20e0c0', '#6a5cff', '#ff2fa0'].forEach((c, i) => grad.addColorStop(i / 4, c));
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 1024, 128);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < 1024; x += 8) ctx.fillRect(x, 0, 2, 128); // LED pitch
  for (let y = 0; y < 128; y += 8) ctx.fillRect(0, y, 1024, 2);
  ctx.font = 'bold 86px "Bebas Neue", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = '#1a0630'; ctx.strokeText('TRIO DO BURACO', 512, 68);
  ctx.fillStyle = '#fff8d0'; ctx.fillText('TRIO DO BURACO', 512, 68);
  const spk = document.createElement('canvas'); spk.width = spk.height = 256;
  ctx = spk.getContext('2d');
  ctx.fillStyle = '#121214'; ctx.fillRect(0, 0, 256, 256);
  for (const [x, y, r] of [[64, 64, 52], [192, 64, 52], [64, 192, 52], [192, 192, 52]]) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, '#3a3a40'); g.addColorStop(0.25, '#0a0a0c'); g.addColorStop(0.8, '#26262a'); g.addColorStop(1, '#050506');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return (trioTex = { led: tex(led), spk: tex(spk) });
}

export function trioEletrico() {
  const g = new THREE.Group();
  const { led, spk } = trioTextures();
  const L = 13, W = 2.9, deck = 3.4;
  // chassis, cab and trailer body
  at(box(W, 0.5, L, 0x1c1c22, { metalness: 0.4, roughness: 0.6 }), 0, 0.9, 0, g);
  const cab = at(box(W, 2.2, 2.4, 0xf2f2f0, { metalness: 0.3, roughness: 0.4 }), 0, 2.05, L / 2 - 1.2, g);
  at(box(W - 0.3, 0.9, 0.05, 0x1a2630, { metalness: 0.2, roughness: 0.1 }), 0, 2.5, L / 2 + 0.01, g); // windshield
  at(box(W + 0.02, 0.12, 2.42, 0xe0204a), 0, 1.5, L / 2 - 1.2, g); // stripe
  at(box(W, deck - 1.15, L - 2.6, 0x2a1640, { roughness: 0.5 }), 0, 1.15 + (deck - 1.15) / 2, -1.3, g);
  for (const z of [L / 2 - 1.6, -1.5, -3.2, -L / 2 + 1.4]) for (const sx of [-1, 1]) {
    const w = at(cyl(0.52, 0.52, 0.38, 0x111111, 14, { roughness: 0.9 }), sx * (W / 2 - 0.1), 0.52, z, g);
    w.rotation.z = Math.PI / 2;
  }
  // speaker walls down both sides and on the back, LED banner above them
  const spkMat = new THREE.MeshStandardMaterial({ map: spk, roughness: 0.8 });
  const ledMat = new THREE.MeshStandardMaterial({ map: led, emissive: 0xffffff, emissiveMap: led, emissiveIntensity: 0.55, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(L - 2.8, 1.5), spkMat);
    s.material.map.wrapS = THREE.RepeatWrapping;
    s.geometry.attributes.uv.array.forEach((v, i, a) => { if (i % 2 === 0) a[i] = v * 6; });
    s.position.set(sx * (W / 2 + 0.01), 1.95, -1.3); s.rotation.y = sx * Math.PI / 2; g.add(s);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(L - 2.8, 0.75), ledMat);
    b.position.set(sx * (W / 2 + 0.02), 3.05, -1.3); b.rotation.y = sx * Math.PI / 2; g.add(b);
  }
  const back = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, 2.1), spkMat);
  back.position.set(0, 2.2, -L / 2 - 0.01); back.rotation.y = Math.PI; g.add(back);
  // top deck: railing and a lighting truss with coloured cans
  for (const sx of [-1, 1]) at(box(0.06, 0.06, L - 2.6, 0xc9c9c9, { metalness: 0.7, roughness: 0.3 }), sx * (W / 2 - 0.05), deck + 1.0, -1.3, g);
  for (let z = -L / 2 + 1.4; z <= L / 2 - 3; z += 1.6) for (const sx of [-1, 1]) at(box(0.05, 1.0, 0.05, 0xc9c9c9, { metalness: 0.7, roughness: 0.3 }), sx * (W / 2 - 0.05), deck + 0.5, z, g);
  for (const z of [-L / 2 + 1.2, L / 2 - 2.8]) {
    for (const sx of [-1, 1]) at(box(0.18, 2.6, 0.18, 0x9a9aa2, { metalness: 0.8, roughness: 0.3 }), sx * (W / 2 - 0.1), deck + 1.3, z, g);
    at(box(W, 0.18, 0.18, 0x9a9aa2, { metalness: 0.8, roughness: 0.3 }), 0, deck + 2.6, z, g);
  }
  at(box(0.18, 0.18, L - 4, 0x9a9aa2, { metalness: 0.8, roughness: 0.3 }), 0, deck + 2.6, -1.3, g);
  const cans = [0xff2fa0, 0x20e0c0, 0xffb000, 0x6a5cff];
  for (let i = 0; i < 8; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(cans[i % 4]).multiplyScalar(3), toneMapped: false }));
    c.position.set(0, deck + 2.45, -L / 2 + 1.6 + i * 1.25);
    g.add(c);
  }
  cab.castShadow = true;
  return mergePlain(g);
}

export function ladderRack(len = 2.6) {
  const g = new THREE.Group();
  for (const x of [-0.25, 0.25]) at(box(0.05, 0.05, len, 0xb9b9b9, { metalness: 0.6, roughness: 0.4 }), x, 0, 0, g);
  for (let z = -len / 2 + 0.15; z < len / 2; z += 0.3) at(box(0.5, 0.035, 0.035, 0xb9b9b9, { metalness: 0.6, roughness: 0.4 }), 0, 0, z, g);
  return g;
}

// Strips of a burst truck tyre lying on the asphalt (recaps shed on every highway).
export function tyreShred() {
  const g = new THREE.Group();
  const rubber = mat(0x141414, { roughness: 0.95 });
  [[0.45, 1.9, 0], [0.32, 1.2, 0.55], [0.22, 0.8, -0.4]].forEach(([r, arc, dx], i) => {
    const s = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 4, 12, arc), rubber);
    s.scale.set(1, 1, 0.35);
    s.rotation.set(Math.PI / 2, 0, i * 1.3);
    s.position.set(dx, 0.02, i * 0.3);
    g.add(s);
  });
  return g;
}

// A flattened gambá at the edge of the lane: smooth grizzled body, white face with a tapered snout,
// dark ears and a bare pink tail curling off, lying on its side. Cartoon-flat, no gore.
function ellipsoid(rx, ry, rz, color, seg = 16) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), mat(color, { roughness: 0.95, flatShading: false }));
  m.scale.set(rx, ry, rz);
  return m;
}
function tube(points, r, color, seg = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg, r, 6), mat(color, { roughness: 0.8, flatShading: false }));
}
export function roadkill() {
  const g = new THREE.Group();
  const fur = 0x8e8a84, dark = 0x3a3634, face = 0xe6e1d8;
  at(ellipsoid(0.34, 0.07, 0.17, fur), 0, 0.06, 0, g);
  at(ellipsoid(0.26, 0.05, 0.1, dark), -0.02, 0.1, -0.02, g); // darker back stripe
  at(ellipsoid(0.12, 0.06, 0.09, face), 0.36, 0.06, 0.02, g);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 10), mat(face, { flatShading: false }));
  snout.rotation.z = -Math.PI / 2; snout.position.set(0.52, 0.05, 0.03); g.add(snout);
  at(ellipsoid(0.012, 0.012, 0.012, 0xd98a8a, 8), 0.59, 0.05, 0.03, g); // nose
  for (const z of [-0.05, 0.1]) at(ellipsoid(0.03, 0.012, 0.03, dark, 8), 0.33, 0.11, z, g);
  for (const [x, z] of [[0.2, 0.17], [0.24, -0.15], [-0.18, 0.18], [-0.2, -0.16]]) at(ellipsoid(0.05, 0.02, 0.025, face, 8), x, 0.03, z, g);
  g.add(tube([[-0.32, 0.04, 0], [-0.5, 0.03, -0.08], [-0.62, 0.03, 0.04], [-0.66, 0.03, 0.16]], 0.016, 0xd99a9a));
  return g;
}

// Urubu (black vulture) waiting on the shoulder: a hunched smooth body, wings folded down its sides
// with their primaries crossing over the tail, a bare grey wrinkled head and a pale hooked beak.
export function urubu() {
  const g = new THREE.Group();
  const black = 0x141414, wing = 0x0c0c0c;
  const body = at(ellipsoid(0.15, 0.2, 0.24, black), 0, 0.4, 0, g); body.rotation.x = -0.55;
  for (const s of [-1, 1]) {
    const w = at(ellipsoid(0.05, 0.16, 0.3, wing), s * 0.12, 0.42, -0.06, g);
    w.rotation.set(-0.5, s * 0.12, s * 0.06);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.28, 10), mat(wing, { flatShading: false }));
    tip.rotation.x = Math.PI / 2 + 0.5; tip.position.set(s * 0.06, 0.25, -0.33); g.add(tip);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 12), mat(wing, { flatShading: false }));
  tail.scale.z = 0.35; tail.rotation.x = Math.PI / 2 + 0.6; tail.position.set(0, 0.24, -0.3); g.add(tail);
  g.add(tube([[0, 0.5, 0.12], [0, 0.56, 0.2], [0, 0.6, 0.25]], 0.04, 0x2a2a2a, 6)); // neck ruff to head
  at(ellipsoid(0.055, 0.05, 0.07, 0x4a4643), 0, 0.62, 0.29, g);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.08, 8), mat(0xd8d0c0, { flatShading: false }));
  beak.rotation.x = Math.PI / 2 + 0.35; beak.position.set(0, 0.6, 0.37); g.add(beak);
  for (const s of [-1, 1]) {
    const leg = at(cyl(0.012, 0.014, 0.22, 0x9a9a9a, 6), s * 0.06, 0.12, 0.02, g);
    at(ellipsoid(0.03, 0.01, 0.05, 0x8a8a8a, 8), s * 0.06, 0.01, 0.05, g);
    leg.castShadow = false;
  }
  return g;
}
