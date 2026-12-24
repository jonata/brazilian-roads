// Brazilian roadside buildings: a photographed facade (bar, house, borracharia, mercadinho) on a
// one-storey box, side walls in the same material, a terracotta gable roof with overhangs and,
// on some, the blue caixa d'água. Each kit is one multi-material mesh, instanced by scatterGLB.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import facadeBar from './img/facade_bar.webp';
import facadeHouse from './img/facade_house.webp';
import facadeBorracharia from './img/facade_borracharia.webp';
import facadeMercadinho from './img/facade_mercadinho.webp';
import sideBar from './img/side_bar.webp';
import sideHouse from './img/side_house.webp';
import sideBorracharia from './img/side_borracharia.webp';
import sideMercadinho from './img/side_mercadinho.webp';

export const HOUSE_KITS = ['bar', 'house', 'borracharia', 'mercadinho'];
const IMGS = {
  bar: [facadeBar, sideBar], house: [facadeHouse, sideHouse],
  borracharia: [facadeBorracharia, sideBorracharia], mercadinho: [facadeMercadinho, sideMercadinho],
};

const loader = new THREE.TextureLoader();
const tex = (url, repeat = false) => {
  const t = loader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

// terracotta "telha colonial" rows, drawn once
let roofTex = null;
function roofTexture() {
  if (roofTex) return roofTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7a3a22'; ctx.fillRect(0, 0, 256, 256);
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const x = col * 32 + (row % 2) * 16, y = row * 32;
    const g = ctx.createLinearGradient(x, 0, x + 32, 0);
    const base = 150 + rnd() * 50, dirt = rnd() * 40;
    g.addColorStop(0, `rgb(${base - 60 - dirt},${base * 0.45 - dirt},${base * 0.28})`);
    g.addColorStop(0.5, `rgb(${base - dirt / 2},${base * 0.55 - dirt / 2},${base * 0.36})`);
    g.addColorStop(1, `rgb(${base - 70 - dirt},${base * 0.4 - dirt},${base * 0.25})`);
    ctx.fillStyle = g;
    ctx.fillRect(x + 1, y, 30, 31);
    ctx.fillStyle = 'rgba(30,15,8,0.55)'; ctx.fillRect(x, y + 28, 32, 4); // overlap shadow
    if (rnd() < 0.2) { ctx.fillStyle = `rgba(70,80,40,${0.2 + rnd() * 0.3})`; ctx.fillRect(x + rnd() * 20, y + rnd() * 20, 10, 8); } // moss
  }
  roofTex = new THREE.CanvasTexture(c);
  roofTex.colorSpace = THREE.SRGBColorSpace;
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  return roofTex;
}

// worn cement floor: trowelled grey, damp stains, a red-earth tide line, hairline cracks
let cementTex = null;
function cementTexture() {
  if (cementTex) return cementTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  let seed = 21; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = '#98928a'; ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 12 + rnd() * 40, g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const tone = ['90,84,76', '170,163,152', '128,86,60', '66,66,58'][Math.floor(rnd() * 4)];
    g.addColorStop(0, `rgba(${tone},${0.12 + rnd() * 0.2})`); g.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  }
  for (let i = 0; i < 2500; i++) { const v = 90 + rnd() * 90; ctx.fillStyle = `rgba(${v},${v - 4},${v - 12},0.35)`; ctx.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
  ctx.strokeStyle = 'rgba(45,40,36,0.7)';
  for (let i = 0; i < 5; i++) {
    let x = rnd() * 256, y = rnd() * 256; ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (rnd() - 0.5) * 50; y += (rnd() - 0.5) * 50; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  cementTex = new THREE.CanvasTexture(c);
  cementTex.colorSpace = THREE.SRGBColorSpace;
  cementTex.wrapS = cementTex.wrapT = THREE.RepeatWrapping;
  return cementTex;
}

// Doors and windows in each facade photo, as fractions [left, top, right, bottom]: they are set
// back into the wall. The mercadinho's fruit crates stand in front of its doors, so it stays flat.
const OPENINGS = {
  bar: [[0.405, 0.367, 0.592, 0.978], [0.735, 0.375, 0.862, 0.655]],
  house: [[0.437, 0.295, 0.565, 0.942], [0.16, 0.297, 0.258, 0.625], [0.746, 0.297, 0.842, 0.625]],
  borracharia: [[0.338, 0.34, 0.618, 0.965]],
  mercadinho: [],
};
const RECESS = 0.17, FLOOR = 0.16;

// The front wall as quads: the wall around the openings, the openings pushed back, and their
// reveals, which stretch the photo's edge pixels over the depth.
function facadeGeometry(W, H, openings) {
  const pos = [], uv = [], idx = [];
  const quad = pts => { // four [u, v, z] corners, counter-clockwise seen from the visible side
    const b = pos.length / 3;
    for (const [u, v, z] of pts) { pos.push((u - 0.5) * W, (1 - v) * H, z); uv.push(u, 1 - v); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const cuts = (a, b) => [...new Set([0, 1, ...openings.flatMap(o => [o[a], o[b]])])].sort((x, y) => x - y);
  const us = cuts(0, 2), vs = cuts(1, 3);
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < vs.length - 1; j++) {
    const u = (us[i] + us[i + 1]) / 2, v = (vs[j] + vs[j + 1]) / 2;
    const z = openings.some(o => u > o[0] && u < o[2] && v > o[1] && v < o[3]) ? -RECESS : 0;
    quad([[us[i], vs[j + 1], z], [us[i + 1], vs[j + 1], z], [us[i + 1], vs[j], z], [us[i], vs[j], z]]);
  }
  for (const [l, t, r, b] of openings) {
    quad([[l, b, 0], [l, b, -RECESS], [l, t, -RECESS], [l, t, 0]]);
    quad([[r, b, -RECESS], [r, b, 0], [r, t, 0], [r, t, -RECESS]]);
    quad([[l, t, -RECESS], [r, t, -RECESS], [r, t, 0], [l, t, 0]]);
    quad([[l, b, 0], [r, b, 0], [r, b, -RECESS], [l, b, -RECESS]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// a box whose texture keeps its size in metres on every face
function metricBox(w, h, d, tile = 2) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const flat = Math.abs(n.getY(i)) > 0.5, side = Math.abs(n.getX(i)) > 0.5;
    g.attributes.uv.setXY(i, (side ? p.getZ(i) : p.getX(i)) / tile, (flat ? p.getZ(i) : p.getY(i)) / tile);
  }
  return g;
}

const cache = new Map();
const mats = new Map();
let shared = null;
function kitMaterials(kind) {
  if (!mats.has(kind)) {
    const [f, s] = IMGS[kind];
    mats.set(kind, { facade: new THREE.MeshStandardMaterial({ map: tex(f), roughness: 0.92 }), side: new THREE.MeshStandardMaterial({ map: tex(s, true), roughness: 0.95, side: THREE.DoubleSide }) });
  }
  return mats.get(kind);
}
function sharedMaterials() {
  return (shared ||= { roof: new THREE.MeshStandardMaterial({ map: roofTexture(), roughness: 0.85, side: THREE.DoubleSide }), tankMat: new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.5 }), plinth: new THREE.MeshStandardMaterial({ map: cementTexture(), roughness: 0.95 }), wood: new THREE.MeshStandardMaterial({ color: 0x4e3524, roughness: 0.85 }) });
}

// A building model: front facade on +z, base at y = 0, centred. `tank` adds the water tank.
export function houseKit(kind, tank = false) {
  const key = kind + tank;
  if (cache.has(key)) return cache.get(key);
  const W = 8, H = W / 2.02, D = 6.5, over = 0.45, pitch = 0.42;
  // materials are shared between a kit's variants and the roof and tank between all kits, so the
  // track's merge pass can put every house of a stretch of road in a few draw calls
  const { facade, side } = kitMaterials(kind), { roof, tankMat, plinth: cement, wood } = sharedMaterials();
  const shell = new THREE.Group(), g = new THREE.Group(); // g: everything standing on the floor
  g.position.y = FLOOR; shell.add(g);
  const put = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  // the plot is level (layout.js housePlots): a cement floor one step up, running out in front as
  // a pavement, with a lower step at the door; it goes on underground so no edge can float
  const veranda = kind === 'house' && !tank, walk = veranda ? 1.9 : 1.15;
  put(metricBox(W + 0.5, FLOOR + 0.35, D + 0.25 + walk), cement, 0, -(FLOOR + 0.35) / 2, (walk - 0.25) / 2);
  put(metricBox(1.7, 0.4, 0.42), cement, 0, -FLOOR / 2 - 0.2, D / 2 + walk + 0.2);
  if (veranda) {
    // alpendre: a lean-to of the same tiles on three posts
    const run = 1.85, drop = 0.8, len = Math.hypot(run, drop);
    const p = new THREE.PlaneGeometry(W + 0.5, len), uv = p.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W + 0.5) / 2, uv.getY(i) * len / 2);
    put(p, roof, 0, 3.48 - drop / 2, D / 2 + run / 2).rotation.x = -Math.PI / 2 + Math.atan2(drop, run);
    put(new THREE.BoxGeometry(W + 0.3, 0.14, 0.1), wood, 0, 2.66, D / 2 + 1.7);
    for (const x of [-W / 2 + 0.15, -W / 6, W / 6, W / 2 - 0.15]) put(new THREE.BoxGeometry(0.13, 2.62, 0.13), wood, x, 1.31, D / 2 + 1.7);
  }
  // walls: front (photo), back and sides (the side strip, tiled)
  put(facadeGeometry(W, H, OPENINGS[kind]), facade, 0, 0, D / 2);
  const sideGeo = (w) => { const p = new THREE.PlaneGeometry(w, H); const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 1.6); return p; };
  const back = new THREE.Mesh(sideGeo(W), side); back.rotation.y = Math.PI; back.position.set(0, H / 2, -D / 2); g.add(back);
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(sideGeo(D), side); m.rotation.y = sx * Math.PI / 2; m.position.set(sx * W / 2, H / 2, 0); g.add(m); }
  // gable roof: ridge parallel to the facade, triangular gable ends in the side material
  const rise = (D / 2 + over) * Math.tan(pitch), slope = (D / 2 + over) / Math.cos(pitch);
  for (const sz of [-1, 1]) {
    const p = new THREE.PlaneGeometry(W + over * 2, slope);
    const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W + over * 2) / 2, uv.getY(i) * slope / 2);
    const m = new THREE.Mesh(p, roof);
    m.rotation.x = sz > 0 ? -(Math.PI / 2 - pitch) : Math.PI + (Math.PI / 2 - pitch);
    m.position.set(0, H + (D / 2) * Math.tan(pitch) - rise / 2, sz * (D / 2 + over) / 2);
    g.add(m);
  }
  // boards closing the eaves: the roof has an edge, not a paper-thin rim
  for (const sz of [-1, 1]) put(new THREE.BoxGeometry(W + over * 2, 0.16, 0.05), wood, 0, H - over * Math.tan(pitch) - 0.07, sz * (D / 2 + over - 0.03));
  const gable = new THREE.BufferGeometry();
  const hh = (D / 2) * Math.tan(pitch);
  gable.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -D / 2, 0, 0, D / 2, 0, hh, 0], 3));
  gable.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, D / 1.6, 0, D / 3.2, hh / H], 2));
  gable.computeVertexNormals();
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(gable, side); m.position.set(sx * W / 2, H, 0); if (sx < 0) m.scale.x = -1; g.add(m); }
  if (tank) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.55, 0.9, 14), tankMat);
    t.position.set(W * 0.25, H + hh + 0.3, -D * 0.15);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.68, 0.12, 14), t.material); lid.position.y = 0.5; t.add(lid);
    g.add(t);
  }
  // one mesh per material: facade, walls (sides, back, gables), roof, cement, wood, tank
  shell.updateMatrixWorld(true);
  const byMat = new Map();
  shell.traverse(o => {
    if (!o.isMesh) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    out.add(m);
  }
  cache.set(key, out);
  return out;
}

// Salvador's sobrados for the carnival circuit: terraced two- and three-storey colonial houses in
// strong colours, painted on one shared facade atlas (four variants side by side) so a whole row
// of them is a handful of draw calls. Front on +z, base at y = 0, centred.
const SOBRADO_COLORS = [['#f2c230', '#2a6fb0'], ['#e8607a', '#1f8a6a'], ['#4aa3c8', '#f4efe2'], ['#f08a2c', '#3a4a8a']];
let sobradoAtlas = null;
function sobradoTexture() {
  if (sobradoAtlas) return sobradoAtlas;
  const W = 256, H = 384, c = document.createElement('canvas'); c.width = W * 4; c.height = H;
  const ctx = c.getContext('2d');
  SOBRADO_COLORS.forEach(([wall, trim], v) => {
    const x0 = v * W;
    ctx.fillStyle = wall; ctx.fillRect(x0, 0, W, H);
    // weathering streaks and a damp band at the bottom
    for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(60,50,40,${0.04 + (i % 3) * 0.02})`; ctx.fillRect(x0 + (i * 37) % W, (i * 53) % 120, 6 + (i % 4) * 3, 120 + (i * 29) % 160); }
    const damp = ctx.createLinearGradient(0, H - 70, 0, H); damp.addColorStop(0, 'rgba(40,35,30,0)'); damp.addColorStop(1, 'rgba(40,35,30,0.45)');
    ctx.fillStyle = damp; ctx.fillRect(x0, H - 70, W, 70);
    // cornice and floor bands in the trim colour
    ctx.fillStyle = '#f4efe2'; ctx.fillRect(x0, 0, W, 14); ctx.fillRect(x0, 128, W, 8); ctx.fillRect(x0, 252, W, 8);
    // windows on the two upper floors, doors on the ground floor (arched, shuttered)
    for (const [y, h] of [[34, 78], [158, 78]]) for (const k of [0, 1, 2]) {
      const wx = x0 + 22 + k * 78;
      ctx.fillStyle = '#f4efe2'; ctx.fillRect(wx - 5, y - 5, 58, h + 10);
      ctx.fillStyle = trim; ctx.fillRect(wx, y, 48, h);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; for (let sy = y + 4; sy < y + h; sy += 7) ctx.fillRect(wx, sy, 48, 2); // louvres
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(wx + 23, y, 2, h);
    }
    for (const k of [0, 2]) {
      const dx = x0 + 22 + k * 78;
      ctx.fillStyle = '#f4efe2'; ctx.beginPath(); ctx.arc(dx + 24, 290, 29, Math.PI, 0); ctx.rect(dx - 5, 290, 58, 94); ctx.fill();
      ctx.fillStyle = trim; ctx.beginPath(); ctx.arc(dx + 24, 292, 24, Math.PI, 0); ctx.rect(dx, 292, 48, 92); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(dx + 23, 270, 2, 114);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = 'bold 22px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(100 + v * 37), x0 + 124, 330); // house number
  });
  sobradoAtlas = new THREE.CanvasTexture(c); sobradoAtlas.colorSpace = THREE.SRGBColorSpace; sobradoAtlas.anisotropy = 4;
  return sobradoAtlas;
}
const sobradoMats = {};
let railTex = null;
function railingTexture() {
  if (railTex) return railTex;
  const c = document.createElement('canvas'); c.width = 512; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1d2024';
  ctx.fillRect(0, 0, 512, 6); ctx.fillRect(0, 58, 512, 6); ctx.fillRect(0, 40, 512, 3);
  for (let x = 4; x < 512; x += 16) ctx.fillRect(x, 0, 4, 64);
  ctx.strokeStyle = '#1d2024'; ctx.lineWidth = 2;
  for (let x = 12; x < 512; x += 32) { ctx.beginPath(); ctx.arc(x, 50, 6, 0, Math.PI * 2); ctx.stroke(); } // scrolls
  railTex = new THREE.CanvasTexture(c); railTex.colorSpace = THREE.SRGBColorSpace;
  return railTex;
}
export function sobrado(variant = 0, floors = 3) {
  const key = variant + '/' + floors;
  if (cache.has(key)) return cache.get(key);
  const W = 7, D = 9, H = floors === 3 ? 10.5 : 7.2;
  sobradoMats.facade ||= new THREE.MeshStandardMaterial({ map: sobradoTexture(), roughness: 0.9 });
  sobradoMats.wall ||= new THREE.MeshStandardMaterial({ color: 0xe9e2d2, roughness: 0.95 });
  sobradoMats.iron ||= new THREE.MeshStandardMaterial({ map: railingTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 });
  const g = new THREE.Group();
  const front = new THREE.PlaneGeometry(W, H);
  const uv = front.attributes.uv, vmin = floors === 3 ? 0 : 1 / 3;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (variant + uv.getX(i)) / 4, vmin + uv.getY(i) * (1 - vmin));
  const f = new THREE.Mesh(front, sobradoMats.facade); f.position.set(0, H / 2, D / 2); g.add(f);
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), sobradoMats.wall); body.position.set(0, H / 2, -0.01); g.add(body);
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(W + 0.05, 1.5, D + 0.2), sharedMaterials().plinth); plinth.position.set(0, -0.62, 0); g.add(plinth);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.6, 0.35), sobradoMats.wall); parapet.position.set(0, H + 0.3, D / 2 - 0.1); g.add(parapet);
  // iron balconies in front of the upper windows
  for (let fl = 1; fl < floors; fl++) {
    const y = H * (fl / floors) + 0.05;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.1, 0.7), sobradoMats.wall); slab.position.set(0, y, D / 2 + 0.35); g.add(slab);
    // the railing is one cut-out panel (wrought-iron bars painted in its texture), not 17 bars
    const rail = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.86, 1.0), sobradoMats.iron); rail.position.set(0, y + 0.55, D / 2 + 0.68); g.add(rail);
  }
  // one mesh per material
  g.updateMatrixWorld(true);
  const byMat = new Map();
  g.traverse(o => {
    if (!o.isMesh) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = true; m.receiveShadow = true; out.add(m); }
  cache.set(key, out);
  return out;
}
