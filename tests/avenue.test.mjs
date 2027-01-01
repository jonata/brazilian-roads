// The city avenue: unbroken fronts that never reach the sidewalk, level ground, bridges and road
// signs clear of the street lamps, and a wall that keeps cars off the buildings.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Terrain, ROAD_HALF, mulberry32 } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { buildGroundColliders } from '../src/world/groundPhysics.js';
import { planAvenue, avenueLamps, FACADE, WALK, KERB } from '../src/world/avenuePlan.js';
import { CarPhysics } from '../src/vehicle/carPhysics.js';
import { Glance } from '../src/vehicle/glance.js';
import { VEHICLES } from '../src/data/vehicles.js';
import { ROUTES } from '../src/data/routes.js';

const route = ROUTES.find(r => r.avenue);
assert.equal(route.id, 'rio');
for (const seed of [1, 7, 42]) {
  const t = new Terrain(route, seed), { blocks, back, bridges, gantries } = planAvenue(t), lamps = avenueLamps(t);
  assert.ok(FACADE > WALK + 2 && KERB > ROAD_HALF);
  for (const side of [-1, 1]) {
    const row = blocks.filter(b => b.side === side);
    let built = 0;
    row.forEach((b, i) => {
      const gap = i ? b.z0 - row[i - 1].z1 : 0;
      assert.ok(gap > -1e-6 && gap < 9, `gap of ${gap.toFixed(1)} m`);
      built += b.z1 - b.z0;
      // on a bend the straight front must not cut across the sidewalk
      for (const k of [0.25, 0.5, 0.75]) {
        const z = b.z0 + (b.z1 - b.z0) * k, x = t.xAt(side * FACADE, b.z0) * (1 - k) + t.xAt(side * FACADE, b.z1) * k;
        assert.ok(Math.abs(t.toLocal(x, z).u) > WALK + 1.5, `front over the sidewalk at z ${z.toFixed(0)}`);
      }
    });
    assert.ok(row[0].z0 < t.start && row.at(-1).z1 > t.end, 'the avenue ends before the road does');
    assert.ok(built / (row.at(-1).z1 - row[0].z0) > 0.85, 'more gaps than houses');
  }
  assert.ok(back.every(b => b.u > FACADE + 11), 'the second row stands inside the first');
  assert.ok(new Set(blocks.map(b => b.floors)).size > 5, 'every building is the same height');
  for (const z of [...bridges, ...gantries]) {
    assert.ok(z > 30 && z < t.length - 30);
    assert.ok(lamps.every(l => Math.abs(l.z - z) > 8), `a lamp stands in the footbridge at ${z}`);
  }
  assert.equal(new Set([...bridges, ...gantries]).size, 5);
  for (let z = 0; z < t.length; z += 7) for (const u of [8, 10, 13]) assert.ok(Math.abs(t.heightLocal(u, z) - t.base(z) - 0.18) < 0.01);
}

// up the kerb and into the shops at full throttle: the car climbs the sidewalk and stops there
await R.init();
for (const dir of [-1, 1]) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 }), t = new Terrain(route, 3);
  planLayout(t, route, mulberry32(3));
  assert.equal(t.houses.length, 0, 'farmhouses on the avenue');
  buildGroundColliders(world, R, t);
  for (const z0 of [200, 640]) {
    const x = t.xAt(0, z0), phys = new CarPhysics(world, R, VEHICLES.find(v => v.id === 'gol'), { x, y: t.height(x, z0), z: z0 }, t.heading(z0) + dir * 0.9), glance = new Glance(phys, t);
    let far = 0;
    for (let i = 0; i < 60 * 8; i++) {
      phys.input.throttle = 1; phys.step(1 / 60); glance.update(1 / 60, { infoOf: () => null }); world.step();
      const q = phys.position(); far = Math.max(far, Math.abs(t.toLocal(q.x, q.z).u));
    }
    assert.ok(far > KERB + 0.5, `the kerb stopped the car at ${far.toFixed(1)}`);
    assert.ok(far < FACADE - 1, `into the shop: ${far.toFixed(1)}`);
  }
}
console.log('all avenue checks passed');
