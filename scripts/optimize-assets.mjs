#!/usr/bin/env node
// Asset pipeline: raw models in assets/ → optimized GLBs in public/assets/ + manifest.json.
//
//   assets/models/       vehicles and props (GLB/glTF/FBX). Vehicles are matched by file name
//                        (e.g. "fiat-uno.glb" → uno, "kombi_t2.fbx" → kombi).
//   assets/characters/   Mixamo base characters (FBX with skin)
//   assets/animations/   Mixamo animations exported "without skin" (FBX), named after the action
//                        (drunk_walk.fbx, walking.fbx, waving.fbx, dancing.fbx, juggling.fbx, ...),
//                        or a library file holding many named clips (all of them are registered)
//   assets/animals/      rigged animals (GLB): kept skinned, with their Walk/Idle/Eating/Death clips
//   <file>.credits.json  optional sidecar: { "author", "url", "license", "title" } — shown in the
//                        credits; vehicles may add "yaw" (degrees) when the model faces backwards,
//                        "maxTris" (triangle budget: 35k cars, 5k scenery by default),
//                        "tint" (new body colour; "paint" is the body's original base colour,
//                        linear RGB, to find its material) and "keepBox" (keep only parts centred in this
//                        box, to drop a showroom shipped with the car), "fold" ({ box, pivot, angle }:
//                        turn the vertices in box about the x axis through pivot, to shut a lid
//                        the model ships open), "wheels": false (the model has none: the game keeps
//                        its own), "shift" (metres forward: its arches over the game's wheels), "rotate" ([x, y, z] degrees for a model exported lying down) and
//                        "dropBelow" (cut the triangles in this bottom fraction of the height: a
//                        display plinth shipped under an animal), "dropBox" (same shape as keepBox:
//                        cut the triangles centred in it) and "recolor" ([{ from, to }], linear RGB:
//                        change the base colour of a material), and "finish": material fixes, in order,
//                        [{ match, box, name, color, alpha, rough, metal, both, drop }]. `match` is a regular
//                        expression on the material's name; `box` (as keepBox) limits the fix to the
//                        triangles centred in it, which get their own copy of the material; the rest is
//                        what changes (linear RGB, alpha below 1 blends, both: true shows parts
//                        modelled inside out) or "drop": true to cut them.
//                        "panes": [{ node, box }]: glaze a window the model left open: the open edge
//                        loop of that node lying inside box becomes a sheet of glass.
//                        Materials named "lens..." stay coloured glass in the game (lamp lenses).
//
// `npm run assets -- zebu gol` rebuilds only the models whose file name contains one of the words
// and leaves the manifest as it is.
//
// FBX needs the FBX2glTF binary: `npm i -D fbx2gltf` (or put FBX2glTF on PATH).
// KTX2 textures need `toktx` (KTX-Software) on PATH; otherwise textures become resized WebP.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NodeIO, getBounds, PropertyType } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, meshopt, simplify, textureCompress, center, quantize, join, cloneDocument, transformMesh, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'assets');
const OUT = path.join(ROOT, 'public', 'assets');
const TMP = path.join(ROOT, 'node_modules', '.cache', 'edb-assets');
fs.mkdirSync(TMP, { recursive: true });

const VEHICLE_KEYS = {
  uno: ['uno'], gol: ['gol'], golrebaixado: ['rebaixado', 'lowered'], fusca: ['fusca', 'beetle', 'kafer', 'käfer'],
  celta: ['celta'], palio: ['palio'], kombi: ['kombi', 't2', 'microbus', 'transporter'], hb20: ['hb20'],
  onix: ['onix'], hilux: ['hilux'], ka: ['ford_ka', 'ford-ka', 'fordka', '_ka.', '-ka.'], cg160: ['cg160', 'cg_160', 'cg-160', 'titan'],
  biz: ['biz'], fazer: ['fazer', 'fz25', 'fz-25'],
};
const ANIM_KEYS = {
  drunk_walk: ['drunk'], walk: ['walking', 'walk'], idle: ['idle', 'breathing'], wave: ['wave', 'waving'],
  offer: ['offer', 'selling', 'talking'], dance: ['dance', 'dancing', 'samba', 'hip hop'], juggle: ['juggl'],
  signal: ['signal', 'stop', 'directing', 'traffic'], dodge: ['dodge', 'jump', 'dive'], sit: ['sit'], cheer: ['cheer', 'clap'],
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

function which(cmd) {
  try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'pipe' }); return true; } catch { return false; }
}

function fbx2glb(file) {
  const out = path.join(TMP, path.basename(file).replace(/\.fbx$/i, ''));
  const bin = localFbx2gltf() || 'FBX2glTF';
  execFileSync(bin, ['--binary', '--input', file, '--output', out], { stdio: 'pipe' });
  return out + '.glb';
}
function localFbx2gltf() {
  const p = path.join(ROOT, 'node_modules', 'fbx2gltf', 'bin', process.platform === 'darwin' ? 'Darwin' : process.platform === 'win32' ? 'Windows_NT' : 'Linux', process.platform === 'win32' ? 'FBX2glTF.exe' : 'FBX2glTF');
  return fs.existsSync(p) ? p : null;
}

function list(dir, exts) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => exts.some(e => f.toLowerCase().endsWith(e))).map(f => path.join(dir, f));
}

function credits(file) {
  for (const c of [file + '.credits.json', file.replace(/\.[^.]+$/, '.credits.json')]) {
    if (fs.existsSync(c)) return JSON.parse(fs.readFileSync(c, 'utf8'));
  }
  return null;
}

// One draw call per material instead of one per part (a downloaded Hilux had 328). Wheels merge
// too: the game draws its own, spinning, and only keeps the model's (static) ones as the look.
// A mesh several nodes share (four wheels from one) is never joined, so each gets its own copy;
// animated parts are never flattened, and the game plays no clip on a car or prop, so clips go.
const mergeParts = () => [doc => {
  for (const a of doc.getRoot().listAnimations()) a.dispose();
  for (const n of doc.getRoot().listNodes()) {
    const m = n.getMesh();
    if (m && m.listParents().filter(p => p.propertyType === 'Node').length > 1) {
      const c = doc.createMesh();
      for (const p of m.listPrimitives()) c.addPrimitive(p.clone());
      n.setMesh(c);
    }
    n.setName(''); n.getMesh()?.setName('');
  }
  bakeTransforms(doc);
}, dedup({ propertyTypes: [PropertyType.MATERIAL, PropertyType.TEXTURE] }), join({ keepNamed: true })];

// Write every part's place into its vertices. A part turned inside a stretched parent has a skewed
// matrix no translation/rotation/scale can hold: flattening the nodes instead dropped the skew and
// left the Uno's body 2 degrees askew on its wheels.
function bakeTransforms(doc) {
  const world = doc.getRoot().listNodes().filter(n => n.getMesh() && !n.getSkin()).map(n => [n, n.getWorldMatrix()]);
  for (const [n, m] of world) {
    // vertex data shared between parts would be moved once per part
    for (const p of n.getMesh().listPrimitives()) for (const sem of ['POSITION', 'NORMAL', 'TANGENT']) {
      const a = p.getAttribute(sem);
      if (a && a.listParents().filter(q => q.propertyType === 'Primitive').length > 1) p.setAttribute(sem, a.clone());
    }
    transformMesh(n.getMesh(), m);
  }
  const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  for (const [n] of world) {
    n.getParentNode()?.removeChild(n);
    scene.addChild(n);
    n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  }
}

// Sidecar "finish": see the header.
const finish = list => doc => {
  const root = doc.getRoot();
  for (const f of list) {
    const re = new RegExp(f.match), made = new Map();
    const change = m => {
      const c = m.getBaseColorFactor(), a = f.alpha ?? c[3];
      m.setBaseColorFactor([...(f.color || c.slice(0, 3)), a]);
      if (f.alpha !== undefined) m.setAlphaMode(a < 1 ? 'BLEND' : 'OPAQUE');
      if (f.rough !== undefined) m.setRoughnessFactor(f.rough);
      if (f.metal !== undefined) m.setMetallicFactor(f.metal);
      if (f.both) m.setDoubleSided(true);
      if (f.plain) m.setBaseColorTexture(null);
      if (f.name) m.setName(f.name);
      return m;
    };
    if (!f.box && !f.drop) { root.listMaterials().filter(m => re.test(m.getName())).forEach(change); continue; }
    for (const n of root.listNodes()) {
      const mesh = n.getMesh();
      if (!mesh) continue;
      const W = n.getWorldMatrix(), v = [0, 0, 0];
      for (const prim of mesh.listPrimitives()) {
        const mat = prim.getMaterial();
        if (!mat || !re.test(mat.getName())) continue;
        if (!f.box) { prim.dispose(); continue; }
        const pos = prim.getAttribute('POSITION'), a = prim.getIndices()?.getArray() || Uint32Array.from({ length: pos.getCount() }, (_, i) => i), inside = [], outside = [];
        for (let i = 0; i < a.length; i += 3) {
          const c = [0, 0, 0];
          for (let k = 0; k < 3; k++) { pos.getElement(a[i + k], v); for (let j = 0; j < 3; j++) c[j] += (W[j] * v[0] + W[4 + j] * v[1] + W[8 + j] * v[2] + W[12 + j]) / 3; }
          (c.every((x, j) => x >= f.box[j] && x <= f.box[j + 3]) ? inside : outside).push(a[i], a[i + 1], a[i + 2]);
        }
        if (!inside.length) continue;
        const index = list => doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(list)).setBuffer(root.listBuffers()[0]);
        if (!f.drop) {
          if (!made.has(mat)) made.set(mat, change(mat.clone()));
          mesh.addPrimitive(prim.clone().setIndices(index(inside)).setMaterial(made.get(mat)));
        }
        if (outside.length) prim.setIndices(index(outside)); else prim.dispose();
      }
    }
  }
};

// Sidecar "panes": see the header. Edges used by a single triangle bound the hole; the loop is
// filled from its middle, which bulges no more than the frame does.
const glaze = panes => doc => {
  const root = doc.getRoot(), buffer = root.listBuffers()[0], pos = [], nor = [];
  for (const { node, box, name } of panes) {
    const n = root.listNodes().find(x => x.getName() === node), W = n.getWorldMatrix(), ids = new Map(), P = [], edges = new Map(), v = [0, 0, 0];
    for (const prim of n.getMesh().listPrimitives()) {
      const a = prim.getAttribute('POSITION'), id = Array.from({ length: a.getCount() }, (_, i) => {
        a.getElement(i, v); const p = [0, 1, 2].map(j => W[j] * v[0] + W[4 + j] * v[1] + W[8 + j] * v[2] + W[12 + j]), k = p.map(x => Math.round(x * 2000)).join();
        if (!ids.has(k)) { ids.set(k, P.length); P.push(p); } return ids.get(k);
      });
      const ix = prim.getIndices()?.getArray() || id.map((_, i) => i);
      for (let i = 0; i < ix.length; i += 3) for (let j = 0; j < 3; j++) { const p = id[ix[i + j]], q = id[ix[i + (j + 1) % 3]]; if (p !== q) { const k = Math.min(p, q) + '_' + Math.max(p, q); edges.set(k, (edges.get(k) || 0) + 1); } }
    }
    const next = new Map(), link = (p, q) => next.set(p, [...(next.get(p) || []), q]), inside = p => p.every((x, j) => x >= box[j] && x <= box[j + 3]);
    for (const [k, c] of edges) if (c === 1) { const [p, q] = k.split('_').map(Number); link(p, q); link(q, p); }
    // the longest loop that lies wholly inside the box
    const seen = new Set(); let loop = [];
    for (const start of next.keys()) {
      if (seen.has(start)) continue;
      const piece = [start]; seen.add(start);
      for (let i = 0; i < piece.length; i++) for (const q of next.get(piece[i])) if (!seen.has(q)) { seen.add(q); piece.push(q); }
      if (piece.length <= loop.length || !piece.every(q => inside(P[q]) && next.get(q).length === 2)) continue;
      loop = [start]; for (let prev = -1, cur = start; ;) { const to = next.get(cur).find(q => q !== prev); if (to === start || loop.length > piece.length) break; loop.push(to); prev = cur; cur = to; }
    }
    if (loop.length < 8) throw new Error(`pane ${name || node}: no open loop in its box`);
    const mid = [0, 1, 2].map(j => loop.reduce((t, q) => t + P[q][j], 0) / loop.length), sum = [0, 0, 0], sub = (p, q) => p.map((x, j) => x - q[j]), cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    loop.forEach((q, i) => cross(sub(P[q], mid), sub(P[loop[(i + 1) % loop.length]], mid)).forEach((x, j) => { sum[j] += x; }));
    const len = Math.hypot(...sum), out = sum.reduce((t, x, j) => t + x * (mid[j] - [0, 0.8, 0][j]), 0) < 0 ? -1 : 1, N = sum.map(x => x / len * out);
    loop.forEach((q, i) => { const t = [mid, P[q], P[loop[(i + 1) % loop.length]]]; for (const p of out > 0 ? t : [t[0], t[2], t[1]]) { pos.push(...p); nor.push(...N); } });
  }
  const acc = list => doc.createAccessor().setType('VEC3').setArray(new Float32Array(list)).setBuffer(buffer);
  const glass = doc.createMaterial('window_glass').setBaseColorFactor([0.05, 0.07, 0.08, 0.4]).setAlphaMode('BLEND').setRoughnessFactor(0.05).setMetallicFactor(0.2).setDoubleSided(true);
  const prim = doc.createPrimitive().setAttribute('POSITION', acc(pos)).setAttribute('NORMAL', acc(nor)).setMaterial(glass);
  root.listScenes()[0].addChild(doc.createNode('panes').setMesh(doc.createMesh('panes').addPrimitive(prim)));
};

// Some downloads ship their showroom (a 30 m floor, backdrops, lamps) with the car: the
// sidecar's "keepBox" [minX, minY, minZ, maxX, maxY, maxZ] (model units) keeps only the parts
// whose centre lies inside it.
const keepInside = box => doc => {
  for (const n of doc.getRoot().listNodes()) {
    if (!n.getMesh()) continue;
    const b = getBounds(n), c = b.min.map((v, i) => (v + b.max[i]) / 2);
    if (c.some((v, i) => v < box[i] || v > box[i + 3])) n.setMesh(null);
  }
};

// Shut a part the model ships open (the Kombi's engine lid): vertices inside `box` (world, model
// units) turn `angle` degrees about the x axis through `pivot`, normals with them.
const foldPart = ({ box, pivot, angle }) => doc => {
  const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
  const inside = p => p.every((v, i) => v >= box[i] && v <= box[i + 3]);
  const turn = (y, z) => [y * c - z * s, y * s + z * c];
  for (const n of doc.getRoot().listNodes()) {
    const mesh = n.getMesh();
    if (!mesh) continue;
    const W = n.getWorldMatrix(), inv = invert4(W);
    const xf = (M, v, w) => [0, 1, 2].map(i => M[i] * v[0] + M[4 + i] * v[1] + M[8 + i] * v[2] + w * M[12 + i]);
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION'), nor = prim.getAttribute('NORMAL'), v = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        const w = xf(W, pos.getElement(i, v), 1);
        if (!inside(w)) continue;
        const [y, z] = turn(w[1] - pivot[1], w[2] - pivot[2]);
        pos.setElement(i, xf(inv, [w[0], y + pivot[1], z + pivot[2]], 1));
        if (nor) { const nw = xf(W, nor.getElement(i, v), 0), [ny, nz] = turn(nw[1], nw[2]); const nl = xf(inv, [nw[0], ny, nz], 0), l = Math.hypot(...nl) || 1; nor.setElement(i, nl.map(q => q / l)); }
      }
    }
  }
};

function invert4(m) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
}

// Turn the whole model (x, then y, then z, degrees) for one exported lying down.
const rotateRoot = ([ax, ay, az]) => doc => {
  const r = a => a * Math.PI / 360;
  const qx = [Math.sin(r(ax)), 0, 0, Math.cos(r(ax))], qy = [0, Math.sin(r(ay)), 0, Math.cos(r(ay))], qz = [0, 0, Math.sin(r(az)), Math.cos(r(az))];
  const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const q = mul(qz, mul(qy, qx));
  const turn = v => { const t = mul(mul(q, [...v, 0]), [-q[0], -q[1], -q[2], q[3]]); return t.slice(0, 3); };
  for (const scene of doc.getRoot().listScenes()) for (const n of scene.listChildren()) {
    n.setRotation(mul(q, n.getRotation()));
    n.setTranslation(turn(n.getTranslation()));
  }
};

// Drop triangles whose centre lies in the bottom `frac` of the model's height (world space).
const dropBelow = frac => doc => {
  const nodes = doc.getRoot().listNodes().filter(n => n.getMesh());
  const ys = nodes.map(n => getBounds(n)), minY = Math.min(...ys.map(b => b.min[1])), maxY = Math.max(...ys.map(b => b.max[1]));
  const cut = minY + (maxY - minY) * frac;
  for (const n of nodes) {
    const W = n.getWorldMatrix(), wy = v => W[1] * v[0] + W[5] * v[1] + W[9] * v[2] + W[13];
    for (const prim of n.getMesh().listPrimitives()) {
      const idx = prim.getIndices(), pos = prim.getAttribute('POSITION'), v = [0, 0, 0];
      if (!idx) continue;
      const a = idx.getArray(), keep = [];
      for (let i = 0; i < a.length; i += 3) {
        const y = (wy(pos.getElement(a[i], v)) + wy(pos.getElement(a[i + 1], v)) + wy(pos.getElement(a[i + 2], v))) / 3;
        if (y >= cut) keep.push(a[i], a[i + 1], a[i + 2]);
      }
      idx.setArray(new a.constructor(keep));
    }
  }
};

// Drop triangles whose centre lies inside the box (world, model units).
const dropInside = box => doc => {
  for (const n of doc.getRoot().listNodes()) {
    if (!n.getMesh()) continue;
    const W = n.getWorldMatrix(), v = [0, 0, 0];
    for (const prim of n.getMesh().listPrimitives()) {
      const idx = prim.getIndices(), pos = prim.getAttribute('POSITION');
      if (!idx) continue;
      const a = idx.getArray(), keep = [];
      for (let i = 0; i < a.length; i += 3) {
        const c = [0, 0, 0];
        for (let k = 0; k < 3; k++) { pos.getElement(a[i + k], v); for (let j = 0; j < 3; j++) c[j] += (W[j] * v[0] + W[4 + j] * v[1] + W[8 + j] * v[2] + W[12 + j]) / 3; }
        if (c.some((x, j) => x < box[j] || x > box[j + 3])) keep.push(a[i], a[i + 1], a[i + 2]);
      }
      idx.setArray(new a.constructor(keep));
    }
  }
};

const recolour = list => doc => {
  for (const m of doc.getRoot().listMaterials()) {
    const c = m.getBaseColorFactor();
    for (const { from, to } of list) if (from.every((v, i) => Math.abs(v - c[i]) < 0.02)) m.setBaseColorFactor([...to, c[3]]).setMetallicFactor(0);
  }
};

// Distance copies of cars: every untextured, opaque material except the body paint (which the
// game repaints) becomes one vertex-coloured material, so a car is a few draw calls instead of
// 10-20. `paint` is the sidecar's linear body colour.
// With `keepFinish` (the shipped model) materials are pooled by finish instead: chrome stays chrome.
const palette = (paint, keepFinish = false) => doc => {
  const root = doc.getRoot();
  const near = c => paint && (c[0] - paint[0]) ** 2 + (c[1] - paint[1]) ** 2 + (c[2] - paint[2]) ** 2 < 0.02;
  const plain = m => m && !m.getBaseColorTexture() && !m.getEmissiveTexture() && m.getAlphaMode() === 'OPAQUE' && m.getBaseColorFactor()[3] >= 1 && !/glass|vidro|window|light|lamp|farol|lens/i.test(m.getName()) && !near(m.getBaseColorFactor());
  const pools = new Map();
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const m = prim.getMaterial();
    if (!plain(m)) continue;
    const metal = Math.round(m.getMetallicFactor()), rough = Math.round(m.getRoughnessFactor() * 3) / 3;
    const key = keepFinish ? `${metal}|${rough}` : 'all';
    if (!pools.has(key)) pools.set(key, keepFinish ? doc.createMaterial('palette').setRoughnessFactor(rough).setMetallicFactor(metal) : doc.createMaterial('palette').setRoughnessFactor(0.6).setMetallicFactor(0.15));
    const shared = pools.get(key);
    if (m.getDoubleSided()) shared.setDoubleSided(true); // panels wound the wrong way would vanish
    const [r, g, b] = m.getBaseColorFactor(), n = prim.getAttribute('POSITION').getCount();
    // colours already baked (a second pass, for the distance copy) are kept and tinted
    const prev = prim.getAttribute('COLOR_0'), v = [1, 1, 1];
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (prev) prev.getElement(i, v);
      col[i * 3] = r * v[0]; col[i * 3 + 1] = g * v[1]; col[i * 3 + 2] = b * v[2];
    }
    prim.setAttribute('COLOR_0', doc.createAccessor().setType('VEC3').setArray(col).setBuffer(root.listBuffers()[0]));
    for (const sem of prim.listSemantics()) if (!['POSITION', 'NORMAL', 'COLOR_0'].includes(sem)) prim.setAttribute(sem, null);
    prim.setMaterial(shared);
  }
};

const triangles = doc => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);

// Cars: find the one surface error (metres-like, the same for every part) that brings the whole car
// down to the budget, instead of the same ratio everywhere: the ratio kept 180k triangles of tyre
// tread and melted the panels next to them. Normals count as error, so creases and lamp edges stay;
// parts nobody looks at may be coarser, paint finer.
function decimate(doc, maxTris) {
  const parts = [];
  let size = 0;
  for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
    if (!prim.getIndices()) continue;
    const pos = Float32Array.from(prim.getAttribute('POSITION').getArray()), n = pos.length / 3;
    const nor = prim.getAttribute('NORMAL'), uv = prim.getMaterial()?.getBaseColorTexture() ? prim.getAttribute('TEXCOORD_0') : null;
    // the distance copy has its colours baked in: the edge of a lamp is worth keeping too
    const col = uv ? null : prim.getAttribute('COLOR_0');
    const k = uv ? 5 : col ? 6 : 3, attr = new Float32Array(n * k), v = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      if (nor) attr.set(nor.getElement(i, v).slice(0, 3), i * k);
      if (uv) attr.set(uv.getElement(i, [0, 0]), i * k + 3);
      if (col) attr.set(col.getElement(i, v).slice(0, 3), i * k + 3);
    }
    const name = prim.getMaterial()?.getName() || '';
    const ease = /pneu|tire|tyre|wheel|roda|interi|interno/i.test(name) ? 3 : /paint|pintura|primary/i.test(name) ? 0.6 : 1;
    const scale = MeshoptSimplifier.getScale(pos, 3);
    size = Math.max(size, scale);
    parts.push({ prim, idx: new Uint32Array(prim.getIndices().getArray()), pos, attr, k, weights: uv ? [0.3, 0.3, 0.3, 1, 1] : col ? [0.3, 0.3, 0.3, 0.6, 0.6, 0.6] : [0.3, 0.3, 0.3], ease, flags: uv ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute', 'Prune', 'Permissive'] });
  }
  const run = e => parts.map(p => MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, p.attr, p.k, p.weights, null, 0, e * p.ease, p.flags)[0]);
  const count = r => r.reduce((n, a) => n + a.length / 3, 0);
  let lo = 0, hi = size * 0.05, best = run(hi);
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2, r = run(mid);
    if (count(r) > maxTris) lo = mid; else { hi = mid; best = r; }
  }
  parts.forEach((p, i) => {
    if (!best[i].length) { p.prim.dispose(); return; }
    p.prim.setIndices(p.prim.getIndices().clone().setArray(best[i]));
    compactPrimitive(p.prim);
  });
  console.log(`  surface error ${(hi / size * 100).toFixed(3)}% of the car's size`);
}

// Sculpted downloads can carry 500k triangles: simplify down to `maxTris` for the shipped copy.
// `error` caps the deviation (fraction of the model size): props are small on screen and can take
// a coarse 4%, cars stay under 1%.
const budget = (maxTris, error, car = false) => async doc => {
  const n = triangles(doc);
  if (n > maxTris) {
    if (car) decimate(doc, maxTris); else await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: maxTris / n, error }));
  }
  console.log(`  triangles ${n | 0} -> ${triangles(doc) | 0}`);
};

// Fallback for props the edge-collapse simplifier can't reduce (hundreds of disconnected
// pieces and UV seams lock it): sloppy clustering ignores topology, fine for a distant prop; a
// car only gets a light pass at a fine grid (a coarse one tears its panels into stray slivers).
const sloppy = (maxTris, error) => async doc => {
  const n = triangles(doc);
  if (n <= maxTris * 1.3) return;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const idx = p.getIndices(), pos = p.getAttribute('POSITION');
    if (!idx || pos.getComponentType() !== 5126) continue;
    const target = Math.max(3, Math.floor(idx.getCount() * (maxTris / n) / 3) * 3);
    idx.setArray(MeshoptSimplifier.simplifySloppy(new Uint32Array(idx.getArray()), pos.getArray(), 3, null, target, error)[0]);
  }
  console.log(`  sloppy ${n | 0} -> ${triangles(doc) | 0}`);
};

async function optimize(inFile, outFile, { maxTex = 1024, lod = false, keepMeshes = true, clips = null, merge = false, maxTris = Infinity, keepBox = null, fold = null, rotate = null, below = 0, dropBox = null, recolor = null, panes = null, fixes = null, car = false, paint = undefined, simplifyError = 0.008 } = {}) {
  let src = inFile;
  if (/\.fbx$/i.test(inFile)) src = fbx2glb(inFile);
  const doc = await io.read(src);
  if (!keepMeshes) {
    // animation-only files: drop skin meshes, keep the skeleton and the clip
    for (const m of doc.getRoot().listMeshes()) m.dispose();
  }
  // drawn outlines (line primitives) look like wires on a car and break the triangle steps below
  if (car) for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) if (p.getMode() !== 4) p.dispose();
  // only the named clips (animal packs ship each one twice, plus attacks and jumps)
  if (clips) for (const a of doc.getRoot().listAnimations()) if (!clips.includes(a.getName().replace(/^.*\|/, ''))) a.dispose();
  const tex = which('toktx') ? null : textureCompress({ targetFormat: 'webp', resize: [maxTex, maxTex] });
  await doc.transform(
    ...(rotate ? [rotateRoot(rotate)] : []),
    ...(keepBox ? [keepInside(keepBox)] : []),
    ...(fold ? [foldPart(fold)] : []),
    ...(below ? [dropBelow(below)] : []),
    ...(dropBox ? [dropInside(dropBox)] : []),
    ...(recolor ? [recolour(recolor)] : []),
    ...(panes ? [glaze(panes)] : []),
    ...(fixes ? [finish(fixes)] : []),
    ...(merge ? mergeParts() : []),
    dedup(), prune(), weld(), resample(),
    ...(maxTris < Infinity ? [budget(maxTris, simplifyError, car)] : []),
    ...(paint !== undefined ? [palette(paint, true), join({ keepNamed: true })] : []),
  );
  if (lod) {
    // a cheaper copy for far away / Low preset, simplified from the shipped geometry (not the raw
    // download, which can be 20x heavier): 35% of its triangles, 512 px textures
    const lodDoc = cloneDocument(doc);
    const lodTex = tex && textureCompress({ targetFormat: 'webp', resize: [maxTex / 2, maxTex / 2] });
    await lodDoc.transform(...(paint !== undefined ? [palette(paint), join({ keepNamed: true })] : []), budget(triangles(doc) * 0.35, Math.max(simplifyError, 0.02) * 2, car), sloppy(triangles(doc) * (paint === undefined ? 0.35 : 0.6), paint === undefined ? 0.05 : 0.006), prune(), ...(lodTex ? [lodTex] : []), quantize(), meshopt({ encoder: MeshoptEncoder }));
    await io.write(outFile.replace(/\.glb$/, '.lod1.glb'), lodDoc);
  }
  await doc.transform(...(tex ? [tex] : []), quantize(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(outFile, doc);
  // KTX2 (ETC1S) when KTX-Software is installed: smallest GPU-friendly textures
  if (!tex) execFileSync('npx', ['--yes', '@gltf-transform/cli', 'etc1s', outFile, outFile], { stdio: 'inherit' });
  return fs.statSync(outFile).size;
}

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  await MeshoptDecoder.ready;
  for (const d of ['vehicles', 'props', 'characters', 'animations', 'animals']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  const manifest = { vehicles: {}, props: {}, characters: [], animations: [], animals: {}, credits: [] };
  const missing = [], only = process.argv.slice(2);
  const kb = n => (n / 1024).toFixed(0) + ' KB';

  for (const f of list(path.join(SRC, 'models'), ['.glb', '.gltf', '.fbx'])) {
    const name = path.basename(f).toLowerCase();
    if (only.length && !only.some(k => name.includes(k))) continue;
    const vid = Object.entries(VEHICLE_KEYS).find(([, keys]) => keys.some(k => name.includes(k)))?.[0];
    const rel = `assets/${vid ? 'vehicles' : 'props'}/${vid || name.replace(/\.[^.]+$/, '')}.glb`;
    try {
      const c = credits(f);
      const size = await optimize(f, path.join(ROOT, 'public', rel), { lod: true, maxTex: 1024, merge: true, maxTris: c?.maxTris || (vid ? 35000 : 5000), keepBox: c?.keepBox || null, fold: c?.fold || null, rotate: c?.rotate || null, below: c?.dropBelow || 0, dropBox: c?.dropBox || null, recolor: c?.recolor || null, panes: c?.panes || null, fixes: c?.finish || null, car: !!vid, paint: vid ? (c?.paint || null) : undefined, simplifyError: c?.simplifyError || (vid ? 0.008 : 0.04) });
      // sidecar extras: "yaw" turns a model that faces backwards (degrees), "tint" repaints the body
      if (vid) manifest.vehicles[vid] = { file: rel, ...(c?.yaw ? { yaw: c.yaw } : {}), ...(c?.tint ? { tint: c.tint, paint: c.paint } : {}), ...(c?.wheels === false ? { wheels: false } : {}), ...(c?.shift ? { shift: c.shift } : {}) }; else manifest.props[path.basename(rel, '.glb')] = { file: rel };
      console.log(`✓ ${path.basename(f)} → ${rel} (${kb(size)})`);
      manifest.credits.push({ asset: c?.title ? `${c.title} (${vid || 'prop'})` : path.basename(f), author: c?.author || '?', url: c?.url || '', license: c?.license || '?' });
    } catch (e) { console.warn(`✗ ${path.basename(f)}: ${e.message}`); }
  }
  if (only.length) return;
  for (const f of list(path.join(SRC, 'characters'), ['.fbx', '.glb'])) {
    const rel = `assets/characters/${path.basename(f).replace(/\.[^.]+$/, '').toLowerCase()}.glb`;
    try {
      const size = await optimize(f, path.join(ROOT, 'public', rel), { maxTex: 512, maxTris: 8000, simplifyError: 0.004 });
      manifest.characters.push({ file: rel });
      console.log(`✓ ${path.basename(f)} → ${rel} (${kb(size)})`);
      const c = credits(f);
      manifest.credits.push({ asset: c?.title || path.basename(f), author: c?.author || 'Adobe Mixamo', url: c?.url || 'https://www.mixamo.com', license: c?.license || 'Mixamo terms' });
    } catch (e) { console.warn(`✗ ${path.basename(f)}: ${e.message}`); }
  }
  for (const f of list(path.join(SRC, 'animations'), ['.fbx', '.glb'])) {
    const lower = path.basename(f).toLowerCase();
    const name = Object.entries(ANIM_KEYS).find(([, keys]) => keys.some(k => lower.includes(k)))?.[0] || lower.replace(/\.[^.]+$/, '');
    const rel = `assets/animations/${name}.glb`;
    try {
      const size = await optimize(f, path.join(ROOT, 'public', rel), { keepMeshes: false });
      manifest.animations.push({ name, file: rel });
      console.log(`✓ ${path.basename(f)} → ${rel} [${name}] (${kb(size)})`);
      const c = credits(f);
      if (c) manifest.credits.push({ asset: c.title || path.basename(f), author: c.author || '?', url: c.url || '', license: c.license || '?' });
    } catch (e) { console.warn(`✗ ${path.basename(f)}: ${e.message}`); }
  }

  for (const f of list(path.join(SRC, 'animals'), ['.glb'])) {
    const name = path.basename(f, '.glb').toLowerCase(), rel = `assets/animals/${name}.glb`;
    try {
      const size = await optimize(f, path.join(ROOT, 'public', rel), { maxTex: 256, clips: ['Walk', 'Idle', 'Eating', 'Death'] });
      manifest.animals[name] = { file: rel };
      console.log(`✓ ${path.basename(f)} → ${rel} (${kb(size)})`);
      const c = credits(f);
      manifest.credits.push({ asset: c?.title || path.basename(f), author: c?.author || '?', url: c?.url || '', license: c?.license || '?' });
    } catch (e) { console.warn(`✗ ${path.basename(f)}: ${e.message}`); }
  }

  for (const id of Object.keys(VEHICLE_KEYS)) if (!manifest.vehicles[id]) missing.push(`vehicle: ${id}`);
  if (!manifest.characters.length) missing.push('characters: none (procedural NPCs will be used)');
  for (const a of Object.keys(ANIM_KEYS)) if (!manifest.animations.find(x => x.name === a)) missing.push(`animation: ${a}`);
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`\nmanifest: public/assets/manifest.json`);
  if (missing.length) console.log(`still using placeholders for:\n  - ${missing.join('\n  - ')}`);
}

main().catch(e => { console.error(e); process.exit(1); });
