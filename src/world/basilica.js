// The Basílica de Aparecida on its hill. The terrain mesh ends WORLD_HALF metres from the road, so
// the hill brings its own ground: it starts at that edge and rises to a level terrace.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD_HALF, smooth, vnoise } from './terrain.js';

const LONG = 190, WIDE = 250, U = 158, RISE = 9;

export const basilicaSite = terrain => {
  const z = terrain.length * 0.78;
  return { z, u: U, y: terrain.heightLocal(WORLD_HALF, z) + RISE };
};

// Height of the hill at (u, z); it meets the terrain at u = WORLD_HALF.
export function hillHeight(terrain, u, z) {
  const site = basilicaSite(terrain), edge = terrain.heightLocal(WORLD_HALF, z);
  const d = Math.hypot((u - site.u) / 118, (z - site.z) / 170);
  const slope = edge + (u - WORLD_HALF) * 0.02 + vnoise(u * 0.05, z * 0.05) * 1.5 * smooth(0, 25, u - WORLD_HALF);
  return slope + (site.y - slope) * smooth(1, 0.58, d) * smooth(0, 26, u - WORLD_HALF);
}

function hill(terrain, material) {
  const site = basilicaSite(terrain), NZ = 40, NU = 22, pos = [], uv = [], idx = [];
  for (let i = 0; i <= NZ; i++) {
    const dz = ((i / NZ) * 2 - 1) * LONG, z = site.z + dz, width = 2 + WIDE * smooth(LONG, LONG * 0.55, Math.abs(dz));
    for (let k = 0; k <= NU; k++) {
      const s = k / NU, u = WORLD_HALF - 0.6 + s * width, x = terrain.xAt(u, z);
      pos.push(x, hillHeight(terrain, Math.max(u, WORLD_HALF), z) - (k ? 0 : 0.15) - 30 * smooth(0.8, 1, s), z);
      uv.push(x / 6, z / 6);
      if (i < NZ && k < NU) { const p = i * (NU + 1) + k, q = p + NU + 1; idx.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => [0.7, 0.95, 0.7][i % 3]), 3)); // the green of the pastures around it
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, material);
  m.receiveShadow = true;
  return m;
}

// One bay of the walls, 8 m square: brick courses, a tall arched window in a stone frame.
function wallTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#a5674a'; x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 32; r++) for (let b = 0; b < 16; b++) {
    const v = (vnoise(b * 3.7 + r, r * 5.1) + 1) / 2;
    x.fillStyle = `rgba(${v > 0.5 ? '225,160,120' : '80,35,22'},${Math.abs(v - 0.5) * 0.5})`;
    x.fillRect(b * 16 + (r % 2) * 8, r * 8, 15, 7);
  }
  x.fillStyle = '#d9cdb4'; x.fillRect(0, 0, 256, 14);
  const arch = (w, top, bottom, fill) => { x.fillStyle = fill; x.beginPath(); x.moveTo(128 - w, bottom); x.lineTo(128 - w, top + w); x.arc(128, top + w, w, Math.PI, 0); x.lineTo(128 + w, bottom); x.fill(); };
  arch(58, 40, 226, '#d9cdb4');
  arch(44, 54, 226, '#26333d');
  x.strokeStyle = '#8f8b80'; x.lineWidth = 5;
  x.beginPath(); x.moveTo(128, 54); x.lineTo(128, 226); for (const y of [100, 142, 184]) { x.moveTo(84, y); x.lineTo(172, y); } x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Texture coordinates in bays of 8 m, laid along whichever way a wall faces.
function bays(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (Math.abs(n.getX(i)) > Math.abs(n.getZ(i)) ? p.getZ(i) : p.getX(i)) / 8 + 0.5; uv[i * 2 + 1] = p.getY(i) / 8; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);

// A pitched roof `len` long over a wall `w` wide, ridge along z.
function pitched(w, h, len, y) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2 - 1.5, 0), new THREE.Vector2(w / 2 + 1.5, 0), new THREE.Vector2(0, h)]);
  return new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false }).translate(0, y, -len / 2);
}

function church() {
  const g = new THREE.Group(), brick = [], stone = [], roof = [];
  // a Greek cross: four equal arms, lower chapels in the corners between them
  for (const a of [0, Math.PI / 2]) {
    brick.push(box(34, 32, 112, 0, -8, 0).rotateY(a));
    roof.push(pitched(34, 9, 113, 24).rotateY(a));
    for (const e of [-1, 1]) {
      stone.push(box(30, 1.6, 6, 0, 10, e * 59).rotateY(a)); // porch across each front
      for (const px of [-13, -6.5, 0, 6.5, 13]) stone.push(box(1.5, 18, 1.5, px, -8, e * 61).rotateY(a));
    }
  }
  brick.push(box(66, 24, 66, 0, -8, 0));
  roof.push(box(68, 1.2, 68, 0, 16, 0));
  stone.push(new THREE.CylinderGeometry(20, 21, 15, 32).translate(0, 37, 0), new THREE.CylinderGeometry(22, 22, 1.6, 32).translate(0, 45, 0));
  const dome = new THREE.SphereGeometry(20.5, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.05, 1).translate(0, 45.5, 0);
  roof.push(dome);
  for (let i = 0; i < 16; i++) stone.push(box(1.2, 13, 1.2, 21, 31, 0).rotateY((i / 16) * Math.PI * 2)); // pilasters round the drum
  stone.push(new THREE.CylinderGeometry(2.6, 3, 7, 12).translate(0, 69.5, 0), box(0.7, 7, 0.7, 0, 74, 0), box(3.6, 0.7, 0.7, 0, 78, 0));
  // the tower stands apart, beside the front
  brick.push(box(11, 88, 11, -44, -8, -44));
  for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) stone.push(box(1.8, 91, 1.8, -44 + dx * 5.6, -8, -44 + dz * 5.6));
  stone.push(box(13.5, 1.6, 13.5, -44, 82, -44), box(0.8, 9, 0.8, -44, 97, -44), box(4.4, 0.8, 0.8, -44, 102, -44));
  roof.push(new THREE.ConeGeometry(8.5, 14, 4).rotateY(Math.PI / 4).translate(-44, 90.6, -44));
  stone.push(box(126, 17, 126, 0, -18, 0)); // the paved terrace it stands on
  const add = (list, mat) => { const m = new THREE.Mesh(mergeGeometries(list.map(x => (x.index ? x.toNonIndexed() : x))), mat); g.add(m); };
  add(brick.map(bays), new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 }));
  add(stone, new THREE.MeshStandardMaterial({ color: 0xd5cab2, roughness: 0.9 }));
  add(roof, new THREE.MeshStandardMaterial({ color: 0x5f7f86, roughness: 0.55, metalness: 0.2 }));
  return g;
}

// Round tree crowns along the foot of the terrace and down the slope.
function grove(terrain, rnd) {
  const site = basilicaSite(terrain), list = [], c = new THREE.Color();
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI * 2, r = i < 55 ? 1 + rnd() * 0.12 : 1.15 + rnd() * 0.5;
    const u = site.u + Math.cos(a) * 82 * r, z = site.z + Math.sin(a) * 88 * r;
    if (u < WORLD_HALF + 4) continue;
    const s = 3 + rnd() * 3.5, g = new THREE.IcosahedronGeometry(s, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const w = 1 + 0.22 * vnoise(p.getX(k) * 0.7 + i, p.getZ(k) * 0.7 + p.getY(k)); p.setXYZ(k, p.getX(k) * w, p.getY(k) * w * 0.85, p.getZ(k) * w); }
    g.computeVertexNormals();
    const col = new Float32Array(p.count * 3);
    c.setHSL(0.24 + rnd() * 0.07, 0.38, 0.13 + rnd() * 0.07);
    for (let k = 0; k < p.count; k++) { const l = 0.55 + 0.45 * smooth(-s, s, p.getY(k)); col.set([c.r * l, c.g * l, c.b * l], k * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    list.push(g.translate(terrain.xAt(u, z), hillHeight(terrain, u, z) + s * 0.55, z));
  }
  return new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
}

export function basilica(terrain, rnd, ground) {
  const g = new THREE.Group(), site = basilicaSite(terrain), c = church();
  c.position.set(terrain.xAt(site.u, site.z), site.y + 1, site.z);
  c.rotation.y = terrain.heading(site.z) + 0.4;
  g.add(hill(terrain, ground), grove(terrain, rnd), c);
  return g;
}
