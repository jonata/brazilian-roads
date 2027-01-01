// A flood lies level, covers the road in the middle and runs out on dry ground all round: no
// straight edge where its mesh ends, and no step in the road where the hollow begins.
import assert from 'node:assert/strict';
import { Terrain, mulberry32, ROAD_HALF } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { floodDepth, floodGeometry } from '../src/world/flood.js';
import { ROUTES } from '../src/data/routes.js';

let floods = 0;
for (const route of ROUTES) {
  const t = new Terrain(route, 7);
  planLayout(t, route, mulberry32(7));
  for (const seg of t.segments.filter(s => s.type === 'flood')) {
    floods++;
    const mid = (seg.z0 + seg.z1) / 2, name = `${route.id} at ${seg.z0} m`;
    for (const u of [-5, 0, 5]) assert.ok(floodDepth(t, seg, u, mid) > 0.1, `${name}: the road is under water at ${u}`);
    const g = floodGeometry(t, seg), d = g.attributes.depth.array, cols = 43, rows = d.length / cols;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (!j || !i || j === rows - 1 || i === cols - 1) assert.ok(d[j * cols + i] <= 0, `${name}: dry where the sheet ends (row ${j}, column ${i})`);
    const y = g.attributes.position.array; for (let i = 1; i < y.length; i += 3) assert.equal(y[i], y[1], `${name}: level`);
    for (let z = seg.z0 - 35; z < seg.z1 + 35; z += 0.5) {
      assert.ok(Math.abs(t.base(z + 0.5) - t.base(z)) < 0.12, `${name}: no ramp in the road at ${z}`);
      for (const s of [-1, 1]) assert.ok(Math.abs(t.heightLocal(s * (ROAD_HALF - 0.01), z) - t.heightLocal(s * (ROAD_HALF + 0.01), z)) < 0.2, `${name}: no wall beside the road at ${z}`);
    }
  }
}
assert.ok(floods >= 4);
console.log('flood ok', floods);
