// The Amazon routes: forest close on both sides but never over the road, three cleared plots, and
// an invisible wall that holds a car where the first trunks stand, in the plots too.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Terrain, ROAD_HALF, mulberry32 } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { buildGroundColliders } from '../src/world/groundPhysics.js';
import { CarPhysics } from '../src/vehicle/carPhysics.js';
import { Glance } from '../src/vehicle/glance.js';
import { VEHICLES } from '../src/data/vehicles.js';
import { ROUTES } from '../src/data/routes.js';

const amazon = ROUTES.filter(r => r.forest);
assert.deepEqual(amazon.map(r => r.id).sort(), ['acre', 'br319', 'transamazonica']);
for (const route of amazon) for (const seed of [1, 7, 42, 90]) {
  const t = new Terrain(route, seed);
  let open = 0, last = { '-1': 0, 1: 0 };
  for (let z = t.start; z < t.end; z++) for (const side of [-1, 1]) {
    const e = t.forestEdge(side, z), s = t.edgeLength(side, z);
    assert.ok(e > ROAD_HALF + 5.5 && e < 50, `${route.id} z ${z}: edge at ${e.toFixed(1)}`);
    assert.ok(z === t.start || s > last[side], 'the leaves run backwards');
    last[side] = s;
    if (e > 25) open++;
  }
  assert.equal(t.clearings.length, 3);
  for (const c of t.clearings) {
    assert.ok(t.forestEdge(c.side, c.z) > 30 && t.forestEdge(-c.side, c.z) < 18, 'a plot is cut on one side only');
    assert.ok(c.z - c.len > 60 && c.z + c.len < t.length, 'a plot at the start or finish');
  }
  assert.ok(open > 90 && open < (t.end - t.start) * 0.3, `${open} m of cleared land`);
}

// straight into the trees at full throttle, along the edge and inside each plot
await R.init();
const route = ROUTES.find(r => r.id === 'transamazonica');
for (const dir of [-1, 1]) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 }), t = new Terrain(route, 3);
  planLayout(t, route, mulberry32(3));
  buildGroundColliders(world, R, t);
  for (const z0 of [150, 520, ...t.clearings.map(c => c.z)]) {
    const x = t.xAt(0, z0);
    const phys = new CarPhysics(world, R, VEHICLES.find(v => v.id === 'gol'), { x, y: t.height(x, z0), z: z0 }, t.heading(z0) + dir * 1.2), glance = new Glance(phys, t);
    let far = 0;
    for (let i = 0; i < 60 * 9; i++) {
      phys.input.throttle = 1;
      phys.step(1 / 60);
      glance.update(1 / 60, { infoOf: () => null });
      world.step();
      const q = phys.position(), u = t.toLocal(q.x, q.z).u, edge = t.forestEdge(Math.sign(u) || 1, q.z);
      far = Math.max(far, Math.abs(u) / edge);
      assert.ok(Math.abs(u) < edge + 3, `through the trees at z ${q.z.toFixed(0)}, u ${u.toFixed(1)}, edge ${edge.toFixed(1)}`);
    }
    assert.ok(far > 0.5, `z ${z0}: never got near the forest`);
    phys.dispose?.();
  }
}
assert.equal(new Terrain(ROUTES[0], 1).clearings, undefined);
console.log('all forest checks passed');
