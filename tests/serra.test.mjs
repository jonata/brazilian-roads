// The mountain road: it winds, it goes down, rock on one side and a drop on the other, the guard
// rail stands over every drop, and nothing of the mountain reaches into the lanes.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Terrain, ROAD_HALF, RAIL, ROCK } from '../src/world/terrain.js';
import { ROUTES } from '../src/data/routes.js';
import { mulberry32 } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { buildGroundColliders } from '../src/world/groundPhysics.js';
import { CarPhysics } from '../src/vehicle/carPhysics.js';
import { Glance } from '../src/vehicle/glance.js';
import { AIDriver } from '../src/vehicle/ai.js';
import { VEHICLES, AI_DRIVERS } from '../src/data/vehicles.js';

const route = ROUTES.find(r => r.id === 'serra');
for (const seed of [1, 7, 42, 90]) {
  const t = new Terrain(route, seed);
  let turns = 0, tight = Infinity, drops = 0;
  for (let z = 1; z < t.length; z++) {
    if (t.tab(t.wTab, z - 1) * t.tab(t.wTab, z) < 0) turns++;
    const ds = t.arc(z + 1) - t.arc(z - 1), dh = Math.abs(t.heading(z + 1) - t.heading(z - 1));
    if (dh > 1e-4) tight = Math.min(tight, ds / dh);
    assert.ok(Math.abs(t.heading(z)) < 1.05, 'turned too far for a road that is a function of z');
    const m = t.cliff(1, z);
    assert.equal(m, -t.cliff(-1, z) || 0);
    const edge = t.heightLocal(ROAD_HALF, z);
    if (Math.abs(m) > 0.9) {
      const s = Math.sign(m);
      assert.ok(t.heightLocal(s * (ROAD_HALF + ROCK + 7), z) > edge + 4, `z ${z}: no wall`);
      assert.ok(t.heightLocal(-s * 22, z) < edge - 10, `z ${z}: no drop`);
      drops++;
    }
    // level ground from the asphalt to the rail and to the foot of the rock
    for (const s of [-1, 1]) for (const d of [0.5, 1.2, RAIL]) assert.ok(Math.abs(t.heightLocal(s * (ROAD_HALF + d), z) - edge) < 0.6, `z ${z}: the mountain is on the verge`);
  }
  assert.ok(turns >= 8, `only ${turns} bends`);
  assert.ok(tight > 15 && tight < 32, `tightest bend ${tight.toFixed(0)} m`);
  assert.ok(drops > t.length * 0.6);
  assert.ok(t.base(0) - t.base(t.length) > 90, 'not much of a descent');
}
// other routes have no mountain
assert.equal(new Terrain(ROUTES[0], 1).cliff(1, 100), 0);

// driven for real: the fastest and the slowest rival get down inside the time limit without being
// put back on the road, and a car that never steers is held by the rail and the rock
await R.init();
const byNerve = [...AI_DRIVERS].sort((a, b) => a.aggression - b.aggression);
for (const p of [byNerve[0], byNerve.at(-1), null]) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 }), t = new Terrain(route, 3), rnd = mulberry32(3);
  planLayout(t, route, rnd);
  buildGroundColliders(world, R, t);
  const def = VEHICLES.find(v => v.id === (p?.vehicle || 'gol')), x = t.xAt(-2.2, 5);
  const phys = new CarPhysics(world, R, def, { x, y: t.height(x, 5), z: 5 }, t.heading(5)), glance = new Glance(phys, t);
  const car = { phys, def, get z() { return phys.position().z; }, get u() { const q = phys.position(); return t.toLocal(q.x, q.z).u; }, get speed() { return phys.speed; } };
  const game = { terrain: t, vehicles: [car], obstacles: { stopRequest: () => null, entities: [] }, time: 0, env: { grip: 1 } };
  const ai = p && new AIDriver(p, rnd), reset = phys.reset.bind(phys);
  let resets = 0;
  phys.reset = (...a) => { resets++; reset(...a); };
  for (; game.time < (p ? route.timeLimit : 40) && car.z < t.length; game.time += 1 / 60) {
    if (ai) ai.drive(car, 1 / 60, game); else phys.input.throttle = 1;
    phys.step(1 / 60);
    glance.update(1 / 60, { infoOf: () => null });
    world.step();
    const q = phys.position();
    assert.ok(Math.abs(car.u) < ROAD_HALF + ROCK && q.y > t.height(q.x, q.z) - 0.5, `${p?.name || 'no steering'} left the road at z ${q.z.toFixed(0)}`);
  }
  if (p) assert.ok(car.z >= t.length && resets === 0, `${p.name}: z ${car.z.toFixed(0)}, ${resets} resets`);
}
console.log('all mountain road checks passed');
