// Brazilian roadside buildings: a photographed front on a one-storey box, plain plaster at the
// sides, one of four kinds of roof and what people add (veranda, lean-to, awning, the blue caixa
// d'água). All of them share four materials, so the track's merge pass draws a street in a few calls.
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

import facadeRosa from './img/facade_rosa.webp';
import facadeAzul from './img/facade_azul.webp';
import facadeCapela from './img/facade_capela.webp';
import facadePamonha from './img/facade_pamonha.webp';
import sideRosa from './img/side_rosa.webp';
import sideAzul from './img/side_azul.webp';
import sideCapela from './img/side_capela.webp';
import sidePamonha from './img/side_pamonha.webp';

// front and side wall of each building (the last four are made by scripts/make-facades.py)
const IMGS = {
  bar: [facadeBar, sideBar], house: [facadeHouse, sideHouse],
  borracharia: [facadeBorracharia, sideBorracharia], mercadinho: [facadeMercadinho, sideMercadinho],
  rosa: [facadeRosa, sideRosa], azul: [facadeAzul, sideAzul],
  capela: [facadeCapela, sideCapela], pamonha: [facadePamonha, sidePamonha],
};

// The buildings of a road: a front, the shape of its roof and what has been added to it since.
// roof: gable (ridge along the road), front (gable towards it), parapet (platibanda: the front
// hides a low roof), slab (a flat concrete roof with the rebar left up for the next floor).
export const HOUSE_KITS = [
  { front: 'house', roof: 'gable', veranda: true },
  { front: 'bar', roof: 'slab', tank: true, w: 7.4, d: 5.6 },
  { front: 'rosa', roof: 'parapet', w: 8, d: 6 },
  { front: 'borracharia', roof: 'gable', w: 8.4, d: 6.5 },
  { front: 'azul', roof: 'gable', tank: true, shed: true, w: 7.6, d: 6 },
  { front: 'mercadinho', roof: 'parapet', tank: true, w: 8.4, d: 6.5 },
  { front: 'capela', roof: 'front', cross: true, w: 6.8, d: 6.5, h: 4 },
  { front: 'rosa', roof: 'gable', veranda: true, w: 8.4, d: 6 },
  { front: 'pamonha', roof: 'gable', awning: true, w: 8, d: 5.4 },
  { front: 'azul', roof: 'slab', w: 7, d: 6, tank: true },
  { front: 'house', roof: 'front', shed: true, w: 7.4, d: 6.5 },
  { front: 'bar', roof: 'front', w: 7.6, d: 6.5 },
];
const KIT = Object.fromEntries(['house', 'bar', 'rosa', 'borracharia', 'azul', 'mercadinho', 'capela', 'rosa2', 'pamonha', 'azul2', 'house2', 'bar2'].map((k, i) => [k, i]));
// who lives where, in the order the houses come along the road: a farm road has homes and the odd
// chapel, a town shops too, the backlands neither awnings nor parapets of the coast's towns
const STREETS = {
  farm: ['house', 'azul', 'rosa2', 'capela', 'house2', 'pamonha', 'rosa', 'bar2', 'azul2', 'borracharia'],
  town: ['mercadinho', 'rosa', 'bar', 'house', 'azul', 'borracharia', 'rosa2', 'pamonha', 'azul2', 'capela', 'house2', 'bar2'],
  sertao: ['house', 'rosa', 'bar2', 'azul', 'capela', 'rosa2', 'mercadinho', 'house2'],
};
export const streetKits = roadside => (STREETS[roadside] || ['house', 'mercadinho', 'rosa', 'azul']).map(k => KIT[k]);

// Every front and side in one texture and one material: all the houses of a stretch of road are a
// single draw call. 2048 x 2560: four rows of two fronts, two rows of four sides.
const KINDS = Object.keys(IMGS), AW = 2048, AH = 2560, INSET = 3;
const frontCell = kind => { const i = KINDS.indexOf(kind); return [(i % 2) * 1024, Math.floor(i / 2) * 512, 1024, 512]; };
const sideCell = kind => { const i = KINDS.indexOf(kind); return [(i % 4) * 512, 2048 + Math.floor(i / 4) * 256, 512, 256]; };
// atlas coordinates of the point (u, v) of a cell, v upwards
const inCell = ([x, y, w, h], u, v) => [(x + INSET + u * (w - INSET * 2)) / AW, 1 - (y + INSET + (1 - v) * (h - INSET * 2)) / AH];

function wallAtlas() {
  const k = Math.min(1, globalThis.devicePixelRatio > 2 && globalThis.innerHeight < 500 ? 0.5 : 1); // half size on phones
  const c = document.createElement('canvas'); c.width = AW * k; c.height = AH * k;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cbbfa6'; ctx.fillRect(0, 0, c.width, c.height);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  let left = KINDS.length * 2;
  for (const kind of KINDS) IMGS[kind].forEach((url, side) => {
    const img = new Image(), [x, y, w, h] = side ? sideCell(kind) : frontCell(kind);
    img.onload = () => { ctx.drawImage(img, x * k, y * k, w * k, h * k); if (--left % 4 === 0) map.needsUpdate = true; };
    img.src = url;
  });
  return map;
}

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
  rosa: [[0.1172, 0.2539, 0.2783, 0.957], [0.4815, 0.305, 0.588, 0.645], [0.7745, 0.305, 0.881, 0.645]],
  azul: [[0.084, 0.3359, 0.4062, 0.957], [0.4883, 0.2539, 0.6494, 0.957], [0.752, 0.3438, 0.918, 0.7031]],
  capela: [[0.4023, 0.2773, 0.5977, 0.957]],
  pamonha: [[0.162, 0.355, 0.283, 0.9414], [0.676, 0.355, 0.797, 0.9414]],
};
const RECESS = 0.17, FLOOR = 0.16;

// The front wall as quads: the wall around the openings, the openings pushed back, and their
// reveals, which stretch the photo's edge pixels over the depth.
function facadeGeometry(W, H, openings, cell) {
  const pos = [], uv = [], idx = [];
  const quad = pts => { // four [u, v, z] corners, counter-clockwise seen from the visible side
    const b = pos.length / 3;
    for (const [u, v, z] of pts) { pos.push((u - 0.5) * W, (1 - v) * H, z); uv.push(...inCell(cell, u, 1 - v)); }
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
let shared = null;
function sharedMaterials() {
  return (shared ||= {
    walls: new THREE.MeshStandardMaterial({ map: wallAtlas(), roughness: 0.93, side: THREE.DoubleSide }),
    roof: new THREE.MeshStandardMaterial({ map: roofTexture(), roughness: 0.85, side: THREE.DoubleSide }),
    plinth: new THREE.MeshStandardMaterial({ map: cementTexture(), roughness: 0.95 }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), // wood, iron, plastic: coloured by vertex
  });
}

const painted = (geo, hex) => {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
};

// A building model (an entry of HOUSE_KITS): front on +z, floor at y = 0, centred.
export function houseKit(i) {
  const key = 'kit' + i;
  if (cache.has(key)) return cache.get(key);
  const { front, roof: shape, veranda, awning, tank, shed, cross, w: W = 8, d: D = 6.5, h: H = 3.96 } = HOUSE_KITS[i];
  const M = sharedMaterials(), geos = new Map(), face = frontCell(front), wall = sideCell(front);
  // everything but the floor stands FLOOR above the ground
  const put = (m, geo, x = 0, y = 0, z = 0, lift = FLOOR) => {
    const g = (geo.index ? geo.toNonIndexed() : geo).translate(x, y + lift, z);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', m === M.paint ? 'color' : 'uv'].includes(k)) g.deleteAttribute(k);
    if (!geos.has(m)) geos.set(m, []);
    geos.get(m).push(g);
  };
  const box = (hex, w, h, d, x, y, z) => put(M.paint, painted(new THREE.BoxGeometry(w, h, d), hex), x, y, z);
  // a piece of the side wall `w` metres wide; the picture is 8 m by 4 m
  const sheet = (geo, u0 = 0) => {
    const p = geo.attributes.position, uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) uv.set(inCell(wall, Math.min(1, Math.max(0, (p.getX(k) - u0) / 8)), Math.min(1, Math.max(0, p.getY(k) / 4))), k * 2);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    return geo;
  };
  // tiles laid on a plane w x len, `x, y, z` its centre, sloping by `rx` (and turned by `ry`)
  const tiles = (w, len, x, y, z, rx, ry = 0) => {
    const p = new THREE.PlaneGeometry(w, len), uv = p.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / 2, uv.getY(k) * len / 2);
    put(M.roof, p.rotateX(rx).rotateY(ry), x, y, z);
  };
  const gable = (w, h) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-w / 2, 0, 0, w / 2, 0, 0, 0, h, 0], 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2)); g.computeVertexNormals(); return g; };
  // the gable takes the plaster of the top of the wall, not of its mouldy foot
  const gableSheet = (w, h) => { const g = gable(w, h), uv = []; for (const [x, y] of [[0, 0], [1, 0], [0.5, 1]]) uv.push(...inCell(wall, 0.05 + x * w / 8.5, 0.72 + y * 0.12)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g; };

  // the plot is level (layout.js housePlots): a cement floor one step up, running out in front as
  // a pavement, with a lower step at the door; it goes on underground so no edge can float
  const walk = veranda || awning ? 1.9 : 1.15;
  put(M.plinth, metricBox(W + 0.5, FLOOR + 0.35, D + 0.25 + walk), 0, -(FLOOR + 0.35) / 2, (walk - 0.25) / 2);
  put(M.plinth, metricBox(1.7, 0.4, 0.42), 0, -FLOOR / 2 - 0.2, D / 2 + walk + 0.2);

  // walls: the photographed front, plain plaster behind and at the sides
  put(M.walls, facadeGeometry(W, H, OPENINGS[front], face), 0, 0, D / 2);
  const side = w => sheet(new THREE.PlaneGeometry(w, H).translate(0, H / 2, 0), -w / 2);
  put(M.walls, side(W).rotateY(Math.PI), 0, 0, -D / 2);
  for (const s of [-1, 1]) put(M.walls, side(D).rotateY(s * Math.PI / 2), s * W / 2, 0, 0);

  const over = 0.45, pitch = 0.42, T = Math.tan(pitch), WOOD = 0x4e3524;
  let top = H; // where a water tank stands
  if (shape === 'gable') {
    const run = D / 2 + over, slope = run / Math.cos(pitch), hh = (D / 2) * T;
    for (const s of [-1, 1]) {
      tiles(W + over * 2, slope, 0, H + hh - run * T / 2, s * run / 2, s > 0 ? -(Math.PI / 2 - pitch) : Math.PI + (Math.PI / 2 - pitch));
      box(WOOD, W + over * 2, 0.16, 0.05, 0, H - over * T - 0.07, s * (run - 0.03)); // boards closing the eaves
      put(M.walls, gableSheet(D, hh).rotateY(s * Math.PI / 2), s * W / 2, H, 0);
    }
    top = H + hh + 0.3;
  } else if (shape === 'front') {
    const run = W / 2 + over, slope = run / Math.cos(pitch), hh = (W / 2) * T;
    for (const s of [-1, 1]) {
      tiles(D + over * 2, slope, s * run / 2, H + hh - run * T / 2, 0, -(Math.PI / 2 - pitch), s * Math.PI / 2);
      put(M.walls, gableSheet(W, hh).rotateY(s > 0 ? 0 : Math.PI), 0, H, s * D / 2);
      // barge boards along the edge of the roof, front and back
      const b = painted(new THREE.BoxGeometry(slope, 0.18, 0.06), cross ? 0x2f5f9a : WOOD).rotateZ(-s * pitch);
      put(M.paint, b.clone(), s * run / 2, H + hh - run * T / 2 - 0.07, D / 2 + over); put(M.paint, b, s * run / 2, H + hh - run * T / 2 - 0.07, -D / 2 - over);
    }
    top = H + hh;
    if (cross) { box(0xe9e4d6, 1.1, 1.5, 0.8, 0, top + 0.55, D / 2 - 0.1); box(0x2f5f9a, 1.35, 0.14, 1.05, 0, top + 1.36, D / 2 - 0.1); box(0x3a3f45, 0.09, 1.1, 0.09, 0, top + 1.95, D / 2 - 0.1); box(0x3a3f45, 0.62, 0.09, 0.09, 0, top + 2.15, D / 2 - 0.1); }
  } else if (shape === 'parapet') {
    const cap = { rosa: 0xf0e6d2, mercadinho: 0xe9e2d0 }[front] ?? 0xe9e2d0;
    const strip = (w, d, x, z) => { box(cap, w, 0.62, d, x, H + 0.31, z); box(0xb9b2a2, w + 0.12, 0.09, d + 0.12, x, H + 0.66, z); };
    strip(W + 0.06, 0.16, 0, D / 2 - 0.02); strip(0.16, D, -W / 2 + 0.05, 0); strip(0.16, D, W / 2 - 0.05, 0);
    box(cap, 2.2, 0.42, 0.16, 0, H + 0.85, D / 2 - 0.02); // the raised middle of the parapet
    tiles(W - 0.2, D + 0.7, 0, H + 0.16, -0.25, -Math.PI / 2 - 0.09);
    top = H + 0.3;
  } else {
    put(M.plinth, metricBox(W + 0.7, 0.2, D + 0.9), 0, H + 0.1, 0.1);
    for (const x of [-1, 0, 1]) for (const z of [-1, 1]) {
      box(0x9a948a, 0.24, 0.5, 0.24, x * (W / 2 - 0.2), H + 0.4, z * (D / 2 - 0.2));
      for (const [a, b] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) box(0x6b3a22, 0.02, 0.75, 0.02, x * (W / 2 - 0.2) + a * 0.07, H + 0.95, z * (D / 2 - 0.2) + b * 0.07);
    }
    top = H + 0.2;
  }
  if (veranda) {
    // alpendre: a lean-to of the same tiles on posts
    const run = 1.85, drop = 0.8, len = Math.hypot(run, drop);
    tiles(W + 0.5, len, 0, 3.48 - drop / 2, D / 2 + run / 2, -Math.PI / 2 + Math.atan2(drop, run));
    box(WOOD, W + 0.3, 0.14, 0.1, 0, 2.66, D / 2 + 1.7);
    for (const x of [-W / 2 + 0.15, -W / 6, W / 6, W / 2 - 0.15]) box(WOOD, 0.13, 2.62, 0.13, x, 1.31, D / 2 + 1.7);
  }
  if (awning) {
    // a striped canvas over the counter
    const n = 12, sw = W / n;
    for (let k = 0; k < n; k++) {
      put(M.paint, painted(new THREE.PlaneGeometry(sw, 1.75).rotateX(-Math.PI / 2 + 0.36), k % 2 ? 0xf3efe4 : 0x2f7a43), -W / 2 + (k + 0.5) * sw, 2.62, D / 2 + 0.82);
      box(k % 2 ? 0xf3efe4 : 0x2f7a43, sw, 0.22, 0.02, -W / 2 + (k + 0.5) * sw, 2.2, D / 2 + 1.64);
    }
    for (const x of [-W / 2 + 0.1, W / 2 - 0.1]) box(0x8b9092, 0.06, 2.3, 0.06, x, 1.15, D / 2 + 1.6);
  }
  if (shed) {
    // a lean-to of corrugated sheet at the side, for the car that no longer runs; within the plot
    const w = 2.4, x = -(W / 2 + w / 2);
    put(M.paint, painted(new THREE.PlaneGeometry(w + 0.2, D - 0.6).rotateX(-Math.PI / 2).rotateZ(0.16), 0x9aa0a2), x, 2.72, 0);
    for (const z of [-1, 1]) box(WOOD, 0.12, 2.6, 0.12, x - w / 2 + 0.1, 1.24, z * (D / 2 - 0.5));
    for (let k = 0; k < 5; k++) box([0x7a5a3a, 0x6a4a30, 0x86643f][k % 3], 0.5, 0.42, 0.9, x + 0.5, 0.05 + Math.floor(k / 3) * 0.42, -1.6 + (k % 3) * 1.0);
  }
  if (tank) {
    const TX = W * 0.25, TZ = -D * 0.15, BLUE = 0x1f5fa8;
    put(M.paint, painted(new THREE.CylinderGeometry(0.65, 0.55, 0.9, 14), BLUE), TX, top + 0.45, TZ);
    put(M.paint, painted(new THREE.CylinderGeometry(0.7, 0.68, 0.12, 14), BLUE), TX, top + 0.95, TZ);
    if (shape === 'gable') box(0x9a948a, 1.1, 1, 1.1, TX, top - 0.45, TZ); // its brick stand comes up through the tiles
  }
  const out = new THREE.Group();
  for (const [mat, list] of geos) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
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
