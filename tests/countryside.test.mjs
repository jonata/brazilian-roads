// The farmland beside the road: nothing grows on a house plot or in a pond, ponds hold their water,
// the hills join the drivable terrain, and the road never gets a crop, a fence or a bank.
import assert from 'node:assert/strict';
import { Terrain, WORLD_HALF, ROAD_HALF, mulberry32 } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { FAR, FENCE, FIELD, cropAt, farHeight, fenced, groundTone, plotAt, pondSheet } from '../src/world/farmland.js';
import { ROUTES } from '../src/data/routes.js';

let ponds = 0, gates = 0;
const kinds = new Set();
for (const route of ROUTES) for (const seed of [1, 7, 42, 90]) {
  const t = new Terrain(route, seed);
  planLayout(t, route, mulberry32(seed));
  if (!['farm', 'town'].includes(route.theme.roadside)) { assert.equal(t.farm, null); assert.equal(cropAt(t, 30, 100), null); continue; }
  assert.ok(FENCE > ROAD_HALF + 5 && FIELD > FENCE);
  for (const side of [-1, 1]) {
    const row = t.farm.plots.filter(p => p.side === side);
    row.forEach((p, i) => { kinds.add(p.kind); if (i) { assert.equal(p.z0, row[i - 1].z1, 'a gap between plots'); assert.notEqual(p.kind, row[i - 1].kind, `${route.id}: the same crop twice in a row`); } });
    assert.ok(row[0].z0 <= t.start - 100 && row.at(-1).z1 >= t.end + 100);
    for (let z = t.start; z < t.end; z += 9) {
      assert.ok(plotAt(t, side, z));
      for (const u of [0, 5, 9, FENCE]) assert.equal(cropAt(t, side * u, z), null, 'a crop on the road or its verge');
      // the far hills carry on from the edge, without a cliff
      assert.ok(Math.abs(farHeight(t, side * (WORLD_HALF + 0.01), z) - t.heightLocal(side * WORLD_HALF, z)) < 0.1);
      for (let u = WORLD_HALF; u < FAR; u += 5) assert.ok(Math.abs(farHeight(t, side * (u + 5), z) - farHeight(t, side * u, z)) < 5.5, `${route.id}: a cliff at u ${side * u}, z ${z}`);
      for (const u of [8, 20, 60, 120, 300]) { const g = groundTone(t, side * u, z); assert.ok(g.color.every(c => c > 0.2 && c < 1.6) && g.bare >= 0 && g.bare <= 1); }
    }
  }
  for (const h of t.houses) assert.ok(!fenced(t, h.side, h.z), 'a fence across a front door');
  for (const p of t.farm.ponds) {
    ponds++;
    for (const h of t.houses) assert.ok(h.side !== p.side || h.pad.z1 < p.z0 || h.pad.z0 > p.z1 || h.pad.u0 > p.u1 || h.pad.u1 < p.u0, 'a house in the pond');
    // under water in the middle, dry land all the way round the sheet of water
    const u = (p.u0 + p.u1) / 2, z = (p.z0 + p.z1) / 2, dry = (a, b) => assert.ok(t.heightLocal(p.side * a, b) > p.water, `${route.id}: the pond runs out at ${a}, ${b}`);
    assert.ok(t.heightLocal(p.side * u, z) < p.water - 0.3);
    const [a0, a1, b0, b1] = pondSheet(p);
    for (let b = b0; b <= b1; b += 1) { dry(a0, b); dry(a1, b); }
    for (let a = a0; a <= a1; a += 1) { dry(a, b0); dry(a, b1); }
  }
  for (const g of t.farm.gates) { gates++; assert.ok(!fenced(t, g.side, g.z)); assert.equal(plotAt(t, g.side, g.z).kind, 'pasture'); }
}
assert.equal(kinds.size, 7, 'a crop is never planted');
assert.ok(ponds > 5 && gates > 5);
console.log(`all countryside checks passed (${ponds} ponds, ${gates} gates)`);
