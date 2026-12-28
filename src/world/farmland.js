// What grows where along a farm road: each side is a row of plots (pasture, sugar cane, coffee,
// oranges, eucalyptus, ploughed earth, woods), with ponds and farm gates in the pastures. Pure
// planning, shared by the ground, the scenery and the tests; countryside.js draws it.
import { ROAD_HALF, WORLD_HALF, mulberry32, smooth, vnoise } from './terrain.js';
import { basilicaSite, hillHeight } from './basilica.js';

export const FENCE = ROAD_HALF + 7.4;   // the barbed wire, metres from the centreline
export const FIELD = FENCE + 2.8;       // where the crops begin
export const FAR = 330;                 // the land goes on to here, past the drivable terrain

const CROPS = {
  farm: { pasture: 34, cane: 17, coffee: 14, orange: 10, euca: 10, ploughed: 8, woods: 7 },
  town: { pasture: 36, cane: 9, coffee: 11, orange: 10, euca: 8, ploughed: 9, woods: 17 },
};

export function planFarmland(terrain, seed) {
  terrain.farm = null;
  const weights = CROPS[terrain.route.theme?.roadside];
  if (!weights) return;
  const rnd = mulberry32(Math.floor(seed * 1e6) + 77);
  const pick = not => {
    const list = Object.entries(weights).filter(([k]) => k !== not);
    let r = rnd() * list.reduce((s, [, w]) => s + w, 0);
    for (const [k, w] of list) if ((r -= w) <= 0) return k;
    return 'pasture';
  };
  const farm = (terrain.farm = { plots: [], ponds: [], gates: [], seed: rnd() * 100 });
  const shrine = terrain.route.landmark === 'basilica' ? basilicaSite(terrain) : null;
  for (const side of [-1, 1]) {
    let z = terrain.start - 100, last = null;
    while (z < terrain.end + 100) {
      const len = 60 + rnd() * 70;
      let kind = pick(last);
      // nothing tall between the road and the basilica
      if (shrine && side > 0 && Math.abs(z + len / 2 - shrine.z) < 230 && !['pasture', 'coffee', 'ploughed'].includes(kind)) kind = last === 'pasture' ? 'coffee' : 'pasture';
      farm.plots.push({ side, z0: z, z1: z + len, kind, u1: 46 + rnd() * 17, skew: (rnd() - 0.5) * 0.7, tone: rnd() });
      last = kind;
      z += len;
    }
  }
  const free = (side, z0, z1, u0, u1) => !terrain.pads.some(p => p.side === side && p.z1 > z0 && p.z0 < z1 && p.u1 > u0 && p.u0 < u1);
  for (const p of farm.plots) {
    if (p.kind !== 'pasture' || p.z0 < terrain.start || p.z1 > terrain.end) continue;
    const mid = (p.z0 + p.z1) / 2;
    // the first of a few places with no house on it
    const spots = [0, -0.2, 0.2, -0.32, 0.32].map(k => mid + k * (p.z1 - p.z0)).map(z => ({ side: p.side, z0: z - 8 - rnd() * 5, z1: z + 8 + rnd() * 5, u0: 27, u1: 40, pond: true }));
    const pad = spots.find(s => s.z0 - 6 > p.z0 && s.z1 + 6 < p.z1 && free(p.side, s.z0 - 8, s.z1 + 8, 18, 48));
    if (pad && rnd() < 0.7 && farm.ponds.length < 4) {
      // cut into the slope below the lowest point of its bank, so that nothing has to hold it in
      const [a0, a1, b0, b1] = pondSheet(pad);
      let low = Infinity;
      for (let z = b0; z <= b1 + 0.9; z += 1) low = Math.min(low, terrain.heightLocal(p.side * a0, z), terrain.heightLocal(p.side * a1, z));
      for (let u = a0; u <= a1 + 0.9; u += 1) low = Math.min(low, terrain.heightLocal(p.side * u, b0), terrain.heightLocal(p.side * u, b1));
      pad.y = low - 0.75; pad.water = low - 0.3;
      farm.ponds.push(pad);
    } else if (farm.gates.length < 3 && rnd() < 0.7 && free(p.side, mid - 8, mid + 8, 0, 40)) farm.gates.push({ side: p.side, z: mid });
  }
  terrain.pads = terrain.pads.concat(farm.ponds); // measured before any of them exists
}

// The sheet of water is a little larger than the basin, so that the bank draws the shoreline.
export const pondSheet = p => [p.u0 - 3.5, p.u1 + 5, p.z0 - 5.5, p.z1 + 5.5];

export const plotAt = (terrain, side, z) => terrain.farm?.plots.find(p => p.side === side && z >= p.z0 && z < p.z1) || null;

// The crop standing at (u, z), or null where the ground is open.
export function cropAt(terrain, u, z) {
  const p = plotAt(terrain, Math.sign(u), z);
  return p && p.kind !== 'pasture' && Math.abs(u) > FIELD - 1.5 && Math.abs(u) < p.u1 + 1 ? p.kind : null;
}

// Gates open a gap in the fence, houses have none in front of them.
export const fenced = (terrain, side, z) => !terrain.padAt(side * (FENCE + 4), z, 1.5) && !terrain.farm.gates.some(g => g.side === side && Math.abs(g.z - z) < 2.6);

// The land past the drivable terrain: it carries on from the edge of it and rolls away.
export function farHeight(terrain, u, z) {
  const side = Math.sign(u), au = Math.abs(u), edge = terrain.heightLocal(side * WORLD_HALF, z);
  if (au <= WORLD_HALF) return terrain.heightLocal(u, z);
  const d = au - WORLD_HALF, s = terrain.farm.seed + side * 13;
  let y = edge + 5 * smooth(0, 60, d) * (1 + vnoise(z * 0.004 + s, 3.1)) + smooth(0, 90, d) * (15 * vnoise(u * 0.0095 + s, z * 0.0078) + 4 * vnoise(u * 0.028, z * 0.024 + s)) + smooth(110, 260, d) * 12;
  if (terrain.route.landmark === 'basilica' && side > 0) {
    // the basilica's hill has ground of its own: stay just under it
    const k = smooth(245, 190, Math.abs(z - basilicaSite(terrain).z));
    if (k) y += (hillHeight(terrain, au, z) - 1.2 * smooth(0, 6, d) - y) * k;
  }
  return y;
}

// Colour of the ground, as a multiplier of the grass scan, and how bare the earth is there.
const TONES = { pasture: [0.62, 0.92, 0.7], cane: [0.5, 0.7, 0.42], coffee: [0.72, 0.8, 0.6], orange: [0.56, 0.86, 0.6], euca: [0.66, 0.68, 0.55], ploughed: [0.8, 0.7, 0.6], woods: [0.4, 0.56, 0.36] };
const BARE = { coffee: 0.7, ploughed: 0.95, euca: 0.3, cane: 0.4 };

export function groundTone(terrain, u, z) {
  const au = Math.abs(u), side = Math.sign(u) || 1, s = terrain.farm.seed;
  let kind = 'pasture', tone = 0.5;
  const p = plotAt(terrain, side, z);
  if (au > FENCE + 1 && au < WORLD_HALF && p) { kind = au < p.u1 + 2 ? p.kind : 'pasture'; tone = p.tone; }
  else if (au >= WORLD_HALF) {
    // big fields seen from afar: a patchwork, more of it pasture
    const row = Math.floor((au - WORLD_HALF + 12 * vnoise(z * 0.01, s)) / 62), col = Math.floor((z + 25 * vnoise(u * 0.012, s) + row * 47) / 105);
    const h = Math.abs(Math.sin(row * 127.1 + col * 311.7 + side * 74.7 + s) * 43758.5453) % 1;
    kind = h < 0.5 ? 'pasture' : h < 0.68 ? 'cane' : h < 0.8 ? 'coffee' : h < 0.9 ? 'woods' : 'ploughed';
    tone = (h * 17) % 1;
  }
  // the grass itself is never one green: dry crowns, lush hollows
  const n = vnoise(u * 0.021 + s, z * 0.019) * 0.5 + vnoise(u * 0.07, z * 0.06 + s) * 0.3 + (tone - 0.5) * 0.5;
  const t = TONES[kind], lush = kind === 'pasture' || kind === 'orange' ? n : n * 0.4;
  const far = au >= WORLD_HALF && kind === 'cane' ? [1.25, 1.3, 1.3] : [1, 1, 1]; // there it is the crop's own colour, not the soil under it
  return { kind, color: [t[0] * (1 + lush * 0.38) * far[0], t[1] * (1 + lush * 0.1) * far[1], t[2] * (1 - lush * 0.12) * far[2]], bare: au < WORLD_HALF ? BARE[kind] || 0 : kind === 'ploughed' ? 0.95 : 0 };
}
