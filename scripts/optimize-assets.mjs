#!/usr/bin/env node
// Asset pipeline: raw models in assets/ → optimized GLBs in public/assets/ + manifest.json.
//
//   assets/models/       vehicles and props (GLB/glTF/FBX). Vehicles are matched by file name
//                        (e.g. "fiat-uno.glb" → uno, "kombi_t2.fbx" → kombi).
//   assets/characters/   Mixamo base characters (FBX with skin)
//   assets/animations/   Mixamo animations exported "without skin" (FBX), named after the action
//                        (drunk_walk.fbx, walking.fbx, waving.fbx, dancing.fbx, juggling.fbx, ...)
//   <file>.credits.json  optional sidecar: { "author", "url", "license", "title" } — shown in the
//                        credits; vehicles may add "yaw" (degrees) when the model faces backwards
//
// FBX needs the FBX2glTF binary: `npm i -D fbx2gltf` (or put FBX2glTF on PATH).
// KTX2 textures need `toktx` (KTX-Software) on PATH; otherwise textures become resized WebP.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, resample, meshopt, simplify, textureCompress, center, quantize, flatten, join } from '@gltf-transform/functions';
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

// One draw call per material instead of one per part (a downloaded Hilux had 328): only wheel
// nodes keep their names, since the game hides its own wheels when it finds four named ones.
const WHEEL = /wheel|tire|tyre|roda|pneu/i;
const mergeParts = () => [doc => {
  const root = doc.getRoot();
  for (const n of root.listNodes()) if (!WHEEL.test(n.getName())) { n.setName(''); n.getMesh()?.setName(''); }
}, flatten(), join({ keepNamed: true })];

async function optimize(inFile, outFile, { maxTex = 1024, lod = false, keepMeshes = true, merge = false } = {}) {
  let src = inFile;
  if (/\.fbx$/i.test(inFile)) src = fbx2glb(inFile);
  const doc = await io.read(src);
  if (!keepMeshes) {
    // animation-only files: drop skin meshes, keep the skeleton and the clip
    for (const m of doc.getRoot().listMeshes()) m.dispose();
  }
  const tex = which('toktx') ? null : textureCompress({ targetFormat: 'webp', resize: [maxTex, maxTex] });
  await doc.transform(
    ...(merge ? mergeParts() : []),
    dedup(), prune(), weld(), resample(),
    ...(tex ? [tex] : []),
    quantize(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  );
  if (lod) {
    // a cheaper copy for far away / Low preset: fewer triangles, 512 px textures
    const lodDoc = await io.read(src);
    const lodTex = tex && textureCompress({ targetFormat: 'webp', resize: [maxTex / 2, maxTex / 2] });
    await lodDoc.transform(...(merge ? mergeParts() : []), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.35, error: 0.01 }), dedup(), prune(), ...(lodTex ? [lodTex] : []), quantize(), meshopt({ encoder: MeshoptEncoder }));
    await io.write(outFile.replace(/\.glb$/, '.lod1.glb'), lodDoc);
  }
  await io.write(outFile, doc);
  // KTX2 (ETC1S) when KTX-Software is installed: smallest GPU-friendly textures
  if (!tex) execFileSync('npx', ['--yes', '@gltf-transform/cli', 'etc1s', outFile, outFile], { stdio: 'inherit' });
  return fs.statSync(outFile).size;
}

async function main() {
  await MeshoptEncoder.ready;
  await MeshoptSimplifier.ready;
  await MeshoptDecoder.ready;
  for (const d of ['vehicles', 'props', 'characters', 'animations']) fs.mkdirSync(path.join(OUT, d), { recursive: true });
  const manifest = { vehicles: {}, props: {}, characters: [], animations: [], credits: [] };
  const missing = [];
  const kb = n => (n / 1024).toFixed(0) + ' KB';

  for (const f of list(path.join(SRC, 'models'), ['.glb', '.gltf', '.fbx'])) {
    const name = path.basename(f).toLowerCase();
    const vid = Object.entries(VEHICLE_KEYS).find(([, keys]) => keys.some(k => name.includes(k)))?.[0];
    const rel = `assets/${vid ? 'vehicles' : 'props'}/${vid || name.replace(/\.[^.]+$/, '')}.glb`;
    try {
      const size = await optimize(f, path.join(ROOT, 'public', rel), { lod: true, maxTex: 1024, merge: !!vid });
      const c = credits(f);
      // "yaw" in the sidecar turns a model that faces backwards (degrees, applied at load)
      if (vid) manifest.vehicles[vid] = { file: rel, ...(c?.yaw ? { yaw: c.yaw } : {}) }; else manifest.props[path.basename(rel, '.glb')] = { file: rel };
      console.log(`✓ ${path.basename(f)} → ${rel} (${kb(size)})`);
      manifest.credits.push({ asset: c?.title ? `${c.title} (${vid || 'prop'})` : path.basename(f), author: c?.author || '?', url: c?.url || '', license: c?.license || '?' });
    } catch (e) { console.warn(`✗ ${path.basename(f)}: ${e.message}`); }
  }
  for (const f of list(path.join(SRC, 'characters'), ['.fbx', '.glb'])) {
    const rel = `assets/characters/${path.basename(f).replace(/\.[^.]+$/, '').toLowerCase()}.glb`;
    try {
      const size = await optimize(f, path.join(ROOT, 'public', rel), { maxTex: 512 });
      manifest.characters.push({ file: rel });
      console.log(`✓ ${path.basename(f)} → ${rel} (${kb(size)})`);
      manifest.credits.push({ asset: path.basename(f), author: credits(f)?.author || 'Adobe Mixamo', url: 'https://www.mixamo.com', license: credits(f)?.license || 'Mixamo terms' });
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
