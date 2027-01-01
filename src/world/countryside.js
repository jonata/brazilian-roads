// Draws the farmland planned by farmland.js: the hills beyond the drivable terrain, crops in rows,
// barbed wire, ponds, gates, termite mounds, and the woods and farmsteads of the middle distance.
// Crops are cut-out strips and fields are merged meshes: a whole plantation is a few hundred
// triangles, and everything of one material in a stretch of road is one draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_HALF, vnoise } from './terrain.js';
import { basilicaSite } from './basilica.js';
import { FAR, FENCE, FIELD, farHeight, fenced, groundTone, pondSheet } from './farmland.js';
import { floraCard, FLORA } from './flora.js';
import { scatter, scatterGLB } from '../gfx/bake.js';
import { puddleMask } from '../gfx/surfaces.js';
import crops from './img/crops.webp';

const STRETCH = 300; // metres of road per merged mesh

let cropMat = null;
function cropMaterial() {
  if (cropMat) return cropMat;
  const map = new THREE.TextureLoader().load(crops);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
  cropMat = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  // lit from above on both faces, like the trees (flora.js)
  cropMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);'); };
  cropMat.customProgramCacheKey = () => 'crop';
  return cropMat;
}

// Quads gathered per stretch of road.
export class Strips {
  constructor() { this.parts = new Map(); }
  // corners a, b (foot) and c, d (top, above b and a); `v`: row of the texture, `ua`, `ub`: along it
  quad(a, b, c, d, [v0, v1], ua, ub, dark, light) {
    const k = Math.floor((a[2] + b[2]) / 2 / STRETCH);
    if (!this.parts.has(k)) this.parts.set(k, { pos: [], uv: [], col: [], idx: [] });
    const p = this.parts.get(k), n = p.pos.length / 3;
    p.pos.push(...a, ...b, ...c, ...d);
    p.uv.push(ua, v0, ub, v0, ub, v1, ua, v1);
    for (const l of [dark, dark, light, light]) p.col.push(l * 1.02, l, l * 0.94);
    p.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  build(material) {
    return [...this.parts.values()].map(p => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(p.col, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(p.idx);
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      return m;
    });
  }
}
const CANE = [0.752, 0.998], COFFEE = [0.502, 0.74], CANE_TOP = [0.01, 0.49];

function cane(terrain, plot, out, rnd, coarse) {
  const { side } = plot, H = 2.7, at = (u, z, up) => [terrain.xAt(side * u, z), terrain.heightLocal(side * u, z) + up, z];
  const open = (u, z) => !terrain.padAt(side * u, z, 3);
  const z0 = plot.z0 + 2, z1 = plot.z1 - 2, step = coarse ? 8 : 5;
  for (let z = z0; z < z1 - 0.5; z += step) {
    const e = Math.min(z1, z + step), o = rnd();
    // the wall of the field, two rows deep, then its top as a sheet with a few rows standing out
    for (const [u, dark] of [[FIELD, 0.62], [FIELD + 1.1, 0.5]]) {
      if (!open(u, z) || !open(u, e)) continue;
      const h = H + rnd() * 0.5;
      out.quad(at(u, z, -0.1), at(u, e, -0.1), at(u, e, h), at(u, z, h), CANE, z / 12 + o, e / 12 + o, dark, 1.05);
    }
    const cells = coarse ? 3 : 5, w = (plot.u1 - FIELD - 1) / cells;
    for (let k = 0; k < cells; k++) {
      const a = FIELD + 1 + k * w, b = a + w;
      if (![[a, z], [b, z], [a, e], [b, e]].every(([u, zz]) => open(u, zz))) {
        // a clearing round a house: close the field towards it
        if (open(a, z) && open(a, e)) out.quad(at(a, z, 0), at(a, e, 0), at(a, e, H), at(a, z, H), CANE, z / 12, e / 12, 0.5, 1);
        if (open(b, z) && open(b, e)) out.quad(at(b, z, 0), at(b, e, 0), at(b, e, H), at(b, z, H), CANE, z / 12, e / 12, 0.5, 1);
        continue;
      }
      const l = 0.78 + rnd() * 0.2, t = rnd() * 0.25;
      out.quad(at(a, z, H - 0.75), at(a, e, H - 0.75), at(b, e, H - 0.75), at(b, z, H - 0.75), CANE_TOP, t, t + 0.24, l, l);
      out.quad(at(a, z, 1.2), at(a, e, 1.2), at(a, e, H + 0.45), at(a, z, H + 0.45), CANE, z / 12 + k * 0.37, e / 12 + k * 0.37, 0.7, 1.1);
    }
  }
  for (const z of [z0, z1]) for (let u = FIELD; u < plot.u1; u += 6) {
    const e = Math.min(plot.u1, u + 6);
    if (open(u, z) && open(e, z)) out.quad(at(u, z, -0.1), at(e, z, -0.1), at(e, z, H + 0.2), at(u, z, H + 0.2), CANE, u / 12, e / 12, 0.6, 1.05);
  }
}

// Hedges running away from the road: coffee, or this year's cane just out of the ground.
function rows(terrain, plot, out, rnd, { gap, height, half, tex, tile, from = FIELD, coarse }) {
  const { side } = plot, step = coarse ? 9 : 3.6;
  for (let z = plot.z0 + 2 + Math.max(0, plot.skew * 50); z < plot.z1 - 2 + Math.min(0, plot.skew * 50); z += gap) {
    const shift = rnd(), h = height * (0.9 + rnd() * 0.2);
    for (let u = from; u < plot.u1 - 0.5; u += step) {
      const e = Math.min(plot.u1, u + step), za = z - (u - from) * plot.skew, zb = z - (e - from) * plot.skew;
      if (terrain.padAt(side * u, za, 2.5) || terrain.padAt(side * e, zb, 2.5)) continue;
      const lump = uu => h * (1 + 0.2 * vnoise(uu * 0.9, z * 3.1)); // bush by bush
      const p = (uu, zz, dz, up) => [terrain.xAt(side * uu, zz + dz), terrain.heightLocal(side * uu, zz) + up, zz + dz];
      for (const s of [-1, 1]) out.quad(p(u, za, s * half, -0.08), p(e, zb, s * half, -0.08), p(e, zb, s * half * 0.12, lump(e)), p(u, za, s * half * 0.12, lump(u)), tex, u / tile + shift, e / tile + shift, 0.55, 1.1);
      if (u === from) out.quad(p(u, za, -half, -0.08), p(u, za, half, -0.08), p(u, za, half * 0.5, h * 0.93), p(u, za, -half * 0.5, h * 0.93), tex, shift, shift + (half * 2) / tile, 0.6, 1);
    }
  }
}

// Still, silty water: the sky in it is broken by ripples and never as bright as the sky itself.
function pondWater() {
  const m = new THREE.MeshStandardMaterial({ color: 0x3a4a38, roughness: 0.16, side: THREE.DoubleSide });
  m.onBeforeCompile = sh => {
    sh.uniforms.tRipple = { value: puddleMask() };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D tRipple;')
      .replace('#include <opaque_fragment>', `float far = 1.0 - smoothstep(25.0, 110.0, length(vViewPosition));
        float rip = texture2D(tRipple, vAt.xz / vec2(3.1, 1.3)).r + texture2D(tRipple, vAt.zx / vec2(1.7, 5.3)).r - 1.0;
        float calm = texture2D(tRipple, vAt.xz / 24.0).r;
        outgoingLight *= 0.5 + 0.3 * smoothstep(0.35, 0.65, calm) + rip * 0.75 * mix(0.35, 1.0, far);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'pond';
  return m;
}

function pond(terrain, p) {
  const pos = [], idx = [], [u0, u1, z0, z1] = pondSheet(p);
  for (const z of [z0, (z0 + z1) / 2, z1]) for (const u of [u0, u1]) pos.push(terrain.xAt(p.side * u, z), p.water, z);
  for (const k of [0, 2]) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

export const tint = (geo, hex) => {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex), a = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv');
  return g;
};
const box = (hex, w, h, d, x, y, z) => tint(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), hex);
const gabled = (hex, w, h, len, x, y, z) => tint(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]), { depth: len, bevelEnabled: false }).translate(x, y, z - len / 2), hex);

// The big house, the barn and the silo, on foundations deep enough for a hillside.
function farmstead() {
  const parts = [
    box(0xe9e2d2, 18, 7, 9, 0, -3, 0), gabled(0x9a4a2c, 10.6, 2.9, 19.6, 0, 4, 0).rotateY(Math.PI / 2),
    box(0x8d8779, 13, 8, 22, 26, -3, 4), gabled(0x8f979a, 14.6, 3, 23.4, 26, 5, 4),
    tint(new THREE.CylinderGeometry(2.6, 2.6, 15, 14).translate(37, 4.5, -4), 0xb9bfc1), tint(new THREE.ConeGeometry(2.9, 2, 14).translate(37, 13, -4), 0x9aa2a5),
    box(0x3b2a1e, 4.5, 4.6, 0.3, 26, 0, -7.1), box(0x3f5f86, 1.4, 1.5, 0.2, -5, 1.4, -4.6), box(0x3f5f86, 1.4, 1.5, 0.2, 5, 1.4, -4.6), box(0x5b3a26, 1.4, 2.5, 0.2, 0, 0, -4.6),
  ];
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeGeometries(parts.map(p => { p.computeVertexNormals(); return p; })), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
  return g;
}

function termiteMound() {
  const g = new THREE.CylinderGeometry(0.12, 0.62, 1, 7, 3, false).translate(0, 0.45, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const w = 1 + 0.22 * vnoise(p.getX(i) * 5 + 3, p.getZ(i) * 5 + p.getY(i) * 3); p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w); }
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a5236 }));
}

const FAR_COLS = [WORLD_HALF - 1.5, 76, 86, 100, 116, 134, 154, 176, 200, 228, 260, 295, FAR];

export function hills(terrain, material, { height = farHeight, tone = groundTone } = {}) {
  const out = [], dz = 10;
  for (const side of [-1, 1]) for (let z0 = terrain.start - 100; z0 < terrain.end + 100; z0 += 400) {
    const rowsN = 40, pos = [], uv = [], col = [], surf = [], idx = [], n = FAR_COLS.length;
    for (let r = 0; r <= rowsN; r++) for (let j = 0; j < n; j++) {
      const z = z0 + r * dz, u = side * FAR_COLS[j], x = terrain.xAt(u, z), t = tone(terrain, j ? u : side * WORLD_HALF, z);
      pos.push(x, height(terrain, u, z) - (j ? 0 : 0.3), z);
      uv.push(x / 6, z / 6); col.push(...t.color); surf.push(t.bare, 0, 0);
      if (r < rowsN && j < n - 1) { const a = r * n + j, b = a + n; side > 0 ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    const g = new THREE.BufferGeometry();
    for (const [k, v, s] of [['position', pos, 3], ['uv', uv, 2], ['color', col, 3], ['surf', surf, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s));
    g.setIndex(idx); g.computeVertexNormals();
    out.push(new THREE.Mesh(g, material));
  }
  return out;
}

export function buildCountryside(group, terrain, quality, rnd, ground) {
  const low = !quality.surfaceMaps, high = quality.shadows > 1, { farm } = terrain, strips = new Strips();
  group.add(...hills(terrain, ground));
  const trees = {}, plant = (kind, u, z, scale, sink = 0.2) => {
    const x = terrain.xAt(u, z);
    (trees[kind] ||= []).push({ x, y: farHeight(terrain, u, z) - sink, z, rot: rnd() * 6.28, scale });
  };
  const shrine = terrain.route.landmark === 'basilica' ? basilicaSite(terrain) : null;
  const holy = (u, z) => shrine && u > 60 && Math.abs(z - shrine.z) < 215;

  for (const plot of farm.plots) {
    const { side, kind, z0, z1, u1 } = plot, clear = (u, z) => !terrain.padAt(side * u, z, 3.5);
    if (kind === 'cane') cane(terrain, plot, strips, rnd, low);
    if (kind === 'coffee') rows(terrain, plot, strips, rnd, { gap: 3.4, height: 1.75, half: 0.95, tex: COFFEE, tile: 8, coarse: low });
    if (kind === 'ploughed') rows(terrain, plot, strips, rnd, { gap: low ? 3 : 2, height: 0.55, half: 0.3, tex: CANE, tile: 4, coarse: low });
    if (kind === 'orange') for (let z = z0 + 4; z < z1 - 3; z += 6.4) for (let u = FIELD + 2; u < u1; u += 5.6) if (clear(u, z)) plant('mango', side * u, z, 0.36 + rnd() * 0.08, 0.35);
    if (kind === 'euca') for (let z = z0 + 3; z < z1 - 2; z += low ? 6 : 4) for (let u = FIELD + 1; u < u1; u += low ? 7 : 5) if (clear(u, z)) plant('euca', side * (u + rnd() * 0.5), z + rnd() * 0.5, 0.72 + rnd() * 0.16);
    if (kind === 'woods') for (let i = 0, n = (z1 - z0) * (low ? 0.8 : 1.4); i < n; i++) {
      const z = z0 + 2 + rnd() * (z1 - z0 - 4), t = rnd(), u = FIELD + t * (u1 - FIELD);
      if (clear(u, z)) plant(t < 0.1 ? 'shrub' : ['mango', 'mango', 'bamboo', 'cerrado', 'shrub', 'ipe'][Math.floor(rnd() * 5.25)], side * u, z, 0.55 + rnd() * 0.5);
    }
    // the hedge or the row of trees the fields end in
    if (u1 > 50 || kind !== 'pasture') for (let z = z0; z < z1; z += low ? 7 : 4.5) if (rnd() < 0.75 && !holy(side * u1, z)) plant(rnd() < 0.45 ? 'shrub' : rnd() < 0.7 ? 'mango' : 'bamboo', side * (u1 + 3 + rnd() * 4), z, 0.5 + rnd() * 0.45);
  }
  // woods in the folds of the hills
  for (const side of [-1, 1]) for (let z = terrain.start - 90; z < terrain.end + 260; z += low ? 34 : 20) {
    const u = side * (WORLD_HALF + 14 + rnd() ** 1.3 * (FAR - WORLD_HALF - 40)), n = 5 + Math.floor(rnd() * (low ? 7 : 13)), palms = rnd() < 0.15;
    if (holy(u, z)) continue;
    for (let i = 0; i < n; i++) {
      const uu = u + (rnd() - 0.5) * 44, zz = z + (rnd() - 0.5) * 30;
      if (Math.abs(uu) > WORLD_HALF + 4 && Math.abs(uu) < FAR - 8 && !holy(uu, zz)) plant(['mango', 'mango', 'bamboo', 'cerrado', 'shrub', 'ipe'][Math.floor(rnd() * 5.3)], uu, zz, 0.75 + rnd() * 0.55, 0.5);
    }
  }
  // bushes and reeds leaning over the water
  for (const p of farm.ponds) {
    const [u0, u1, a, b] = pondSheet(p), cu = (u0 + u1) / 2, cz = (a + b) / 2;
    for (let i = 0; i < 26; i++) {
      const t = rnd() * 6.28, dir = [Math.cos(t), Math.sin(t)];
      // out from the middle to where the bank comes up through the water
      let d = 3; while (d < 20 && terrain.heightLocal(p.side * (cu + dir[0] * d), cz + dir[1] * d) < p.water + 0.05) d += 0.5;
      plant(i % 3 ? 'shrub' : 'bamboo', p.side * (cu + dir[0] * d), cz + dir[1] * d, i % 3 ? 0.35 + rnd() * 0.5 : 0.12 + rnd() * 0.1, 0.12);
    }
  }
  for (const [k, list] of Object.entries(trees)) scatterGLB(group, floraCard(k), list, { height: FLORA[k].height, shadows: false, chunk: STRETCH });
  group.add(...strips.build(cropMaterial()));

  // barbed wire: posts, and three strands from post to post
  const posts = [], wire = new Map(), gap = low ? 4.2 : 3;
  for (const side of [-1, 1]) {
    let last = null;
    for (let z = terrain.start; z < terrain.end; z += gap) {
      if (!fenced(terrain, side, z)) { last = null; continue; }
      const u = side * (FENCE + 0.12 * vnoise(z * 1.7, side)), x = terrain.xAt(u, z), y = terrain.heightLocal(u, z);
      posts.push({ x, y: y - 0.15, z, rot: rnd() * 3, scale: 0.92 + rnd() * 0.16 });
      if (last) { const k = Math.floor(z / STRETCH); if (!wire.has(k)) wire.set(k, []); for (const h of [0.45, 0.8, 1.14]) wire.get(k).push(last[0], last[1] + h, last[2], x, y + h, z); }
      last = [x, y, z];
    }
  }
  const post = new THREE.Group();
  post.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 1.45, 5).translate(0, 0.72, 0), new THREE.MeshStandardMaterial({ color: 0x6f5a45 })));
  for (let z = terrain.start; z < terrain.end; z += STRETCH) scatter(group, post, posts.filter(p => p.z >= z && p.z < z + STRETCH), { shadows: false });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x5c5a55, transparent: true, opacity: 0.7 });
  for (const pts of wire.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); group.add(new THREE.LineSegments(g, wireMat)); }

  // termite mounds, the pasture's own monuments
  const mounds = [];
  for (const p of farm.plots) if (p.kind === 'pasture') for (let i = 0, n = 3 + rnd() * 9; i < n; i++) {
    const u = p.side * (FENCE + 2 + rnd() * 42), z = p.z0 + rnd() * (p.z1 - p.z0);
    if (!terrain.padAt(u, z, 2)) mounds.push({ x: terrain.xAt(u, z), y: terrain.heightLocal(u, z) - 0.08, z, rot: rnd() * 6, scale: 0.6 + rnd() * 0.75 });
  }
  scatter(group, termiteMound(), mounds, { shadows: high, smooth: true });

  if (farm.ponds.length) {
    const m = new THREE.Mesh(mergeGeometries(farm.ponds.map(p => pond(terrain, p))), pondWater());
    m.receiveShadow = true;
    group.add(m);
  }
  const steads = [];
  for (let z = 40 + rnd() * 120, side = rnd() < 0.5 ? -1 : 1; z < terrain.end + 60; z += 170 + rnd() * 130, side = -side) {
    const u = side * (105 + rnd() * 45);
    if (!holy(u, z)) steads.push({ x: terrain.xAt(u, z), y: farHeight(terrain, u, z) + 0.6, z, rot: terrain.heading(z) + (side > 0 ? Math.PI / 2 : -Math.PI / 2) + (rnd() - 0.5), scale: 1 });
  }
  scatterGLB(group, farmstead(), steads, { shadows: false, grounded: false, chunk: 600 });
}
