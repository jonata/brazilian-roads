// The backlands: creeks leave the road and its shoulder whole and miss every house, the bridges
// have rails that stop a car, reservoirs are level, fences keep off creeks and yards, and the land
// carries on to the horizon without a cliff.
import assert from 'node:assert/strict';
import RAPIER from '@dimforge/rapier3d-compat';
import { Terrain, ROAD_HALF, WORLD_HALF, mulberry32 } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { buildGroundColliders } from '../src/world/groundPhysics.js';
import { FAR, LINE, PARAPET, fencedAt, openAt, outback, soilTone } from '../src/world/caatinga.js';
import { ROUTES } from '../src/data/routes.js';

let creeks = 0, pans = 0, fence = 0;
for (const route of ROUTES) for (const seed of [1, 7, 42, 90]) {
  const t = new Terrain(route, seed);
  planLayout(t, route, mulberry32(seed));
  if (route.theme.roadside !== 'sertao') { assert.equal(t.sertao, null); assert.equal(t.creek(20, 300), 0); continue; }
  const at = `${route.id}/${seed}`;
  assert.ok(t.creeks.length >= 1 && t.sertao.pans.length >= 1, `${at}: nothing on the way`);
  for (const c of t.creeks) {
    creeks++;
    for (let z = c.z - c.reach; z <= c.z + c.reach; z += 1) for (const side of [-1, 1]) {
      for (const u of [0, 3, ROAD_HALF, PARAPET]) assert.equal(t.creek(side * u, z), 0, `${at}: a creek through the road`);
      for (const h of t.houses) assert.ok(t.creek(h.side * h.pad.u0, h.z) === 0 && t.creek(h.u, h.z) === 0, `${at}: a creek under a house`);
    }
    for (const side of [-1, 1]) for (const u of [10, 20, 40, 65]) {
      let deep = 0; for (let z = c.z - c.reach; z <= c.z + c.reach; z += 0.5) deep = Math.max(deep, t.creek(side * u, z));
      assert.ok(deep > c.depth * 0.9, `${at}: the bed is cut off at u ${u}`);
    }
    assert.ok(!t.segmentAt(c.z), `${at}: a bridge on a flood or an earth stretch`);
  }
  for (const p of t.sertao.pans) {
    pans++;
    for (let z = p.z0; z <= p.z1; z += 3) for (let u = p.u0; u <= p.u1; u += 3) assert.ok(Math.abs(t.heightLocal(p.side * u, z) - p.y) < 0.02, `${at}: the reservoir is not level`);
    for (const h of t.houses) assert.ok(h.side !== p.side || h.pad.z1 < p.z0 || h.pad.z0 > p.z1, `${at}: a house in the reservoir`);
  }
  for (const f of t.sertao.fences) for (let z = f.z0; z < f.z1; z += 2) if (fencedAt(t, f, z)) { fence++; assert.ok(openAt(t, f.side * LINE, z)); }
  for (const h of t.houses) assert.ok(!t.sertao.fences.some(f => f.side === h.side && h.pad.u0 < LINE && fencedAt(t, f, h.z)), `${at}: a fence through a yard`);
  for (const side of [-1, 1]) for (let z = t.start; z < t.end; z += 11) {
    assert.ok(Math.abs(outback(t, side * (WORLD_HALF + 0.01), z) - t.heightLocal(side * WORLD_HALF, z)) < 0.05);
    for (let u = WORLD_HALF; u < FAR; u += 6) assert.ok(Math.abs(outback(t, side * (u + 6), z) - outback(t, side * u, z)) < 3, `${at}: a cliff in the plain`);
    for (const u of [8, 20, 50, 120, 300]) assert.ok(soilTone(t, side * u, z).every(c => c > 0.02 && c < 0.6));
  }
}
assert.ok(creeks > 12 && pans > 10 && fence > 500);

// a car sliding off the bridge at 70 km/h is held by the rail
await RAPIER.init();
{
  const route = ROUTES.find(r => r.id === 'quixeramobim'), t = new Terrain(route, 7);
  planLayout(t, route, mulberry32(7));
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), c = t.creeks[0], h = t.heading(c.z);
  buildGroundColliders(world, RAPIER, t);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(t.xAt(3.5, c.z), t.heightLocal(3.5, c.z) + 0.7, c.z).setLinvel(20 * Math.cos(h), 0, -20 * Math.sin(h)));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.8, 0.5, 0.8).setMass(1000), body);
  let far = 0;
  for (let i = 0; i < 120; i++) { world.step(); const p = body.translation(); far = Math.max(far, t.toLocal(p.x, p.z).u); }
  assert.ok(far < PARAPET, `through the rail to ${far.toFixed(1)} m`);
}
console.log(`all sertão checks passed (${creeks} creeks, ${pans} reservoirs)`);
