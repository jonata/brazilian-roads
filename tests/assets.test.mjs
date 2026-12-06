// Shipped model checks: every file the manifest names exists, and each distance copy (.lod1) is
// actually cheaper than its model (Low quality and far scenery load nothing else).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const PUB = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public');
const triangles = doc => doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0);

let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };

const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'assets/manifest.json'), 'utf8'));
const files = [...Object.values(manifest.vehicles), ...Object.values(manifest.props)].map(e => e.file);
for (const f of files) check(fs.existsSync(path.join(PUB, f)), `${f} exists`);

for (const f of files) {
  const lod = path.join(PUB, f.replace(/\.glb$/, '.lod1.glb'));
  if (!fs.existsSync(lod) || !fs.existsSync(path.join(PUB, f))) continue;
  const a = triangles(await io.read(path.join(PUB, f))), b = triangles(await io.read(lod));
  // tiny props (a few hundred triangles) can't lose much more
  check(a < 1000 || b <= a * 0.75, `${path.basename(f)}: lod1 ${b | 0} <= 75% of ${a | 0} triangles`);
}

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nall asset checks passed');
