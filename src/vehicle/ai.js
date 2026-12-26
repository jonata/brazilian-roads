// AI drivers with personalities: caution (how much they avoid/brake for hazards),
// aggression (target speed, overtaking), skill (how early they see things).
import { ROAD_HALF, LANE_OFFSET } from '../world/terrain.js';

export class AIDriver {
  constructor(profile, rnd) {
    Object.assign(this, profile);
    this.rnd = rnd;
    this.targetU = -LANE_OFFSET; // drive on the right (−u is the right lane)
    this.replan = 0;
    this.honkT = 3 + rnd() * 5;
    this.stuckT = 0;
  }

  drive(v, dt, game) {
    const t = game.terrain;
    const top = v.phys.topSpeed;
    const speed = v.speed;
    this.replan -= dt;
    const look = 14 + Math.max(0, speed) * (1.2 + this.skill * 0.8);
    if (this.replan <= 0) {
      this.replan = 0.25;
      this.targetU = this.chooseLine(v, t, look, game);
    }
    // target speed
    let target = top * (0.5 + this.aggression * 0.42);
    const hazards = t.featuresBetween(v.z + 2, v.z + look).filter(f => !f.minor);
    for (const f of hazards) {
      const inPath = f.type === 'bump' || Math.abs(f.u - this.targetU) < f.r + 1.1;
      if (!inPath) continue;
      const severity = f.type === 'bump' ? 1 : Math.min(2.5, f.r * f.depth * 6);
      const slow = top * (1 - this.caution * 0.75 * Math.min(1, severity));
      target = Math.min(target, Math.max(6 + (1 - this.caution) * 8, slow));
    }
    // mountain switchbacks: arrive at each bend no faster than the tyres can hold it
    if (t.wTab) for (let z = v.z; z < v.z + 45; z += 5) {
      const ds = t.arc(z + 4) - t.arc(z - 4), k = Math.abs(t.heading(z + 4) - t.heading(z - 4)) / ds;
      const hold = Math.sqrt((4.2 + this.aggression * 1.6) * game.env.grip / Math.max(k, 1e-3));
      target = Math.min(target, Math.sqrt(hold * hold + 2 * 3.5 * Math.max(0, t.arc(z) - t.arc(v.z) - 4)));
    }
    const seg = t.segmentAt(v.z + 15);
    if (seg && seg.type !== 'obras') target = Math.min(target, top * (0.75 - this.caution * 0.4));
    // stop zones
    const stopAt = game.obstacles.stopRequest(v);
    if (stopAt !== null && (this.caution > 0.25 || this.rnd() < 0.98)) {
      const dist = stopAt - v.z;
      target = Math.min(target, Math.max(0, Math.sqrt(Math.max(0, dist) * 6) - 1));
    }
    // don't rear-end the car ahead
    for (const o of game.vehicles) {
      if (o === v) continue;
      const dz = o.z - v.z;
      if (dz > 0 && dz < 12 && Math.abs(o.u - v.u) < 1.8) target = Math.min(target, Math.max(0, o.speed - 1));
    }
    // steering: pure pursuit toward a point on the chosen line
    const lz = v.z + Math.max(6, speed * 0.7) * (t.wTab ? Math.cos(t.heading(v.z)) : 1);
    const tx = t.xAt(this.targetU, lz);
    const p = v.phys.position();
    const r = v.phys.body.rotation();
    const yaw = Math.atan2(2 * (r.w * r.y + r.x * r.z), 1 - 2 * (r.y * r.y + r.x * r.x));
    const want = Math.atan2(tx - p.x, lz - p.z);
    let err = Math.atan2(Math.sin(want - yaw), Math.cos(want - yaw));
    const noise = (1 - this.skill) * Math.sin(game.time * 1.3 + this.honkT) * 0.08;
    const steer = Math.max(-1, Math.min(1, -(err + noise) * 2.2));
    const inp = v.phys.input;
    inp.steer = steer;
    if (speed < target - 0.5) { inp.throttle = Math.min(1, (target - speed) * 0.4 + 0.3); inp.brake = 0; }
    else if (speed > target + 1.5) { inp.throttle = 0; inp.brake = Math.min(1, (speed - target) * 0.25); }
    else { inp.throttle = 0.15; inp.brake = 0; }
    inp.handbrake = 0;
    // unstick
    if (Math.abs(speed) < 0.5 && target > 3) {
      this.stuckT += dt;
      if (this.stuckT > 4) { this.stuckT = 0; { const x = t.xAt(this.targetU, v.z + 3); v.phys.reset({ x, y: t.height(x, v.z + 3), z: v.z + 3 }, t.heading(v.z + 3)); } }
    } else this.stuckT = 0;
    // personality: honk at slow people
    this.honkT -= dt;
    if (this.honkT < 0) {
      this.honkT = 4 + this.rnd() * 6;
      const player = game.player;
      if (this.aggression > 0.5 && player && Math.abs(player.z - v.z) < 20) game.audio?.honk(false, v.def.kind === 'moto');
    }
  }

  // Score lateral lines across the road and pick the cheapest.
  chooseLine(v, t, look, game) {
    const hazards = t.featuresBetween(v.z + 1, v.z + look).filter(f => !f.minor || f.r > 0.45);
    const preferred = this.aggression > 0.8 ? v.u : -LANE_OFFSET;
    let best = this.targetU, bestCost = Infinity;
    for (let u = -ROAD_HALF + 0.9; u <= ROAD_HALF - 0.9; u += 0.5) {
      let cost = Math.abs(u - preferred) * 0.4 + Math.abs(u - this.targetU) * 0.3;
      for (const f of hazards) {
        if (f.type === 'bump') continue;
        const halfW = v.def.kind === 'moto' ? 0.4 : v.phys.dims.wid / 2;
        // a wheel track passes through the pothole?
        const hit = Math.abs(f.u - u) < f.r + halfW && Math.abs(f.u - u) > Math.max(0, halfW - f.r - 0.1) * (v.def.kind === 'moto' ? 0 : 0);
        if (hit) cost += (8 + f.r * f.depth * 30) * this.caution * (0.4 + this.skill);
      }
      for (const o of game.vehicles) {
        if (o === v) continue;
        const dz = o.z - v.z;
        if (dz > -4 && dz < 15 && Math.abs(o.u - u) < 2) cost += 6;
      }
      for (const e of game.obstacles.entities) {
        if (!e.built || e.z < v.z || e.z > v.z + look) continue;
        const eu = e.person ? e.person.u : e.u;
        if (eu === undefined) continue;
        if (Math.abs(eu - u) < 2) cost += e.person ? 3 : 20;
      }
      if (cost < bestCost) { bestCost = cost; best = u; }
    }
    return best;
  }
}
