// Grid sampling shared by the road/terrain meshes and the physics trimeshes.
import { EDGE, WORLD_HALF, ROAD_HALF, RAIL, ROCK } from './terrain.js';
import { PARAPET } from './caatinga.js';
import { WALK } from './avenuePlan.js';
import { groups, GROUP_GROUND, GROUP_VEHICLE } from '../vehicle/carPhysics.js';

export function roadColumns(step = 0.35) {
  const us = [];
  const n = Math.round((EDGE * 2) / step);
  for (let i = 0; i <= n; i++) us.push(-EDGE + (i * EDGE * 2) / n);
  return us;
}

export function terrainColumns() {
  const us = [];
  const steps = [EDGE - 0.2, 7.8, 9, 10.5, 12.5, 15, 18, 22, 27, 33, 40, 48, 58, WORLD_HALF];
  for (let i = steps.length - 1; i >= 0; i--) us.push(-steps[i]);
  for (const s of steps) us.push(s);
  return us;
}

// Returns flat positions (x,y,z), uvs and indices for a strip of the route.
export function sampleGrid(terrain, z0, z1, dz, us, { sink = 0, skipInner = false } = {}) {
  const rows = Math.max(1, Math.round((z1 - z0) / dz));
  const cols = us.length;
  const pos = new Float32Array((rows + 1) * cols * 3);
  const uv = new Float32Array((rows + 1) * cols * 2);
  let k = 0, m = 0;
  for (let r = 0; r <= rows; r++) {
    const z = z0 + ((z1 - z0) * r) / rows;
    const c = terrain.cx(z), sec = 1 / Math.cos(terrain.heading(z)), v = terrain.arc(z) / 10;
    for (let j = 0; j < cols; j++) {
      const u = us[j];
      pos[k++] = c + u * sec;
      pos[k++] = terrain.heightLocal(u, z) - sink;
      pos[k++] = z;
      uv[m++] = (u - us[0]) / (us[cols - 1] - us[0]);
      uv[m++] = v;
    }
  }
  const idx = [];
  for (let r = 0; r < rows; r++) {
    for (let j = 0; j < cols - 1; j++) {
      if (skipInner && us[j] < 0 && us[j + 1] > 0) continue;
      const a = r * cols + j, b = a + 1, c2 = a + cols, d = c2 + 1;
      idx.push(a, c2, b, b, c2, d);
    }
  }
  return { pos, uv, idx: new Uint32Array(idx), rows, cols };
}

export const ROAD_CHUNK = 100; // the road is meshed in pieces this long

// The triangles of the road mesh over a rectangle of road (u across, z along), as the mesh built
// with the same dz and columns has them. What is painted on the road with these lies exactly on
// it; a grid of its own would dip under the road wherever a road triangle bridges a hollow.
export function roadPatch(terrain, dz, us, u0, u1, z0, z1) {
  const pos = [], at = [], idx = [];
  let j0 = 0, j1 = us.length - 1;
  while (j0 < j1 - 1 && us[j0 + 1] <= u0) j0++;
  while (j1 > j0 + 1 && us[j1 - 1] >= u1) j1--;
  const cols = us.slice(j0, j1 + 1), n = cols.length;
  for (let c = Math.max(0, Math.floor((z0 - terrain.start) / ROAD_CHUNK)); ; c++) {
    const a = terrain.start + c * ROAD_CHUNK, b = Math.min(terrain.end, a + ROAD_CHUNK);
    if (a >= z1 || a >= terrain.end) break;
    const rows = Math.max(1, Math.round((b - a) / dz)), step = (b - a) / rows;
    const r0 = Math.max(0, Math.floor((z0 - a) / step)), r1 = Math.min(rows, Math.ceil((z1 - a) / step));
    if (r1 <= r0) continue;
    const base = pos.length / 3;
    for (let r = r0; r <= r1; r++) {
      const z = a + ((b - a) * r) / rows, cx = terrain.cx(z), sec = 1 / Math.cos(terrain.heading(z));
      for (const u of cols) { pos.push(cx + u * sec, terrain.heightLocal(u, z), z); at.push(u, z); }
    }
    for (let r = 0; r < r1 - r0; r++) for (let j = 0; j < n - 1; j++) {
      const p = base + r * n + j;
      idx.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
    }
  }
  return { pos, at, idx };
}

// Physics: road trimesh chunks (fine) + terrain chunks (coarse) + side walls.
export function buildGroundColliders(world, R, terrain, z0 = terrain.start, z1 = terrain.end, quality = 1) {
  const colliders = [];
  const rs = roadColumns(0.4);
  const ts = terrainColumns();
  const chunk = 100;
  const body = world.createRigidBody(R.RigidBodyDesc.fixed());
  const g = groups(GROUP_GROUND, 0xffff);
  // Walls and rails hold loose things only. Cars are kept in by glance.js: the seams between these
  // boxes would catch a car sliding along them and stop it dead.
  const walls = groups(GROUP_GROUND, 0xfffe & ~GROUP_VEHICLE);
  for (let z = z0; z < z1; z += chunk) {
    const ze = Math.min(z1, z + chunk);
    const road = sampleGrid(terrain, z, ze, 0.5, rs);
    // FIX_INTERNAL_EDGES: no ghost collisions with the seams between triangles, which otherwise
    // kick a fast car into the air at pothole lips and chunk borders
    const flags = R.TriMeshFlags?.FIX_INTERNAL_EDGES;
    colliders.push(world.createCollider(R.ColliderDesc.trimesh(road.pos, road.idx, flags).setFriction(1).setCollisionGroups(g), body));
    const ter = sampleGrid(terrain, z, ze, 2.5, ts, { skipInner: true });
    colliders.push(world.createCollider(R.ColliderDesc.trimesh(ter.pos, ter.idx, flags).setFriction(0.9).setCollisionGroups(g), body));
  }
  // the rails of the bridges over the dry creeks
  for (const c of terrain.creeks || []) if (c.z >= z0 && c.z < z1) for (const side of [-1, 1]) {
    const h = terrain.heading(c.z), u = side * PARAPET;
    colliders.push(world.createCollider(
      R.ColliderDesc.cuboid(0.14, 0.9, c.w / Math.cos(h)).setTranslation(terrain.xAt(u, c.z), terrain.heightLocal(u, c.z) + 0.6, c.z)
        .setRotation({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) }).setFriction(0.3).setCollisionGroups(walls), body));
  }
  // On a mountain road the rock and the guard rail do it, on either side of the asphalt. Low rails,
  // tall colliders: nobody goes over the edge.
  if (terrain.wTab) for (let z = z0; z < z1; z += 4) {
    const zm = z + 2, h = Math.atan2(terrain.cx(z + 4) - terrain.cx(z), 4);
    for (const side of [-1, 1]) {
      const u = side * (ROAD_HALF + (terrain.cliff(side, zm) < 0.15 ? RAIL : ROCK - 0.2) + 0.3);
      const y = terrain.heightLocal(side * ROAD_HALF, zm);
      colliders.push(world.createCollider(
        R.ColliderDesc.cuboid(0.3, 4, 2.5 / Math.cos(h)).setTranslation(terrain.xAt(u, zm), y + 2.5, zm)
          .setRotation({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) }).setFriction(0.2)
          .setCollisionGroups(walls), body));
    }
  }
  // The forest is a wall already: it stops a car where its first trunks stand.
  else if (terrain.clearings) for (let z = z0; z < z1; z += 5) for (const side of [-1, 1]) {
    const [a, b] = [z, z + 5].map(q => ({ x: terrain.xAt(side * (terrain.forestEdge(side, q) + 1.6), q), z: q }));
    const zm = z + 2.5, x = (a.x + b.x) / 2, h = Math.atan2(b.x - a.x, 5);
    colliders.push(world.createCollider(
      R.ColliderDesc.cuboid(0.4, 6, Math.hypot(b.x - a.x, 5) / 2 + 0.4).setTranslation(x, terrain.height(x, zm) + 3, zm)
        .setRotation({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) })
        .setCollisionGroups(walls), body));
  }
  // Invisible walls keep everyone near the road.
  else for (let z = z0; z < z1; z += 10) {
    const zm = z + 5, h = terrain.heading(zm);
    for (const side of [-1, 1]) {
      const u = side * (terrain.route?.avenue ? WALK + 0.5 : 26); // on the avenue: the trees and kiosks of the sidewalk
      const y = terrain.heightLocal(u, zm);
      colliders.push(world.createCollider(
        R.ColliderDesc.cuboid(0.5, 6, 5.6 / Math.cos(h)).setTranslation(terrain.xAt(u, zm), y + 3, zm)
          .setRotation({ x: 0, y: Math.sin(h / 2), z: 0, w: Math.cos(h / 2) })
          .setCollisionGroups(walls), body));
    }
  }
  // finish line backstop and start backstop
  return { body, colliders };
}
