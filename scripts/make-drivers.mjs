#!/usr/bin/env node
// Who sits in the cars. Dresses the game's own characters, sits them down with their hands on a
// steering wheel and freezes that into public/assets/characters/drivers.glb: vertex-coloured, no
// skeleton, no textures, about 2,500 triangles each. Every driver is two parts, `<name>` (origin at
// the hips, metres, facing +z) and `<name>_head` (placed at the neck, so the game can turn it).
//
//   npx vite --port 5177 &   CHROME=/path/to/chrome node scripts/make-drivers.mjs [url]
import { createRequire } from 'node:module';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, quantize, meshopt, compactPrimitive, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const OUT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public/assets/characters/drivers.glb');
const TRIS = { body: 1500, head: 1500 };

// picks: what the character code draws at random, in its order (0..1): base body (female, male),
// skin tone, hair colour, animation offset, hairstyle, beard (men, below 0.35)
const PEOPLE = {
  player: { wear: 'camisa10', picks: [0.9, 0.45, 0.1, 0, 0.1, 0.9] },
  ademir: { wear: 'polo', picks: [0.9, 0.05, 0.95, 0, 0.1, 0.1] },
  rafinha: { wear: 'regata', hat: ['cap', 0x17181c], picks: [0.9, 0.65, 0.1, 0, 0.1, 0.9] },
  cida: { wear: 'floral', picks: [0.1, 0.45, 0.45, 0, 0.5] },
  jorge: { wear: 'boteco', hat: ['straw'], picks: [0.9, 0.25, 0.3, 0, 0.1, 0.1] },
};

const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
page.on('pageerror', e => { console.error(e.message); process.exitCode = 1; });
await page.goto(process.argv[2] || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 120000 });
const parts = await page.evaluate(async people => {
  const { createCharacter } = await import('/src/world/characters.js'), { initCharacters } = await import('/src/assets.js');
  const { hatMesh } = await import('/src/world/kit.js'), THREE = await import('/node_modules/three/build/three.module.js');
  await initCharacters(window.__app.renderer);
  const V = THREE.Vector3, out = [];
  // a texture's pixels, to look colours up at a vertex
  const pixels = new Map();
  const texel = (tex, u, v) => {
    if (!pixels.has(tex)) {
      const img = tex.image, c = document.createElement('canvas');
      c.width = Math.min(1024, img.width); c.height = Math.min(1024, img.height);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(img, 0, 0, c.width, c.height);
      pixels.set(tex, { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data });
    }
    const p = pixels.get(tex), wrap = x => x - Math.floor(x);
    const x = Math.min(p.w - 1, Math.floor(wrap(u) * p.w)), y = Math.min(p.h - 1, Math.floor((tex.flipY ? 1 - wrap(v) : wrap(v)) * p.h)), i = (y * p.w + x) * 4;
    return new THREE.Color().setRGB(p.d[i] / 255, p.d[i + 1] / 255, p.d[i + 2] / 255, THREE.SRGBColorSpace);
  };
  for (const [name, who] of Object.entries(people)) {
    let n = 0;
    const c = createCharacter('driver', () => who.picks[Math.min(n++, who.picks.length - 1)], { wear: who.wear });
    if (who.hat) { const h = hatMesh(...who.hat); h.position.y = 0.066; c.head.add(h); }
    c.play('drive'); c.update(0.01);
    c.root.updateMatrixWorld(true);
    const at = b => c.root.worldToLocal(c.body.getObjectByName(b).getWorldPosition(new V()));
    const hips = at('pelvis'), hub = hips.clone().add(new V(0, 0.36, 0.43)), R = 0.175, tilt = 0.45;
    // hands at ten to two
    for (const l of c.limbs) c.reach(l, new V(l.side * R * 0.95, 0.06, -0.05).applyAxisAngle(new V(1, 0, 0), -tilt).add(hub).sub(new V(0, 0, 0.05)));
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(R, 0.014, 8, 28).rotateX(-tilt), new THREE.MeshStandardMaterial({ color: 0x0b0b0c }));
    wheel.position.copy(hub); c.root.add(wheel);
    const boss = new THREE.Mesh(new THREE.BoxGeometry(R * 1.9, 0.05, 0.025).rotateX(-tilt), wheel.material);
    boss.position.copy(hub); c.root.add(boss);
    c.root.updateMatrixWorld(true);
    const neck = at('neck_01');
    const sets = { body: { p: [], c: [] }, head: { p: [], c: [] } };
    c.root.traverse(o => {
      if (!o.isMesh || !o.visible) return;
      for (let q = o; q && q !== c.root; q = q.parent) if (!q.visible || q === c.chair) return;
      const g = o.geometry, P = g.attributes.position, uv = g.attributes.uv, vc = o.material.vertexColors && g.attributes.color, count = g.index ? g.index.count : P.count;
      const pos = [], col = [];
      for (let i = 0; i < P.count; i++) {
        const v = new V().fromBufferAttribute(P, i);
        if (o.isSkinnedMesh) o.applyBoneTransform(i, v);
        pos.push(c.root.worldToLocal(o.localToWorld(v)));
        const k = o.material.color.clone();
        if (vc) k.multiply(new THREE.Color(vc.getX(i), vc.getY(i), vc.getZ(i)));
        if (o.material.map && uv) k.multiply(texel(o.material.map, uv.getX(i), uv.getY(i)));
        col.push(k);
      }
      for (let i = 0; i < count; i += 3) {
        const t = [0, 1, 2].map(k => (g.index ? g.index.getX(i + k) : i + k)), mid = t.reduce((a, j) => a.add(pos[j]), new V()).divideScalar(3);
        if (mid.y < hips.y - 0.16) continue; // shins and feet are under the dashboard
        const head = mid.y > neck.y + 0.01 && Math.abs(mid.x) < 0.24 && Math.abs(mid.z - neck.z) < 0.3, s = head ? sets.head : sets.body, from = head ? neck : hips;
        for (const j of t) { s.p.push(...pos[j].clone().sub(from).toArray()); s.c.push(col[j].r, col[j].g, col[j].b); }
      }
    });
    out.push({ name, at: [0, 0, 0], ...sets.body, kind: 'body' }, { name: name + '_head', at: neck.sub(hips).toArray(), ...sets.head, kind: 'head' });
  }
  return out;
}, PEOPLE);
await browser.close();

await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene();
const mat = doc.createMaterial('driver').setRoughnessFactor(0.85).setMetallicFactor(0);
for (const part of parts) {
  const p = Float32Array.from(part.p), n = p.length / 3, key = i => `${Math.round(p[i * 3] * 2000)},${Math.round(p[i * 3 + 1] * 2000)},${Math.round(p[i * 3 + 2] * 2000)}`;
  // smooth normals: area-weighted over every triangle that meets at a point
  const acc = new Map();
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => p.slice((i + k) * 3, (i + k) * 3 + 3)), u = b.map((x, j) => x - a[j]), v = c.map((x, j) => x - a[j]);
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let k = 0; k < 3; k++) { const q = acc.get(key(i + k)) || [0, 0, 0]; f.forEach((x, j) => (q[j] += x)); acc.set(key(i + k), q); }
  }
  const nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const q = acc.get(key(i)), l = Math.hypot(...q) || 1; nor.set(q.map(x => x / l), i * 3); }
  const attr = (type, array) => doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', attr('VEC3', p)).setAttribute('NORMAL', attr('VEC3', nor)).setAttribute('COLOR_0', attr('VEC3', Float32Array.from(part.c)));
  scene.addChild(doc.createNode(part.name).setTranslation(part.at).setExtras({ at: part.at }).setMesh(doc.createMesh(part.name).addPrimitive(prim)));
}
await doc.transform(weld());
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const pos = prim.getAttribute('POSITION').getArray(), nor = prim.getAttribute('NORMAL').getArray(), col = prim.getAttribute('COLOR_0').getArray(), n = pos.length / 3, a = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) { a.set(nor.subarray(i * 3, i * 3 + 3), i * 6); a.set(col.subarray(i * 3, i * 3 + 3), i * 6 + 3); }
  const idx = new Uint32Array(prim.getIndices().getArray()), max = TRIS[mesh.getName().endsWith('_head') ? 'head' : 'body'] * 3;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, a, 6, [0.2, 0.2, 0.2, 1.2, 1.2, 1.2], null, max, 0.1, ['Permissive', 'Prune']);
  prim.getIndices().setArray(out);
  compactPrimitive(prim);
  console.log(`${mesh.getName()}: ${idx.length / 3} -> ${out.length / 3} triangles`);
}
await doc.transform(prune({ keepAttributes: true }), quantize(), meshopt({ encoder: MeshoptEncoder }));
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(OUT, doc);
console.log(OUT);
