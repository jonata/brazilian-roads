// Headless physics checks: acceleration, top speed, pothole impact sensing.
import R from '@dimforge/rapier3d-compat';
import { Terrain } from '../src/world/terrain.js';
import { CarPhysics, groups, GROUP_GROUND } from '../src/vehicle/carPhysics.js';
import { VEHICLES } from '../src/data/vehicles.js';
import { buildGroundColliders } from '../src/world/groundPhysics.js';

await R.init();
const route = { length: 600 };
function run(vid, { pothole = false, steps = 600, throttle = 1 } = {}) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  const t = new Terrain(route, 3);
  if (pothole) t.addFeature({ type: 'pothole', z: 120, u: 2.2, r: 1.0, depth: 0.25 });
  buildGroundColliders(world, R, t, -60, 400);
  const def = VEHICLES.find(v => v.id === vid);
  const car = new CarPhysics(world, R, def, { x: t.cx(0) + 2.2, y: t.height(t.cx(0) + 2.2, 0), z: 0 }, t.heading(0));
  let hits = [], t100 = null, maxSpeed = 0, minY = 1e9;
  for (let i = 0; i < steps; i++) {
    const p = car.position();
    const u = p.x - t.cx(p.z);
    car.input.throttle = throttle;
    car.input.steer = Math.max(-1, Math.min(1, (u - 2.2) * 0.5 + (car.body.linvel().x - (t.cx(p.z + 1) - t.cx(p.z)) * car.speed) * 0.1));
    const h = car.step(1 / 60);
    world.step();
    hits.push(...h.map(x => ({ ...x, z: p.z.toFixed(1) })));
    if (t100 === null && car.speed > 27.7) t100 = (i / 60).toFixed(1);
    maxSpeed = Math.max(maxSpeed, car.speed);
    minY = Math.min(minY, p.y - t.height(p.x, p.z));
  }
  const p = car.position();
  return { vid, t100, top: (maxSpeed * 3.6).toFixed(0), z: p.z.toFixed(0), u: (p.x - t.cx(p.z)).toFixed(2), ride: minY.toFixed(2),
    hits: hits.filter(h => h.compVel > 1.5).slice(0, 6).map(h => `${h.z}:${h.compVel.toFixed(1)}${h.bottomed ? '!' : ''}`).join(' ') };
}
for (const v of ['uno', 'fusca', 'golrebaixado', 'hilux', 'cg160']) console.log(run(v));
console.log('pothole', run('gol', { pothole: true, steps: 400 }));
console.log('pothole slow', run('gol', { pothole: true, steps: 900, throttle: 0.35 }));
