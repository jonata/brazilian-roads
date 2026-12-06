// Stylized low-poly props built from a small kit of shapes with flat-shaded PBR materials.
// Static props merge their plain parts into one mesh (mergePlain); imported scenery models come
// in through assets.js loadProps and bake.js scatterGLB.
import * as THREE from 'three';
import { mergePlain } from '../gfx/bake.js';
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

export function signPost(text, { bg, fg, w = 3, h = 1.5, poleH = 2.2, icon } = {}) {
  const g = new THREE.Group();
  const t = signTexture(text, { bg, fg, icon });
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
  panel.position.y = poleH + h / 2;
  panel.rotation.y = Math.PI; // face oncoming traffic (which travels toward +Z)
  panel.castShadow = true;
  g.add(panel);
  signBack(g, w, h, panel.position.y);
  for (const x of [-w * 0.35, w * 0.35]) at(cyl(0.05, 0.05, poleH + h * 0.5, 0x8a8a8a, 6), x, (poleH + h * 0.5) / 2, 0.03, g);
  return mergePlain(g);
}

export function warningSign(icon, caption) {
  const g = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: warningTexture(icon, caption), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  panel.position.y = 2.1;
  panel.rotation.y = Math.PI;
  g.add(panel);
  at(cyl(0.04, 0.04, 2.2, 0x8a8a8a, 6), 0, 1.1, 0.02, g);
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

export function house(color = 0xf2d16b, roof = 0xb4532a, w = 6, d = 5) {
  const g = new THREE.Group();
  at(box(w, 2.8, d, color), 0, 1.4, 0, g);
  const r = at(box(w + 0.6, 0.25, d + 0.6, roof), 0, 3.0, 0, g);
  r.rotation.x = 0.0;
  const top = at(cyl(0.01, d * 0.62, w + 0.6, roof, 4), 0, 3.6, 0, g);
  top.rotation.z = Math.PI / 2; top.rotation.x = Math.PI / 4; top.scale.set(1, 1, 0.6);
  at(box(1, 2, 0.06, 0x6b4a2b), 0, 1, d / 2 + 0.01, g);
  for (const x of [-w / 3, w / 3]) at(box(1, 0.9, 0.06, 0x7fb3d5, { metalness: 0.3, roughness: 0.2 }), x, 1.7, d / 2 + 0.01, g);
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
export function goat() {
  const g = quadruped({ body: [0.35, 0.4, 0.8], bodyColor: 0xe6dfd2, spots: 0x6b5a48, head: [0.2, 0.25, 0.35], legLen: 0.45, neck: 0.2 });
  for (const x of [-0.06, 0.06]) at(cone(0.03, 0.2, 0x555555, 4), x, 0.2, -0.05, g.userData.head).rotation.x = -0.6;
  return g;
}
export function capybara() {
  const g = quadruped({ body: [0.55, 0.5, 1.0], bodyColor: 0x9a6b44, head: [0.35, 0.38, 0.45], legLen: 0.25, tail: false });
  g.userData.head.position.y -= 0.12;
  at(box(0.2, 0.04, 0.2, 0xffa63d), 0, 0.22, 0, g.userData.head).rotation.y = 0.3; // orange on its head: very capybara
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
  const log = at(cyl(0.35, 0.45, len, 0x6b4f33, 8), 0, 0.4, 0, g);
  log.rotation.z = Math.PI / 2;
  for (let i = 0; i < 3; i++) at(sphere(1, 0x3a7d32, 6), len / 2 - i * 0.8, 0.9, (Math.random() - 0.5), g);
  return g;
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
export function melon() { const m = sphere(0.28, 0x2f8a3b, 8); m.scale.set(1, 0.85, 1.25); return m; }
export function beerCrate() { return box(0.45, 0.3, 0.32, 0xf2c230); }

export function cart() {
  const g = new THREE.Group();
  const h = horse(0x6e4a2a);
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

export function stall(kind = 'water') {
  const g = new THREE.Group();
  at(box(1.6, 0.9, 0.8, 0x2f6fb5), 0, 0.45, 0, g);
  for (const x of [-0.75, 0.75]) at(cyl(0.025, 0.025, 1.4, 0xcccccc, 5), x, 1.6, 0, g);
  const roof = at(box(1.8, 0.06, 1.1, kind === 'biscoito' ? 0xf2f2f2 : 0xe8463a), 0, 2.3, 0, g);
  roof.material = mat(kind === 'biscoito' ? 0xf2f2f2 : 0xe8463a);
  for (let i = 0; i < 8; i++) {
    const item = kind === 'biscoito' ? box(0.18, 0.28, 0.08, i % 2 ? 0x2f6fb5 : 0xf2f2f2) : cyl(0.05, 0.05, 0.25, 0x9fd8f5, 6, { transparent: true, opacity: 0.8 });
    at(item, -0.6 + i * 0.17, 1.05, 0, g);
  }
  return mergePlain(g);
}

export function et() {
  const g = new THREE.Group();
  const skin = 0x7bd05a;
  at(cyl(0.16, 0.2, 0.7, skin, 8), 0, 0.75, 0, g);
  const head = at(sphere(0.32, skin, 10), 0, 1.35, 0, g);
  head.scale.set(1.1, 1.25, 1);
  for (const x of [-0.13, 0.13]) {
    const eye = at(sphere(0.1, 0x111111, 8, { roughness: 0.1, metalness: 0.4 }), x, 1.38, 0.24, g);
    eye.scale.set(1, 1.5, 0.6);
  }
  for (const x of [-0.25, 0.25]) at(cyl(0.05, 0.05, 0.6, skin, 5), x, 0.85, 0, g).rotation.z = x > 0 ? 0.4 : -0.4;
  for (const x of [-0.08, 0.08]) at(cyl(0.06, 0.06, 0.45, skin, 5), x, 0.22, 0, g);
  return g;
}

export function ufo() {
  const g = new THREE.Group();
  const disc = at(sphere(2.4, 0xb8c2cc, 16, { metalness: 0.8, roughness: 0.3 }), 0, 0, 0, g);
  disc.scale.y = 0.22;
  at(sphere(0.9, 0x88ffcc, 12, { emissive: 0x44ffaa, emissiveIntensity: 0.6, transparent: true, opacity: 0.8 }), 0, 0.4, 0, g);
  for (let i = 0; i < 8; i++) {
    const l = at(sphere(0.12, 0xffee66, 6, { emissive: 0xffee66, emissiveIntensity: 2 }), Math.cos(i / 8 * Math.PI * 2) * 2.1, -0.1, Math.sin(i / 8 * Math.PI * 2) * 2.1, g);
    l.castShadow = false;
  }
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
    at(pivot, x - width / 4 + 0.9 * Math.sign(x), 1.05, -1.4, g);
    at(box(width / 2 - 1.4, 0.12, 0.12, 0xff3030), (width / 2 - 1.4) / 2 * -Math.sign(x), 0, 0, pivot);
    arms.push(pivot);
  }
  g.userData.arms = arms;
  return mergePlain(g);
}

export function trioEletrico() {
  const g = new THREE.Group();
  at(box(3, 3, 12, 0x7a2fd0), 0, 2, 0, g);
  for (let i = 0; i < 6; i++) at(box(0.9, 0.9, 0.3, 0x111111), (i % 2 ? 1 : -1) * 1.1, 2.4 + (i >> 1) * 0.9, 6.05, g);
  for (let i = 0; i < 10; i++) {
    const l = at(sphere(0.15, 0xffffff, 6, { emissive: [0xff3399, 0x33ffcc, 0xffee33][i % 3], emissiveIntensity: 2.5 }), -1.5 + (i % 2) * 3, 3.6, -5.5 + i * 1.2, g);
    l.castShadow = false;
  }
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

// A flattened gambá at the edge of the lane: cartoon-flat, no gore.
export function roadkill() {
  const g = new THREE.Group();
  const fur = 0x5d5148, belly = 0x8a7d70;
  const body = sphere(0.24, fur, 10); body.scale.set(1.5, 0.22, 0.8); body.position.y = 0.04; g.add(body);
  const head = sphere(0.1, belly, 8); head.scale.set(1.3, 0.4, 1); head.position.set(0.42, 0.03, 0.05); g.add(head);
  const tail = cyl(0.025, 0.012, 0.5, 0x9a8d80, 5); tail.rotation.z = Math.PI / 2; tail.rotation.y = 0.5; tail.position.set(-0.55, 0.02, -0.12); g.add(tail);
  for (const [x, z] of [[0.25, 0.22], [0.25, -0.22], [-0.2, 0.25], [-0.2, -0.25]]) { const l = box(0.06, 0.03, 0.16, fur); l.position.set(x, 0.02, z); l.rotation.y = Math.sign(z) * 0.6; g.add(l); }
  return g;
}

// Urubu (black vulture): waiting on the shoulder, hunched, bare grey head.
export function urubu() {
  const g = new THREE.Group();
  const black = 0x161616;
  const body = sphere(0.16, black, 10); body.scale.set(1, 1.1, 1.7); body.position.y = 0.38; body.rotation.x = -0.5; g.add(body);
  for (const s of [-1, 1]) { const w = box(0.05, 0.2, 0.4, 0x0e0e0e); w.position.set(s * 0.15, 0.4, -0.05); w.rotation.x = -0.45; g.add(w); }
  const neck = cyl(0.035, 0.05, 0.12, 0x2a2a2a, 6); neck.position.set(0, 0.55, 0.2); neck.rotation.x = 0.5; g.add(neck);
  const head = sphere(0.06, 0x3c3a38, 8); head.scale.set(0.9, 0.9, 1.3); head.position.set(0, 0.6, 0.28); g.add(head);
  const beak = cone(0.025, 0.08, 0xcfc7b8, 5); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.59, 0.36); g.add(beak);
  const tail = box(0.14, 0.03, 0.18, 0x0e0e0e); tail.position.set(0, 0.25, -0.3); tail.rotation.x = 0.5; g.add(tail);
  for (const s of [-1, 1]) { const l = cyl(0.015, 0.015, 0.22, 0x8a8a8a, 4); l.position.set(s * 0.06, 0.11, 0); g.add(l); }
  return g;
}
