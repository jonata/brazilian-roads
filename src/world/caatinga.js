// The lie of the land along a sertão road: dry creeks that pass under it, a reservoir gone to
// cracked mud, and what colour the earth is where. Pure planning, shared by the ground, the
// physics, the scenery and the tests; sertao.js draws it.
import { ROAD_HALF, WORLD_HALF, mulberry32, smooth, vnoise } from './terrain.js';

export const PARAPET = ROAD_HALF + 1.6; // the bridge's concrete rails, metres from the centreline
export const LINE = ROAD_HALF + 6.2;    // the fence line
export const FAR = 330;

// What has to stand on level ground at the verge.
const NEEDS_VERGE = ['seller', 'pedagio', 'blitz', 'radar', 'pareesiga', 'performer', 'tartarugas'];

export function planCaatinga(terrain, seed, spawns = [], blocked = () => false) {
  terrain.sertao = terrain.creeks = null;
  if (terrain.route.theme?.roadside !== 'sertao') return;
  const rnd = mulberry32(Math.floor(seed * 1e6) + 131), L = terrain.length;
  const land = (terrain.sertao = { seed: rnd() * 100, creeks: [], pans: [], fences: [] });
  const verge = spawns.filter(s => NEEDS_VERGE.includes(s.type)), signs = (terrain.route.signs || []).map((_, i) => 40 + ((L - 80) * (i + 0.5)) / terrain.route.signs.length);
  const free = (z, m) => z > 60 && z < L - 50 && !blocked(z - m) && !blocked(z + m) && !blocked(z) && !terrain.segmentAt(z)
    && !verge.some(s => Math.abs(s.z - z) < m + 4) && !signs.some(s => Math.abs(s - z) < m) && Math.abs(z - Math.round(z / 200) * 200) > m;
  const clear = (side, z0, z1) => !terrain.pads.some(p => (!side || p.side === side) && p.z1 > z0 && p.z0 < z1);

  // one creek in each third of the route, as near as possible to a spot of the dice's choosing
  for (let k = 0; k < 3; k++) {
    const want = L * (0.13 + k * 0.31 + rnd() * 0.12), w = 6.5 + rnd() * 2.5;
    for (let d = 0; d < 120; d += 3) {
      const z = [want + d, want - d].find(q => free(q, w + 3) && clear(0, q - w - 9, q + w + 9) && !land.creeks.some(c => Math.abs(c.z - q) < 90));
      if (z === undefined) continue;
      land.creeks.push({ z, w, depth: 1.5 + rnd() * 0.5, seed: rnd() * 50, reach: w + 7 });
      break;
    }
  }
  // the reservoirs: level pans beside the road
  for (let k = 0; k < 2; k++) {
    const want = L * (0.25 + k * 0.42 + rnd() * 0.12), side = k % 2 ? 1 : -1, half = 15 + rnd() * 5;
    for (let d = 0; d < 160; d += 5) {
      const z = [want + d, want - d].find(q => q > 60 && q < L - 40 && clear(side, q - half - 10, q + half + 10) && !land.creeks.some(c => Math.abs(c.z - q) < half + c.reach + 6));
      if (z === undefined) continue;
      land.pans.push({ side, u0: 15, u1: 40, z0: z - half, z1: z + half, z, y: Math.min(...[-1, 0, 1].map(k => terrain.heightLocal(side * 14, z + k * half))) - 0.35, pan: true });
      break;
    }
  }
  terrain.pads = terrain.pads.concat(land.pans);
  terrain.creeks = land.creeks; // measured before any of them was dug
  // stretches of fence: woven sticks, or crooked posts with wire
  for (const side of [-1, 1]) for (let z = 20 + rnd() * 40; z < terrain.end - 20;) {
    const len = 35 + rnd() * 75;
    land.fences.push({ side, z0: z, z1: Math.min(terrain.end - 5, z + len), sticks: rnd() < 0.55 });
    z += len + 10 + rnd() * 45;
  }
}

// Open country: no yard, pan or creek within `m` metres.
export const openAt = (t, u, z, m = 1) => !t.padAt(u, z, m) && t.creek(u, z) < 0.04 && t.creek(u, z - m) < 0.04 && t.creek(u, z + m) < 0.04;

export const fencedAt = (t, f, z) => z >= f.z0 && z <= f.z1 && openAt(t, f.side * LINE, z, 1.5);

// The land past the drivable terrain. The creeks run out into it and flatten.
export function outback(t, u, z) {
  const side = Math.sign(u), au = Math.abs(u);
  if (au <= WORLD_HALF) return t.heightLocal(u, z);
  const d = au - WORLD_HALF, s = t.sertao.seed + side * 13;
  return t.heightLocal(side * WORLD_HALF, z) + t.creek(side * WORLD_HALF, z) * smooth(0, 45, d)
    - 4 * smooth(0, 90, d) + smooth(0, 90, d) * (6 * vnoise(u * 0.008 + s, z * 0.0065) + 1.5 * vnoise(u * 0.03, z * 0.026 + s));
}

// Albedo of the ground (linear), by the route's kind of soil.
const SOILS = {
  red: { earth: [0.25, 0.09, 0.04], dust: [0.33, 0.175, 0.085], litter: [0.185, 0.125, 0.075] },
  grey: { earth: [0.25, 0.125, 0.06], dust: [0.33, 0.23, 0.13], litter: [0.19, 0.15, 0.1] },
};
const SAND = [0.44, 0.335, 0.215], STONE = [0.2, 0.175, 0.145];
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

export function soilTone(t, u, z) {
  const soil = SOILS[t.route.theme.soil] || SOILS.red, s = t.sertao.seed;
  const n = vnoise(u * 0.03 + s, z * 0.026) + 0.5 * vnoise(u * 0.09, z * 0.08 + s), m = vnoise(u * 0.045, z * 0.04 + s * 2) + 0.4 * vnoise(u * 0.17 + s, z * 0.15);
  let c = mix(soil.earth, soil.dust, smooth(-0.5, 0.75, n));
  c = mix(c, soil.litter, 0.75 * smooth(0.05, 0.6, m));           // twigs and dead leaves under the scrub
  c = mix(c, STONE, 0.6 * smooth(0.55, 0.95, vnoise(u * 0.06 + 40, z * 0.05 + s))); // rock near the surface
  const cut = t.creek(u, z);
  return cut > 0 ? mix(c, SAND, smooth(0.35, 1.1, cut)) : c;
}
