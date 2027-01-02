// House plots and road repairs: the ground under every house is level in the mesh the player sees,
// the road itself is untouched by the plots, and no repair patch covers an open hole.
import assert from 'node:assert/strict';
import { Terrain, mulberry32, ROAD_HALF } from '../src/world/terrain.js';
import { planLayout, clearOfFish } from '../src/world/layout.js';
import { sampleGrid, terrainColumns } from '../src/world/groundPhysics.js';
import { ROUTES } from '../src/data/routes.js';

const cols = terrainColumns();
let houses = 0, worst = 0;
for (const route of ROUTES) for (const seed of [1, 7, 42]) {
  const t = new Terrain(route, seed);
  planLayout(t, route, mulberry32(seed));
  for (const h of t.houses) {
    houses++;
    assert.ok(h.pad.u0 > ROAD_HALF + 2, `${route.id}: plot reaches the ditch`);
    // the terrain mesh's own rows (2.5 m apart, from start - 100) and columns across the house body
    const z0 = t.start - 100 + Math.floor((h.z - 5 - t.start + 100) / 2.5) * 2.5;
    const g = sampleGrid(t, z0, z0 + 12.5, 2.5, cols);
    for (let i = 0; i < g.pos.length / 3; i++) {
      const u = cols[i % cols.length], z = g.pos[i * 3 + 2];
      if (u * h.side >= h.pad.u0 && u * h.side <= h.pad.u1 && Math.abs(z - h.z) <= 4.6) worst = Math.max(worst, Math.abs(g.pos[i * 3 + 1] - h.y));
    }
  }
  const pads = t.pads;
  for (let z = 0; z < t.length; z += 7) for (const u of [-6, -2, 0, 3, 6]) {
    const a = t.heightLocal(u, z); t.pads = []; assert.equal(a, t.heightLocal(u, z)); t.pads = pads;
  }
  for (const d of t.decals) if (d.kind === 'patch') for (const f of t.features) if (f.type === 'pothole') assert.ok(Math.hypot(f.u - d.u, f.z - d.z) > f.r, `${route.id}: patch over a hole`);
}
assert.ok(houses > 100, `only ${houses} houses`);
// the pavement goes 0.35 m into the ground and stands 0.16 m above it
assert.ok(worst < 0.1, `ground under a house is off by ${worst.toFixed(2)} m`);
// distance markers and route signs keep clear of the sign that stands by a fishing pothole
let moved = 0;
for (const route of ROUTES.filter(r => r.mix.pothole_fish)) for (let seed = 1; seed <= 20; seed++) {
  const t = new Terrain(route, seed); planLayout(t, route, mulberry32(seed));
  const fish = t.features.filter(f => f.kind === 'pothole_fish');
  for (let z = 200; z < t.length; z += 200) for (const side of [-1, 1]) {
    const at = clearOfFish(t, z, side);
    if (at !== z) moved++;
    assert.ok(at - z <= 84 && !fish.some(f => (f.u >= 0 ? 1 : -1) === side && Math.abs(f.z - at) < 9), `${route.id} seed ${seed}: two signs at ${z}`);
  }
}
assert.ok(moved > 10, `only ${moved} signs had to move: the rule is not at work`);
console.log(`all layout checks passed (${houses} houses, worst ${worst.toFixed(3)} m)`);
