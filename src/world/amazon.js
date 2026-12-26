// The Amazon routes: a wall of forest on both sides of a narrow clearing cut for the road. Two
// curtains follow the forest's edge (undergrowth in front, trunks and crowns behind it), painted
// from the same photographs as the single trees; a lumpy roof of crowns closes the forest from
// above, and real plants stand in front so the edge has depth. Here and there somebody has been
// "opening up the land": stumps, ash, zebu and the sign that says it is a nature reserve.
// Where the edge runs is terrain.js (forestEdge); the invisible wall in groundPhysics.js follows it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { vnoise, smooth, WORLD_HALF } from './terrain.js';
import { FLORA, tinted } from './flora.js';
import { photoSet } from '../gfx/surfaces.js';

// ---- the painted curtain ----
// One canvas, repeating along the road: the upper 2/3 is the tall forest, the lower 1/3 the
// undergrowth. Both are solid below and end in leaves above.
const W = 2048, TALL = 1024, LOW = 512;
let curtainMat = null;

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

function paintCurtain(ctx, img) {
  const r = rng(7331), tmp = document.createElement('canvas');
  // one plant, darkened and greened, drawn again across the seam so the strip repeats
  const plant = (kind, cx, bottom, h, shade, green = 0.25) => {
    const im = img[kind], w = h * FLORA[kind].aspect * (0.9 + r() * 0.3);
    tmp.width = Math.ceil(w); tmp.height = Math.ceil(h);
    const t = tmp.getContext('2d');
    if (r() < 0.5) { t.translate(tmp.width, 0); t.scale(-1, 1); }
    t.drawImage(im, 0, 0, tmp.width, tmp.height);
    t.globalCompositeOperation = 'source-atop';
    t.fillStyle = `rgba(38,74,20,${green})`; t.fillRect(-w, 0, w * 3, h);
    t.fillStyle = `rgba(6,14,8,${1 - shade})`; t.fillRect(-w, 0, w * 3, h);
    for (const dx of [-W, 0, W]) ctx.drawImage(tmp, cx - w / 2 + dx, bottom - h);
  };
  const row = (n, f) => { for (let i = 0; i < n; i++) f((i + (r() - 0.5) * 0.7) * W / n, r()); };
  const night = (y0, y1, from) => {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, from); g.addColorStop(1, '#070d07');
    ctx.fillStyle = g; ctx.fillRect(0, y0, W, y1 - y0);
  };
  const clip = (y, h) => { ctx.save(); ctx.beginPath(); ctx.rect(0, y, W, h); ctx.clip(); };

  clip(0, TALL);
  night(TALL * 0.42, TALL, '#16260f');
  row(13, (x, k) => plant('mango', x, TALL * (0.56 + k * 0.08), TALL * (0.36 + k * 0.1), 0.5));
  row(6, (x, k) => plant('amazon', x, TALL * 1.02, TALL * (0.86 + k * 0.12), 0.72));
  row(15, (x, k) => plant('mango', x, TALL * (0.68 + k * 0.1), TALL * (0.32 + k * 0.12), 0.68));
  row(4, (x, k) => plant('amazon', x + 90, TALL * 1.04, TALL * (0.78 + k * 0.18), 0.95, 0.12));
  row(11, (x, k) => plant('mango', x, TALL * (0.86 + k * 0.12), TALL * (0.26 + k * 0.12), 0.8));
  row(7, (x, k) => plant('taquara', x, TALL * 1.02, TALL * (0.3 + k * 0.16), 0.75));
  ctx.restore();

  clip(TALL, LOW);
  night(TALL + LOW * 0.5, TALL + LOW, '#122010');
  const b = TALL + LOW;
  row(12, (x, k) => plant('mango', x, b, LOW * (0.62 + k * 0.32), 0.55));
  row(9, (x, k) => plant('taquara', x, b + 10, LOW * (0.55 + k * 0.4), 0.75));
  row(14, (x, k) => plant('mango', x, b + LOW * 0.15, LOW * (0.45 + k * 0.25), 0.85));
  row(12, (x, k) => plant('mata', x, b + 14, LOW * (0.2 + k * 0.16), 0.95));
  ctx.restore();
}

function curtainMaterial(quality) {
  if (curtainMat) return curtainMat;
  const k = quality.surfaceMaps ? 1 : 0.5, c = document.createElement('canvas');
  c.width = W * k; c.height = (TALL + LOW) * k;
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  const kinds = ['mango', 'amazon', 'taquara', 'mata'];
  Promise.all(kinds.map(kind => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = FLORA[kind].url; })))
    .then(list => {
      const ctx = c.getContext('2d');
      ctx.scale(k, k);
      paintCurtain(ctx, Object.fromEntries(kinds.map((kind, i) => [kind, tinted(list[i], FLORA[kind].tint)])));
      map.needsUpdate = true;
    });
  curtainMat = new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.7 });
  // lit like the tree cards: always from above (see flora.js)
  curtainMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  curtainMat.customProgramCacheKey = () => 'forest-curtain';
  return curtainMat;
}

// Height of the forest's top above the ground, before the single crowns.
const canopy = (x, z) => 15.5 + 3.5 * vnoise(x * 0.021, z * 0.021) + 2 * vnoise(x * 0.09 + 5, z * 0.09);

export function forestWall(terrain, quality, night) {
  const mat = curtainMaterial(quality), meshes = [], dz = quality.shadows > 1 ? 3 : 5, span = quality.shadows > 1 ? 150 : 300;
  // moonlight through the rain: just enough to tell the trees from the sky
  mat.emissive.set(night ? 0x5a7896 : 0x000000);
  mat.emissiveMap = mat.map;
  mat.emissiveIntensity = 2;
  const V = y => 1 - y / (TALL + LOW);
  // back = metres behind the edge; v0..v1 the strip of the canvas it shows
  const layers = [
    { back: 2.6, len: 27, h: (s, x, z) => 6 + 1.6 * vnoise(s * 0.07, 3.1), v0: V(TALL + LOW), v1: V(TALL + 2), shade: 1, off: 0 },
    { back: 6.5, len: 38, h: (s, x, z) => canopy(x, z) + 3.5, v0: V(TALL - 2), v1: V(0), shade: 0.95, off: 0.37 },
  ];
  for (const side of [-1, 1]) for (let from = terrain.start - 40; from < terrain.end + 60; from += span) {
    const to = Math.min(from + span, terrain.end + 60), n = Math.round((to - from) / dz), parts = [];
    for (const L of layers) {
      const pos = [], uv = [], col = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const z = from + ((to - from) * i) / n, wob = vnoise(z * 0.11, side * 5 + L.back) * 1.3;
        const u = side * (terrain.forestEdge(side, z) + L.back + wob), x = terrain.xAt(u, z), y = terrain.heightLocal(u, z) - 0.6;
        // measured along the road plus the detour round a clearing, so leaves never stretch
        const s = terrain.edgeLength(side, z) + side * 13, h = L.h(s, x, z);
        for (const [f, dark] of [[0, 0.55], [0.35, 0.85], [1, 1]]) {
          pos.push(x, y + h * f, z);
          uv.push(s / L.len + L.off, L.v0 + (L.v1 - L.v0) * f);
          const tone = L.shade * dark * (0.92 + 0.22 * vnoise(s * 0.045, side * 9 + L.back));
          col.push(tone * (1 + 0.1 * vnoise(s * 0.03, 2)), tone, tone * 0.92);
        }
        if (i < n) for (let r = 0; r < 2; r++) { const p = i * 3 + r, q = p + 3; idx.push(p, q, p + 1, p + 1, q, q + 1); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(idx);
      parts.push(g);
    }
    const m = new THREE.Mesh(mergeGeometries(parts), mat);
    m.receiveShadow = true;
    meshes.push(m);
  }
  return meshes;
}

// The roof: domes of single crowns over everything behind the curtain.
export function forestRoof(terrain, quality) {
  const leaves = photoSet('leaves'), meshes = [], fine = quality.shadows > 1, dz = fine ? 2.5 : 5, cols = fine ? 15 : 8;
  const mat = new THREE.MeshStandardMaterial({ map: leaves.map, vertexColors: true, roughness: 1 });
  const crown = (x, z) => { // dome of the nearest tree on a jittered 8 m grid
    let best = 9, tone = 0;
    const gx = Math.floor(x / 8), gz = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const i = gx + a, j = gz + b, h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453, k = h - Math.floor(h), k2 = (k * 57.31) % 1;
      const d = Math.hypot(x - (i + 0.2 + k * 0.6) * 8, z - (j + 0.2 + k2 * 0.6) * 8);
      if (d < best) { best = d; tone = k; }
    }
    return { y: 5.2 * Math.sqrt(Math.max(0, 1 - (best / 5.4) ** 2)), tone };
  };
  const dark = new THREE.Color(0x2c4a1c), light = new THREE.Color(0x7fa348), c = new THREE.Color();
  const avg = 0.2126 * leaves.avg.r + 0.7152 * leaves.avg.g + 0.0722 * leaves.avg.b;
  for (const side of [-1, 1]) for (let from = terrain.start - 40; from < terrain.end + 60; from += 300) {
    const to = Math.min(from + 300, terrain.end + 60), n = Math.round((to - from) / dz), pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const z = from + ((to - from) * i) / n, u0 = terrain.forestEdge(side, z) + 7;
      for (let j = 0; j < cols; j++) {
        const u = side * (u0 + (WORLD_HALF - 1 - u0) * (j / (cols - 1))), x = terrain.xAt(u, z), t = crown(x, z);
        pos.push(x, terrain.heightLocal(u, z) + canopy(x, z) - (j ? 4.5 : 7) + t.y, z);
        uv.push(x / 5, z / 5);
        c.copy(dark).lerp(light, t.tone * 0.6).multiplyScalar((0.12 + t.y * 0.17) * 0.42 / avg);
        col.push(c.r, c.g, c.b);
        if (i < n && j < cols - 1) { const p = i * cols + j, q = p + cols; idx.push(...(side > 0 ? [p, q, p + 1, p + 1, q, q + 1] : [p, p + 1, q, p + 1, q + 1, q])); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    meshes.push(new THREE.Mesh(g, mat));
  }
  return meshes;
}

// Plants in front of and among the curtains: [kind, height in metres] lists for the instancer.
export function forestEdgePlants(terrain, quality, rnd) {
  const lists = { mata: [], taquara: [], shrub: [], mango: [], amazon: [], cerrado: [], banana: [] };
  const step = quality.shadows > 1 ? 1 : quality.surfaceMaps ? 1.6 : 3;
  const add = (kind, side, back, z, h) => {
    const u = side * (terrain.forestEdge(side, z) + back), x = terrain.xAt(u, z);
    lists[kind].push({ x, y: terrain.heightLocal(u, z) - 0.15 - h * 0.02, z, rot: rnd() * 6.28, scale: h / (FLORA[kind]?.height ?? 3.4) });
  };
  for (let z = terrain.start - 30; z < terrain.end + 40; z += step) for (const side of [-1, 1]) {
    const zz = z + rnd() * step, r = rnd();
    // the hedge comes and goes: thickets, gaps, a tall plant, a flowering one
    const thick = vnoise(zz * 0.09, side * 4.3);
    if (thick + rnd() > 0.35) add(rnd() < 0.12 ? 'shrub' : 'mata', side, rnd() * 2.6 - thick * 0.8, zz, 0.9 + rnd() * rnd() * 2.6 + Math.max(0, thick) * 0.9);
    if (r < 0.045) add('banana', side, 0.6 + rnd() * 1.5, zz, 2.8 + rnd() * 1.6);
    else if (r < 0.2) add('taquara', side, 0.8 + rnd() * 2, zz, 6 + rnd() * 4);
    else if (r < 0.34) add('mango', side, 2.5 + rnd() * 3, zz, 9 + rnd() * 6);      // big crowns lean out over the verge
    else if (r < 0.4) add('cerrado', side, 1.8 + rnd() * 2, zz, 5 + rnd() * 3);
    else if (r < 0.48) add('amazon', side, 2.5 + rnd() * 3, zz, 20 + rnd() * 9);    // pale trunks at the edge
    else if (r < 0.6) add('amazon', side, 9 + rnd() * 40, zz, 25 + rnd() * 9);      // giants above the roof
  }
  return lists;
}

// ---- cleared land ----
export function clearedLand(terrain, rnd) {
  const wood = [], c = new THREE.Color();
  const paint = (g, hex, top) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute('uv');
    const p = g.attributes.normal, col = [];
    for (let i = 0; i < p.count; i++) { c.set(p.getY(i) > 0.8 && top ? top : hex).multiplyScalar(0.8 + 0.2 * rnd()); col.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  for (const f of terrain.clearings) for (let k = 0; k < 34; k++) {
    const z = f.z + (rnd() - 0.5) * f.len * 1.1, room = terrain.forestEdge(f.side, z) - 1.5;
    if (room < 17) continue;
    const u = f.side * (12 + rnd() * (room - 12)), x = terrain.xAt(u, z), y = terrain.heightLocal(u, z), burnt = rnd() < 0.55, r = 0.25 + rnd() * 0.45;
    if (rnd() < 0.72) {
      const h = 0.35 + rnd() * 0.6;
      wood.push(paint(new THREE.CylinderGeometry(r, r * 1.35, h + 0.3, 9).translate(x, y + h / 2 - 0.15, z), burnt ? 0x1d1915 : 0x5a4636, burnt ? 0x2b2520 : 0xc49a63));
    } else if (rnd() < 0.6) { // a felled trunk nobody came back for
      const len = 4 + rnd() * 6;
      wood.push(paint(new THREE.CylinderGeometry(r * 0.6, r * 0.8, len, 8).rotateZ(Math.PI / 2).rotateY(rnd() * 6.28).translate(x, y + r * 0.55, z), burnt ? 0x211c18 : 0x6b5745));
    } else { // burnt snag still standing
      const h = 4 + rnd() * 5;
      wood.push(paint(new THREE.CylinderGeometry(r * 0.2, r * 0.6, h, 7).rotateZ((rnd() - 0.5) * 0.25).translate(x, y + h / 2 - 0.3, z), 0x1a1613));
    }
  }
  if (!wood.length) return [];
  const m = new THREE.Mesh(mergeGeometries(wood), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.castShadow = m.receiveShadow = true;
  return [m];
}
