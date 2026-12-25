// Clothes cut from the shipped bodies: hems where the pattern puts them, no skin through the cloth,
// valid bone weights and texture coordinates, and a triangle count phones can draw.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { weld, cutGarment, visibleSkin, covers, ROWS } from '../src/world/tailor.js';
import { OUTFITS, ROLE_OUTFITS } from '../src/world/wardrobe.js';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const PUB = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public');
let fail = 0;
const check = (ok, msg) => { if (!ok || process.env.VERBOSE) console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };

for (const [role, list] of Object.entries(ROLE_OUTFITS)) for (const n of list) check(OUTFITS[n], `${role}: outfit ${n} exists`);

async function load(file) {
  const doc = await io.read(path.join(PUB, file)), root = doc.getRoot();
  const node = root.listNodes().find(n => n.getSkin() && n.getMesh().listPrimitives()[0].getAttribute('POSITION').getCount() > 3000);
  const prim = node.getMesh().listPrimitives()[0], skin = node.getSkin(), P = prim.getAttribute('POSITION'), n = P.getCount();
  const raw = []; let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { const p = P.getElement(i, []); raw.push(p); lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  const H = hi - lo, unit = p => [p[0] / H, (p[1] - lo) / H, p[2] / H], S = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
  const names = skin.listJoints().map(j => j.getName()), ibm = skin.getInverseBindMatrices();
  const joint = name => { // joint origin = -R^T t of the inverse bind matrix (uniform scale)
    const m = ibm.getElement(names.indexOf(name), []), s = m[0] ** 2 + m[1] ** 2 + m[2] ** 2;
    return unit([0, 1, 2].map(k => -(m[k * 4] * m[12] + m[k * 4 + 1] * m[13] + m[k * 4 + 2] * m[14]) / s));
  };
  const index = Array.from(prim.getIndices().getArray()), sh = joint('upperarm_l');
  const joints = { shoulderX: sh[0], armY: sh[1], armZ: sh[2], elbowX: joint('lowerarm_l')[0], wristX: joint('hand_l')[0], hipX: joint('thigh_l')[0], kneeY: joint('calf_l')[1], pelvis: names.indexOf('pelvis'), thighs: ['thigh_l', 'thigh_r'].map(x => names.indexOf(x)) };
  return { index, bones: names.length, body: weld(raw.flatMap(unit), raw.flatMap((_, i) => S.getElement(i, [])), raw.flatMap((_, i) => W.getElement(i, [])), index, joints) };
}

const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'assets/manifest.json'), 'utf8'));
let most = 0, slowest = 0;
for (const { file } of manifest.characters) {
  const { body, index, bones } = await load(file), who = path.basename(file, '.glb');
  check(body.joints.shoulderX > 0.05 && body.joints.wristX > body.joints.elbowX, `${who}: joints found`);
  for (const [name, { cut }] of Object.entries(OUTFITS)) {
    const t0 = performance.now(), parts = cut.map(g => cutGarment(body, g)), skin = visibleSkin(body, index, cut);
    slowest = Math.max(slowest, performance.now() - t0);
    const id = `${who} ${name}`;
    const tris = skin.length / 3 + parts.reduce((n, p) => n + p.index.length / 3, 0);
    most = Math.max(most, tris);
    check(skin.length < index.length * 0.85, `${id}: covered skin is dropped`);
    parts.forEach((p, k) => {
      const g = cut[k], what = `${id} ${g.kind || g.row || 'top'}`, n = p.position.length / 3;
      check(n > 100 && p.position.every(Number.isFinite) && p.normal.every(Number.isFinite), `${what}: finite geometry (${n} vertices)`);
      check(p.index.every(i => i < n), `${what}: indices in range`);
      let bad = 0; for (let i = 0; i < n; i++) { const s = p.skinWeight.slice(i * 4, i * 4 + 4).reduce((a, b) => a + b, 0); if (Math.abs(s - 1) > 0.02) bad++; }
      check(!bad && p.skinIndex.every(i => i >= 0 && i < bones), `${what}: bone weights add up (${bad} off)`);
      const row = ROWS[g.kind === 'trousers' ? 'legs' : g.kind ? 'shoes' : g.row || 'torso'], ys = p.uv.filter((_, i) => i % 2).map(v => 1 - v);
      const span = g.kind || g.row ? row : [ROWS.torso[0], ROWS.sleeves[1]];
      check(ys.every(v => v >= span[0] - 1e-3 && v <= span[1] + 1e-3), `${what}: print stays in its own rows`);
      let low = Infinity, high = -Infinity, far = 0;
      for (let i = 0; i < n; i++) { low = Math.min(low, p.position[i * 3 + 1]); high = Math.max(high, p.position[i * 3 + 1]); far = Math.max(far, Math.abs(p.position[i * 3])); }
      // a top closes all the way round at the hips, however wide they are
      if (!g.kind) {
        const open = body.verts.filter(v => v.p[1] > g.hem + 0.005 && v.p[1] < 0.64 && !covers(body, g, v.p)).length;
        check(!open, `${what}: no gap at the waist or hips (${open} points bare)`);
      }
      if (g.hem) check(Math.abs(low - g.hem) < 0.03, `${what}: hem at ${low.toFixed(3)}, cut at ${g.hem}`);
      if (g.waist) check(Math.abs(high - g.waist) < 0.02, `${what}: waist at ${high.toFixed(3)}, cut at ${g.waist}`);
      if (g.sleeve) check(Math.abs(far - g.sleeve) < 0.02, `${what}: sleeve ends at ${far.toFixed(3)}, cut at ${g.sleeve}`);
    });
  }
}
check(most < 14000, `heaviest dressed body: ${most | 0} triangles`);
if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log(`clothes: ${Object.keys(OUTFITS).length} outfits on ${manifest.characters.length} bodies ok, heaviest ${most | 0} triangles, slowest cut ${slowest | 0} ms`);
