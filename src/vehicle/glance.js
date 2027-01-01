// Nothing beside or on the road stops a car. What it runs into costs damage and some speed, and the
// car is turned a little to pass beside it; at the edge of the drivable ground it is turned back
// along the road. No three.js here, so that it can be exercised headless.
import { ROAD_HALF, RAIL, ROCK } from '../world/terrain.js';
import { PARAPET } from '../world/caatinga.js';
import { WALK } from '../world/avenuePlan.js';
import { groups, GROUP_OBSTACLE } from './carPhysics.js';

export const GROUP_PROBE = 0x0010; // obstacles answer to this, and no longer push back at vehicles
const REACH = 0.16;  // seconds ahead at which a hit can no longer be avoided
const GAP = 0.35;    // room left between the car's side and what it passes
const KEEP = { animal: 0.78, stall: 0.85, hard: 0.68 }; // share of the speed kept after a knock

// How far from the centreline a car may go on `side`, and whether something visible stands there.
export function edge(terrain, side, z) {
  if (terrain.wTab) return { u: ROAD_HALF + (terrain.cliff(side, z) < 0.15 ? RAIL : ROCK - 0.2), solid: true };
  if (terrain.clearings) return { u: terrain.forestEdge(side, z) + 1.2, solid: true, slant: terrain.forestEdge(side, z + 0.5) - terrain.forestEdge(side, z - 0.5) };
  if (terrain.route?.avenue) return { u: WALK, solid: true };
  for (const c of terrain.creeks || []) if (z > c.z - c.w - 14 && z < c.z + c.w + 1) return { u: PARAPET - 0.14, solid: Math.abs(z - c.z) < c.w + 1 };
  return { u: 25.5, solid: false };
}

// The side a car at `u` passes something that covers u0..u1 of the road: the shorter way round that
// stays on drivable ground. Null when there is none, and the car just goes on.
export function wayRound(terrain, u, half, u0, u1, z) {
  const ways = [u0 - half - GAP, u1 + half + GAP].filter(w => Math.abs(w) < edge(terrain, Math.sign(w) || 1, z).u - half);
  return ways.length ? ways.reduce((a, b) => (Math.abs(b - u) < Math.abs(a - u) ? b : a)) : null;
}

// Extent of a box or upright cylinder collider in road coordinates.
export function footprint(terrain, collider) {
  const c = collider.translation(), r = collider.rotation(), he = collider.halfExtents?.();
  const yaw = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x)), cs = Math.cos(yaw), sn = Math.sin(yaw);
  const [hx, hz] = he ? [he.x, he.z] : [collider.radius(), collider.radius()];
  const out = { u0: Infinity, u1: -Infinity, z0: Infinity, z1: -Infinity };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const l = terrain.toLocal(c.x + sx * hx * cs + sz * hz * sn, c.z - sx * hx * sn + sz * hz * cs);
    out.u0 = Math.min(out.u0, l.u); out.u1 = Math.max(out.u1, l.u);
    out.z0 = Math.min(out.z0, l.z); out.z1 = Math.max(out.z1, l.z);
  }
  return out;
}

export class Glance {
  constructor(phys, terrain) {
    this.phys = phys;
    this.terrain = terrain;
    this.way = null;       // { u, z, t }: lateral line to take, until past z
    this.known = new Map(); // what was knocked lately: once is enough
    this.time = 0;
    this.stuck = 0;
  }

  get half() { return this.phys.dims.wid / 2; }

  local() { const p = this.phys.position(); return this.terrain.toLocal(p.x, p.z); }

  yaw() { const r = this.phys.body.rotation(); return Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x)); }

  take(u, z) { this.way = { u, z, t: 0, straighten: 0 }; }

  // Pass beside something covering u0..u1 that ends at z1. Returns the side taken (-1, 1, or 0).
  pass({ u0, u1, z1 }) {
    const { u, z } = this.local(), to = wayRound(this.terrain, u, this.half, u0, u1, z);
    if (to === null) return 0;
    this.take(to, z1 + this.phys.dims.len / 2);
    return Math.sign(to - (u0 + u1) / 2);
  }

  slow(k) {
    const lv = this.phys.body.linvel();
    this.phys.body.setLinvel({ x: lv.x * k, y: lv.y, z: lv.z * k }, true);
  }

  // Before the physics step. `onKnock(collider, speed, side)` and `onEdge(speed)` report hits.
  update(dt, { infoOf, onKnock, onEdge }) {
    this.time += dt;
    this.obstacles(infoOf, onKnock);
    this.edges(onEdge);
    this.follow(dt);
  }

  obstacles(infoOf, onKnock) {
    const { phys } = this, { R, world, body, dims } = phys, v = phys.speed, p = body.translation(), r = body.rotation();
    const ahead = v > 0.3 ? Math.min(6, v * REACH) + 0.1 : 0;
    const fx = 2 * (r.x * r.z + r.w * r.y), fy = 2 * (r.y * r.z - r.w * r.x), fz = 1 - 2 * (r.x * r.x + r.y * r.y);
    const found = [];
    world.intersectionsWithShape({ x: p.x + fx * ahead / 2, y: p.y + fy * ahead / 2, z: p.z + fz * ahead / 2 }, r,
      new R.Cuboid(dims.wid / 2, dims.hgt / 2, dims.len / 2 + ahead / 2), c => { found.push(c); return true; }, undefined, groups(GROUP_PROBE, GROUP_OBSTACLE));
    for (const c of found) {
      const info = infoOf(c.handle);
      if (!info) continue;
      const speed = Math.hypot(body.linvel().x, body.linvel().z), fresh = !(this.time - this.known.get(c.handle) < 1.5);
      const f = footprint(this.terrain, c), side = v > -0.5 && f.z1 > p.z ? this.pass(f) : 0;
      this.known.set(c.handle, this.time);
      if (!fresh) continue;
      this.slow(KEEP[info.cat] ?? 0.8);
      onKnock?.(info, speed, side);
    }
  }

  edges(onEdge) {
    const { terrain, phys } = this, { u, z } = this.local(), side = Math.sign(u) || 1, lv = phys.body.linvel(), h = terrain.heading(z);
    const out = (lv.x * Math.cos(h) - lv.z * Math.sin(h)) * side, e = edge(terrain, side, z + Math.max(0, lv.z) * 0.25);
    // a car pointing at the edge gets there nose first
    const d = this.yaw() - h, nose = Math.sin(d) * side, reach = Math.abs(Math.cos(d)) * this.half + Math.abs(Math.sin(d)) * phys.dims.len / 2;
    const over = Math.abs(u) + reach - e.u;
    if (over > 0) { // held in, whatever the speed
      // the trees round a clearing stand across the way as well: slide along their slant
      const slant = e.slant || 0, n = 1 + slant * slant, along = lv.x * Math.sin(h) + lv.z * Math.cos(h);
      const v = Math.max(0, out - slant * along) / n, k = Math.min(over, 0.12 + Math.abs(slant) * 0.2) / n;
      const shift = (a, b) => ({ x: -side * a * Math.cos(h) + b * Math.sin(h), z: side * a * Math.sin(h) + b * Math.cos(h) });
      const p = phys.position(), dp = shift(k, k * slant), dv = shift(v, v * slant);
      phys.body.setTranslation({ x: p.x + dp.x, y: p.y, z: p.z + dp.z }, true);
      phys.body.setLinvel({ x: lv.x + dv.x, y: lv.y, z: lv.z + dv.z }, true);
    }
    if (phys.speed < -0.5 || (out < 0.3 && nose < 0.1 && over <= 0) || Math.abs(u) + reach + 0.25 + Math.max(0, out) * 0.3 < e.u) return;
    if (this.way?.edge !== side && e.solid && out > 2) { this.slow(0.85); onEdge?.(out); }
    this.take(side * (e.u - this.half - 0.8), z + 4);
    this.way.edge = side;
  }

  // Turn the car along the line it was given, then along the road again.
  follow(dt) {
    const w = this.way;
    if (!w) return;
    const { terrain, phys } = this, { body } = phys, { u, z } = this.local(), lv = body.linvel(), s = Math.hypot(lv.x, lv.z);
    w.t += dt;
    const du = w.u - u, there = Math.abs(du) < 0.25 || z > w.z;
    if (there) w.straighten += dt;
    const yaw = this.yaw(), want = terrain.heading(z) + (w.straighten ? 0 : Math.max(-0.5, Math.min(0.5, Math.atan2(du, Math.max(3.5, s * 0.35)))));
    const err = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
    if (w.t > 2.5 || w.straighten > 0.6 || (w.straighten && Math.abs(err) < 0.06) || phys.speed < -0.5) { this.way = null; return; }
    const av = body.angvel(), turn = Math.max(-3.2, Math.min(3.2, err * 8)) * Math.min(1, 0.4 + s / 4);
    body.setAngvel({ x: av.x, y: turn, z: av.z }, true);
    if (s < 0.5) return;
    const dir = yaw + turn * dt; // the tyres roll where the car points: no sliding
    const k = Math.min(1, dt * 14), vx = lv.x + (Math.sin(dir) * s - lv.x) * k, vz = lv.z + (Math.cos(dir) * s - lv.z) * k, n = s / (Math.hypot(vx, vz) || 1);
    body.setLinvel({ x: vx * n, y: lv.y, z: vz * n }, true);
  }

  // True when a driver who wants to move has not for a while, or the car lies on its side or roof.
  isStuck(dt) {
    const { input, body } = this.phys, r = body.rotation(), up = 1 - 2 * (r.x * r.x + r.z * r.z);
    const wants = !input.hold && Math.max(input.throttle, input.brake) > 0.3, slow = Math.abs(this.phys.speed) < 0.8;
    this.stuck = (wants && slow) || up < 0.35 ? this.stuck + dt : 0;
    return this.stuck > 1.5;
  }

  // Back in the nearer lane, pointing down the road and already rolling.
  rescue() {
    const { terrain, phys } = this, l = this.local(), z = Math.max(0, l.z + 1.5), u = (l.u > 0 ? 1 : -1) * 2.2, x = terrain.xAt(u, z), h = terrain.heading(z);
    phys.reset({ x, y: terrain.height(x, z), z }, h);
    phys.body.setLinvel({ x: Math.sin(h) * 4, y: 0, z: Math.cos(h) * 4 }, true);
    this.way = null; this.stuck = 0;
  }
}
