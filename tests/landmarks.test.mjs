// Things that stand on the ground do so: the basilica's hill grows out of the terrain, Serra's
// rock has its foot buried and no overhangs. And the shipped models carry no leftovers.
import assert from 'node:assert/strict';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Terrain, WORLD_HALF } from '../src/world/terrain.js';
import { ROUTES } from '../src/data/routes.js';
import { basilicaSite, hillHeight } from '../src/world/basilica.js';
import { relief } from '../src/world/serra.js';

const route = ROUTES.find(r => r.landmark === 'basilica');
for (const seed of [1, 7, 42, 90]) {
  const t = new Terrain(route, seed), site = basilicaSite(t);
  for (let z = site.z - 180; z <= site.z + 180; z += 5) assert.ok(Math.abs(hillHeight(t, WORLD_HALF, z) - t.heightLocal(WORLD_HALF, z)) < 0.01, 'the hill does not meet the terrain');
  // level under the church, whose terrace reaches 17 m down from its floor; its corners too
  for (let a = 0; a < 6.28; a += 0.2) for (const r of [0, 30, 60, 89]) {
    const h = hillHeight(t, site.u + Math.cos(a) * r, site.z + Math.sin(a) * r);
    assert.ok(h > site.y - 14 && h < site.y + 1, `ground ${(h - site.y).toFixed(1)} m off the terrace`);
  }
}

// the lava flows step back as they rise: hardly anything leans out over what is below it
let over = 0, n = 0;
for (let s = 0; s < 400; s += 0.7) for (let y = 0; y < 11; y += 0.5) { n++; if (relief(s, y + 0.5) - relief(s, y) > 0.6) over++; }
assert.ok(over / n < 0.02, `${((over / n) * 100).toFixed(1)}% of the rock overhangs`);

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of ['gol', 'gol.lod1', 'golrebaixado', 'golrebaixado.lod1']) {
  const doc = await io.read(`public/assets/vehicles/${f}.glb`);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const c = p.getAttribute('COLOR_0'), v = [];
    if (c) for (let i = 0; i < c.getCount(); i++) { c.getElement(i, v); assert.ok(v[2] - v[0] < 0.2, `${f}: the cyan strip is back`); }
  }
}
console.log('all landmark checks passed');
