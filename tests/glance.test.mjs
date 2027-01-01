// Nothing stops a car: whatever it runs into, at any speed and off-centre or not, it goes on beside
// it pointing down the road; and it cannot be driven into the edge of the world and stay there.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Terrain, mulberry32 } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { CarPhysics, groups, GROUP_OBSTACLE, GROUP_DEBRIS } from '../src/vehicle/carPhysics.js';
import { Glance, GROUP_PROBE, wayRound, edge } from '../src/vehicle/glance.js';
import { buildGroundColliders } from '../src/world/groundPhysics.js';
import { VEHICLES } from '../src/data/vehicles.js';
import { ROUTES } from '../src/data/routes.js';

await R.init();
const rot = yaw => ({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) });
const yawOf = r => Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x));

// name, category, half extents, u of the centre, yaw against the road
const THINGS = [
  ['cow', 'animal', [0.45, 0.6, 0.95], -2.2, 1.3], ['dog', 'animal', [0.35, 0.2, 0.2], -2.0, 0], ['cart', 'animal', [0.8, 0.8, 2.3], -3, 0],
  ['tree', 'hard', [3.5, 0.45, 0.45], -2.5, 0.2], ['truck', 'hard', [1.3, 1.3, 5], -4.2, -0.25], ['barrier', 'hard', [1, 0.6, 0.1], -2.2, 0], ['stall', 'stall', [0.8, 0.6, 0.4], -5.6, 0],
];

function drive({ route, vehicle, at = 120, u = -2.2, speed, thing, seconds = 6, steer = () => 0, plan = false }) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 }), t = new Terrain(route, 3);
  if (plan) planLayout(t, route, mulberry32(5));
  buildGroundColliders(world, R, t, at - 60, at + 340);
  const info = new Map(), knocks = [];
  let box = null;
  if (thing) {
    const [, cat, [hx, hy, hz], tu, yaw] = thing, z = at + 30;
    const c = world.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(t.xAt(tu, z), t.heightLocal(tu, z) + hy, z).setRotation(rot(t.heading(z) + yaw)).setCollisionGroups(groups(GROUP_OBSTACLE, GROUP_DEBRIS | GROUP_PROBE)));
    info.set(c.handle, { cat });
    box = z + Math.max(hx, hz);
  }
  const h = t.heading(at), car = new CarPhysics(world, R, VEHICLES.find(v => v.id === vehicle), { x: t.xAt(u, at), y: t.heightLocal(u, at), z: at }, h), g = new Glance(car, t);
  car.body.setLinvel({ x: Math.sin(h) * speed, y: 0, z: Math.cos(h) * speed }, true);
  let slowest = Infinity, creeping = 0, longest = 0, rescues = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const l = g.local();
    if (l.z > at + 280) break;
    car.input.throttle = 1;
    car.input.steer = steer(l, t, car);
    car.step(1 / 60);
    g.update(1 / 60, { infoOf: k => info.get(k), onKnock: (...a) => knocks.push(a) });
    if (g.isStuck(1 / 60)) { g.rescue(); rescues++; }
    world.step();
    if (i > 30) slowest = Math.min(slowest, car.speed);
    creeping = i > 30 && car.speed < 1.5 ? creeping + 1 / 60 : 0; longest = Math.max(longest, creeping);
  }
  const l = g.local(), off = yawOf(car.body.rotation()) - t.heading(l.z);
  return { z: l.z, u: l.u, off: Math.atan2(Math.sin(off), Math.cos(off)), slowest, longest, rescues, knocks, box, t };
}
// a driver who holds the lane and never looks
const blind = (l, t, car) => { const yaw = yawOf(car.body.rotation()), d = yaw - Math.atan2(t.xAt(-2.2, l.z + 9) - t.xAt(l.u, l.z), 9); return Math.max(-1, Math.min(1, Math.atan2(Math.sin(d), Math.cos(d)) * 2)); };

const straight = { length: 600, curves: 0, hilly: 0.2, wear: 0 };
const only = process.argv[2]; // one part of it: 'things' or a route's id
if (!only || only === 'things') for (const thing of THINGS) for (const vehicle of ['uno', 'hilux', 'cg160']) for (const speed of [0, 6, 14, 28]) {
  const r = drive({ route: straight, vehicle, speed, thing, steer: blind, seconds: speed ? 7 : 10 }), name = `${vehicle} into a ${thing[0]} at ${speed} m/s`;
  assert.ok(r.z > r.box + 3, `${name}: got past it (${r.z.toFixed(1)} of ${r.box})`);
  assert.equal(r.rescues, 0, `${name}: without being rescued`);
  if (speed) assert.ok(r.slowest > Math.min(4, speed * 0.55), `${name}: kept rolling (${r.slowest.toFixed(1)})`);
  assert.ok(Math.abs(r.off) < 0.6, `${name}: still points down the road (${r.off.toFixed(2)})`);
  assert.ok(r.knocks.length <= 2, `${name}: one knock, not a drum roll (${r.knocks.length})`);
}
// it is felt: a cow in the lane is a knock
assert.equal(drive({ route: straight, vehicle: 'gol', speed: 14, thing: THINGS[0], steer: blind }).knocks.length, 1);

// the shorter way round, never off the drivable ground
const t0 = new Terrain(straight, 1);
assert.ok(wayRound(t0, -2, 0.8, -3, -1, 50) > -1 || wayRound(t0, -2, 0.8, -3, -1, 50) < -3);
assert.ok(wayRound(t0, -2.5, 0.8, -3, -1, 50) < -3, 'the nearer side');
const serra = ROUTES.find(r => r.mountain), ts = new Terrain(serra, 3);
assert.ok(wayRound(ts, -5, 0.8, -7.5, -4, 200) > -4, 'not over the rail');
assert.equal(wayRound(ts, 0, 0.8, -7, 7, 200), null, 'no way round: straight on');

// full lock towards either edge on every kind of route: turned back, never parked there
for (const id of ['serra', 'carnaval', 'acre', 'xiquexique', 'taubate', 'rio'].filter(r => !only || r === only)) for (const side of [-1, 1]) for (const vehicle of ['uno', 'cg160']) {
  const route = ROUTES.find(r => r.id === id);
  let worst = -Infinity;
  const r = drive({ route, vehicle, speed: 12, seconds: 14, plan: true, steer: (l, t) => { worst = Math.max(worst, Math.abs(l.u) - (t.creeks ? 25.5 : edge(t, Math.sign(l.u) || 1, l.z).u)); return -side * 0.6; } });
  if (process.env.LOG) { console.log(id, side, vehicle, 'z', r.z.toFixed(0), 'u', r.u.toFixed(1), 'creep', r.longest.toFixed(2), 'rescues', r.rescues, 'out', worst.toFixed(2)); continue; }
  assert.equal(r.rescues, 0, `${vehicle} on ${id}: no rescue needed`);
  assert.ok(r.longest < 2, `${vehicle} on ${id}, steering ${side > 0 ? 'left' : 'right'}: never stuck for long (${r.longest.toFixed(1)} s)`);
  assert.ok(worst < 1.2, `${vehicle} on ${id}: stays inside the edge (${worst.toFixed(2)})`);
  // (a motorbike on open ground just rides in circles: it never met the edge)
  if (worst > -3) assert.ok(r.z > 125, `${vehicle} on ${id}: gets on (${r.z.toFixed(0)})`);
}
console.log('glance ok');
