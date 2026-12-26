// Vegetation with a more natural read than the low-poly kit: noisy canopies built from many
// displaced lobes, normals bent outward from the crown (soft, cloud-like shading), baked
// ambient occlusion and colour variation, branching trunks, and drooping palm fronds.
// Every generator returns a Group of meshes whose geometry carries a `color` attribute, so
// bake.js can merge it into one instanced draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const white = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true });

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function noise3(x, y, z) {
  return (Math.sin(x * 1.7 + Math.sin(y * 2.3)) + Math.sin(y * 1.9 + Math.sin(z * 2.1)) + Math.sin(z * 2.2 + Math.sin(x * 1.6))) / 3;
}

function paint(geo, fn) {
  const p = geo.attributes.position, n = p.count;
  const col = new Float32Array(n * 3);
  const v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(p, i);
    fn(v, c, i);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

function mesh(geo) { return new THREE.Mesh(geo, white); }

// Crown made of lobes inside an ellipsoid (rx, ry, rz) centred at `c`.
function crown(rand, c, rx, ry, rz, lobes, lobeR, colors, detail = 2) {
  const parts = [];
  for (let i = 0; i < lobes; i++) {
    const a = rand() * Math.PI * 2, e = (rand() - 0.35) * Math.PI * 0.8, k = 0.35 + rand() * 0.65;
    const r = lobeR * (0.7 + rand() * 0.6);
    const g = new THREE.IcosahedronGeometry(r, detail);
    const seed = rand() * 100;
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), y = p.getY(j), z = p.getZ(j);
      const d = 1 + noise3(x * 2.2 + seed, y * 2.2, z * 2.2 - seed) * 0.28;
      p.setXYZ(j, x * d, y * d * 0.85, z * d);
    }
    g.translate(c.x + Math.cos(a) * Math.cos(e) * rx * k, c.y + Math.sin(e) * ry * k, c.z + Math.sin(a) * Math.cos(e) * rz * k);
    g.userData.tint = rand();
    parts.push(g);
  }
  const tints = parts.map(g => g.userData.tint);
  let geo = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
  // which lobe each vertex came from, for per-lobe colour
  const lobeOf = new Float32Array(geo.attributes.position.count);
  let off = 0;
  parts.forEach((g, i) => { const n = (g.index ? g.index.count : g.attributes.position.count); lobeOf.fill(tints[i], off, off + n); off += n; });
  geo.computeVertexNormals();
  const p = geo.attributes.position, nrm = geo.attributes.normal;
  const v = new THREE.Vector3(), o = new THREE.Vector3(), fn = new THREE.Vector3();
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); }
  const ca = new THREE.Color(colors[0]), cb = new THREE.Color(colors[1]), dark = new THREE.Color(colors[2] ?? colors[0]).multiplyScalar(0.45);
  paint(geo, (pt, out, i) => {
    o.copy(pt).sub(c);
    const rad = Math.sqrt((o.x / rx) ** 2 + (o.y / ry) ** 2 + (o.z / rz) ** 2);
    // bend normals outward from the crown centre: the whole tree shades like one soft volume
    v.copy(o).divide(new THREE.Vector3(rx * rx, ry * ry, rz * rz)).normalize();
    fn.fromBufferAttribute(nrm, i);
    v.lerp(fn, 0.12).normalize();
    nrm.setXYZ(i, v.x, v.y, v.z);
    const h = (pt.y - minY) / (maxY - minY || 1);
    const ao = THREE.MathUtils.clamp(0.25 + rad * 0.55 + h * 0.35, 0.2, 1.1);
    out.copy(ca).lerp(cb, lobeOf[i]).lerp(dark, 1 - Math.min(1, ao)).multiplyScalar(Math.min(1, ao) * 0.85 + 0.15);
  });
  return geo;
}

// Tapered, slightly crooked trunk with a couple of branches reaching into the crown.
function trunk(rand, h, r0, r1, color, branches = 3, lean = 0.08) {
  const parts = [];
  const t = new THREE.CylinderGeometry(r1, r0, h, 8, 4);
  const p = t.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + h / 2, k = y / h;
    p.setX(i, p.getX(i) + Math.sin(k * 3 + rand()) * 0.06 + lean * k * k * h * 0.3);
  }
  t.translate(0, h / 2, 0);
  parts.push(t);
  for (let b = 0; b < branches; b++) {
    const bl = h * (0.35 + rand() * 0.25);
    const g = new THREE.CylinderGeometry(r1 * 0.35, r1 * 0.7, bl, 5).translate(0, bl / 2, 0);
    g.rotateZ(0.6 + rand() * 0.4);
    g.rotateY(rand() * Math.PI * 2);
    g.translate(0, h * (0.6 + rand() * 0.3), 0);
    parts.push(g);
  }
  const geo = mergeGeometries(parts.map(g => g.toNonIndexed()));
  geo.computeVertexNormals();
  const base = new THREE.Color(color);
  return paint(geo, (pt, out) => out.copy(base).multiplyScalar(0.55 + Math.min(1, pt.y / h) * 0.45 + (rand() - 0.5) * 0.08));
}

// Palm frond: a drooping spine with leaflets on both sides (double-sided strip).
function frond(rand, len, droop, color) {
  const segs = 8, pos = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * len, y = -droop * t * t * len;
    const w = Math.sin(Math.PI * Math.min(1, t * 1.15)) * 0.55 + 0.05;
    const zig = (i % 2 ? 0.08 : -0.04);
    pos.push(-w, y + zig, z, 0, y + 0.06, z, w, y + zig, z);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g = g.toNonIndexed();
  g.computeVertexNormals();
  const c = new THREE.Color(color);
  return paint(g, (pt, out) => out.copy(c).multiplyScalar(0.6 + (pt.z / len) * 0.35 + (rand() - 0.5) * 0.1));
}

export function naturalTree(kind, variant = 0) {
  const rand = rng(kind.length * 977 + variant * 131 + 7);
  const g = new THREE.Group();
  if (kind === 'palm') {
    const h = 5.5 + rand() * 2;
    g.add(mesh(trunk(rand, h, 0.2, 0.14, 0x8a7458, 0, 0.25)));
    const top = new THREE.Vector3(0.25 * h * 0.3, h, 0);
    const n = 11;
    for (let i = 0; i < n; i++) {
      const f = frond(rand, 2.6 + rand() * 0.8, 0.35 + rand() * 0.25, i % 3 ? 0x3d7a2c : 0x4f8a34);
      f.rotateX(-0.35 - rand() * 0.25);
      f.rotateY((i / n) * Math.PI * 2 + rand() * 0.3);
      f.translate(top.x, top.y, top.z);
      g.add(mesh(f));
    }
    g.add(mesh(crown(rand, top.clone().setY(h - 0.2), 0.35, 0.3, 0.35, 4, 0.18, [0x6b5a32, 0x7a6a3a])));
  } else if (kind === 'banana') {
    g.add(mesh(trunk(rand, 1.8, 0.16, 0.12, 0x6d8b3a, 0, 0.02)));
    for (let i = 0; i < 7; i++) {
      const f = frond(rand, 1.7 + rand() * 0.4, 0.5, 0x5aa83e);
      f.scale(1.3, 1, 1);
      f.rotateX(-0.9 - rand() * 0.3);
      f.rotateY((i / 7) * Math.PI * 2);
      f.translate(0, 1.8, 0);
      g.add(mesh(f));
    }
    g.add(mesh(crown(rand, new THREE.Vector3(0.18, 1.45, 0), 0.12, 0.2, 0.12, 3, 0.1, [0xd8c23a, 0xe2c43c])));
  } else if (kind === 'jungle') {
    const h = 7 + rand() * 3;
    g.add(mesh(trunk(rand, h, 0.42, 0.25, 0x5e4630, 4, 0.05)));
    g.add(mesh(crown(rand, new THREE.Vector3(0, h + 0.8, 0), 3.4, 1.8, 3.4, 14, 1.3, [0x24561e, 0x3f7a2c, 0x1a3a14])));
  } else if (kind === 'dry') {
    const h = 2.6 + rand();
    g.add(mesh(trunk(rand, h, 0.16, 0.08, 0x7a6450, 5, 0.1)));
    g.add(mesh(crown(rand, new THREE.Vector3(0, h + 0.3, 0), 1.3, 0.55, 1.3, 7, 0.45, [0x8a8f55, 0xa39a62, 0x5a5a38], 1)));
  } else if (kind === 'cactus') {
    // mandacaru: a column with upturned arms
    const parts = [];
    const col = (r, h, x, y, z) => parts.push(new THREE.CylinderGeometry(r * 0.9, r, h, 10, 3).translate(x, y + h / 2, z).toNonIndexed());
    const h = 2.6 + rand() * 1.4;
    col(0.24, h, 0, 0, 0);
    for (const s of [-1, 1]) {
      if (rand() < 0.2) continue;
      const y = 0.9 + rand() * 0.8, arm = 0.45 + rand() * 0.2;
      parts.push(new THREE.CylinderGeometry(0.14, 0.14, arm, 8).rotateZ(Math.PI / 2).translate(s * arm / 2, y, 0).toNonIndexed());
      col(0.15, 0.9 + rand() * 0.8, s * arm, y - 0.05, 0);
    }
    const geo = mergeGeometries(parts);
    geo.computeVertexNormals();
    const c = new THREE.Color(0x4f8a43);
    g.add(mesh(paint(geo, (pt, out) => out.copy(c).multiplyScalar(0.6 + Math.min(1, pt.y / h) * 0.4 + Math.sin(Math.atan2(pt.z, pt.x) * 10) * 0.06))));
  } else {
    // round: a mango / jaqueira style shade tree
    const h = 2.2 + rand() * 0.8;
    g.add(mesh(trunk(rand, h + 0.6, 0.28, 0.17, 0x6e4b31, 3, 0.06)));
    g.add(mesh(crown(rand, new THREE.Vector3(0, h + 1.5, 0), 2.3, 1.5, 2.3, 11, 1.0, [0x2f6d26, 0x4c8e35, 0x24501c], 2)));
  }
  return g;
}

// The Paraná pine of the southern highlands: a bare mast and a candelabra of upswept branches,
// each ending in a flat tuft of needles (`leaf`: a mesh of crossed foliage cards, one unit tall).
export function araucaria(variant, leaf) {
  const rand = rng(variant * 131 + 977), g = new THREE.Group(), h = 13 + rand() * 3;
  const limbs = [trunk(rand, h, 0.34, 0.16, 0x6a5b50, 0, 0.01)], tufts = [], bark = new THREE.Color(0x54483f);
  const tuft = (p, s) => tufts.push(leaf.geometry.clone().applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.4, rand() * 6.28, (rand() - 0.5) * 0.4)), new THREE.Vector3(s * 0.62, s * 0.85, s * 0.62))));
  [[0.7, 4.3, 8], [0.82, 3.6, 8], [0.93, 2.5, 7]].forEach(([k, reach, n]) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rand() * 0.5 + k * 9, r = reach * (0.85 + rand() * 0.25), y = h * k;
      const at = t => new THREE.Vector3(Math.cos(a) * r * t, y - 0.35 * Math.sin(t * 3.14) + 1.5 * t * t, Math.sin(a) * r * t);
      const limb = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0), at(0.45), at(0.8), at(1)]), 3, 0.06, 3).toNonIndexed();
      limbs.push(paint(limb, (pt, out) => out.copy(bark)));
      tuft(at(1).setY(at(1).y - 0.35), 1.15 + rand() * 0.3);
      tuft(at(0.78).setY(at(0.78).y - 0.3), 0.85 + rand() * 0.3);
    }
  });
  for (let i = 0; i < 4; i++) tuft(new THREE.Vector3((rand() - 0.5) * 0.9, h - 0.2 + rand() * 0.5, (rand() - 0.5) * 0.9), 1.2);
  g.add(mesh(mergeGeometries(limbs)), new THREE.Mesh(mergeGeometries(tufts), leaf.material));
  return g;
}
