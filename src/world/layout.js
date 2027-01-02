// Turns a route's obstacle mix into concrete placements and carves the terrain features.
import { LANE_OFFSET, ROAD_HALF } from './terrain.js';
import { terrainColumns } from './groundPhysics.js';
import { planFarmland } from './farmland.js';
import { planCaatinga } from './caatinga.js';

const POTHOLES = {
  pothole_s: { r: [0.5, 0.75], depth: 0.13 },
  pothole_m: { r: [0.9, 1.3], depth: 0.22 },
  cratera: { r: [2.0, 2.8], depth: 0.42, sz: 0.7 },
  pothole_fish: { r: [1.4, 1.6], depth: 0.4, water: true },
  pothole_banana: { r: [1.1, 1.3], depth: 0.5 },
  pothole_picnic: { r: [2.3, 2.5], depth: 0.75 },
};

export function planLayout(terrain, route, rnd) {
  const scale = route.scale || 1;
  const spawns = [];
  const fixedZones = [];
  const lanePos = () => (rnd() < 0.5 ? -1 : 1) * LANE_OFFSET + (rnd() - 0.5) * 2.4;

  // fixed events first
  for (const f of route.fixed || []) {
    const z = Math.round(f.at * terrain.length);
    const len = f.len || 30;
    fixedZones.push([z - 25, z + len + 15]);
    if (['dirt', 'mud', 'flood', 'obras'].includes(f.type)) terrain.segments.push({ type: f.type, z0: z, z1: z + len });
    if (f.type === 'obras') {
      const side = rnd() < 0.5 ? -1 : 1;
      spawns.push({ type: 'obras', z, len, side });
      for (let k = 0; k < 4; k++) addPothole(terrain, 'pothole_m', z + 15 + k * (len - 25) / 4, side * LANE_OFFSET + (rnd() - 0.5), rnd, scale, spawns);
    } else if (!['dirt', 'mud', 'flood'].includes(f.type)) spawns.push({ type: f.type, z, limit: f.limit, len });
  }
  const blocked = z => fixedZones.some(([a, b]) => z > a && z < b);

  const entries = Object.entries(route.mix);
  const total = entries.reduce((s, [, w]) => s + w, 0);
  const step = 24 / (route.density || 1);
  let z = 70;
  while (z < terrain.length - 40) {
    if (!blocked(z)) {
      let r = rnd() * total, type = entries[0][0];
      for (const [t, w] of entries) { if ((r -= w) <= 0) { type = t; break; } }
      placeOne(terrain, type, z, rnd, scale, spawns, lanePos);
      // potholes come in families
      if (type.startsWith('pothole') && rnd() < 0.45) placeOne(terrain, 'pothole_s', z + 3 + rnd() * 4, rnd, scale, spawns, lanePos);
    }
    z += step * (0.6 + rnd() * 0.8);
  }
  roadWear(terrain, route, rnd, blocked);
  // a repair never lies across an open hole
  const holes = terrain.features.filter(f => f.type === 'pothole');
  // and asphalt wear needs asphalt: none on earth roads or running into an earth stretch
  const earth = z => route.surface === 'dirt' || ['dirt', 'mud'].includes(terrain.segmentAt(z)?.type);
  terrain.decals = terrain.decals.filter(d => !['patch', 'alligator', 'tear'].includes(d.kind) || !(earth(d.z) || earth(d.z - d.l) || earth(d.z + d.l)));
  terrain.decals = terrain.decals.filter(d => d.kind !== 'patch' || !holes.some(f => Math.hypot(f.u - d.u, f.z - d.z) < f.r * 1.3 + Math.hypot(d.w, d.l) / 2));
  housePlots(terrain, route, rnd);
  const seed = rnd();
  planFarmland(terrain, seed);
  planCaatinga(terrain, seed, spawns, blocked);
  // roadside life that doesn't block: extra sellers/ETs at the shoulders
  return spawns;
}

// Houses per metre of roadside, and the footprint of a kit (houses.js) with its front pavement.
const HOUSES = { farm: 0.009, town: 0.03, sertao: 0.0075, dunes: 0.011 };
const HOUSE = { side: 4.6, front: 5.7, back: 3.8 };

// Each house gets a level plot, decided before any ground exists so that the visible terrain and
// the physics share it. Plots snap outwards to the terrain mesh's columns and overlap one row:
// the triangles under the walls are flat, not just the samples.
export function housePlots(terrain, route, rnd) {
  const rate = HOUSES[route.theme?.roadside];
  terrain.houses = [];
  if (!rate) return;
  const cols = terrainColumns().filter(u => u >= 9);
  for (const side of [-1, 1]) {
    for (let z = terrain.start + 20 + rnd() / rate; z < terrain.end - 20; z += 17 + rnd() * 2 * Math.max(0, 1 / rate - 17)) {
      const u = 15 + rnd() * 11, h = terrain.heading(z);
      const z1 = HOUSE.side * Math.cos(h) + HOUSE.front * Math.abs(Math.sin(h)) + 2.6;
      const pad = {
        side, z0: z - z1, z1: z + z1,
        u0: cols.filter(c => c <= u - HOUSE.front).pop() ?? cols[0],
        u1: cols.find(c => c >= u + HOUSE.back),
        y: terrain.heightLocal(side * u, z),
      };
      terrain.houses.push({ u: side * u, z, side, y: pad.y, pad });
    }
  }
  terrain.pads = terrain.houses.map(h => h.pad); // after sampling: plots never stack on each other
}

// The background state of a Brazilian road, on top of the scripted hazards: clusters of small
// potholes, bulges and sunken stretches (all felt through the suspension), plus surface-only wear
// for the track builder to draw: patches, crack fields and long tears, shredded truck tyres and
// roadkill with urubus waiting. `route.wear` scales it (Dutra ~0.8 .. BR-319 1.8).
function roadWear(terrain, route, rnd, blocked) {
  const wear = route.wear ?? 1;
  if (wear <= 0) return;
  const lane = () => (rnd() < 0.5 ? -1 : 1) * LANE_OFFSET + (rnd() - 0.5) * 2.6;
  const free = z => !blocked(z) && !terrain.segmentAt(z);
  for (let z = 30; z < terrain.length - 25; z += (7 + rnd() * 12) / wear) {
    if (!free(z)) continue;
    const r = rnd();
    if (r < 0.34) {
      // a family of small potholes (panelinhas)
      const u0 = lane(), n = 1 + Math.floor(rnd() * 3 * wear);
      for (let k = 0; k < n; k++) {
        const rr = 0.25 + rnd() * 0.35, u = Math.max(-ROAD_HALF + rr, Math.min(ROAD_HALF - rr, u0 + (rnd() - 0.5) * 1.6));
        terrain.addFeature({ type: 'pothole', kind: 'wear', minor: true, z: z + (rnd() - 0.5) * 2.5, u, r: rr, depth: 0.04 + rnd() * 0.05 });
      }
    } else if (r < 0.46) {
      terrain.addFeature({ type: 'bulge', minor: true, z, u: lane(), r: 0.7 + rnd() * 0.9, h: 0.05 + rnd() * 0.07 * wear });
    } else if (r < 0.52) {
      terrain.addFeature({ type: 'dip', minor: true, z, w: 2 + rnd() * 3, depth: 0.05 + rnd() * 0.06 * wear });
    } else if (r < 0.76) {
      terrain.decals.push({ kind: 'patch', z, u: lane() * 0.9, w: 0.8 + rnd() * 1.8, l: 1 + rnd() * 3, rot: (rnd() - 0.5) * 0.5, fresh: rnd() < 0.4, seed: rnd() });
    } else if (r < 0.9) {
      terrain.decals.push({ kind: rnd() < 0.55 ? 'alligator' : 'tear', z, u: lane() * 0.8, w: 1.5 + rnd() * 2.5, l: 2 + rnd() * 5, rot: (rnd() - 0.5) * 0.6, seed: rnd() });
    } else {
      terrain.decals.push({ kind: 'tyre', z, u: (rnd() - 0.5) * ROAD_HALF * 1.8, rot: rnd() * 6.28, seed: rnd() });
    }
  }
  // roadkill every few hundred metres, with urubus on the shoulder
  for (let z = 120 + rnd() * 100; z < terrain.length - 60; z += (180 + rnd() * 200) / wear) {
    if (!free(z)) continue;
    const side = rnd() < 0.5 ? -1 : 1;
    terrain.decals.push({ kind: 'roadkill', z, u: side * (ROAD_HALF - 1 - rnd() * 2), rot: rnd() * 6.28, seed: rnd() });
    for (let k = 0, n = 1 + Math.floor(rnd() * 3); k < n; k++) terrain.decals.push({ kind: 'urubu', z: z + (rnd() - 0.5) * 4, u: side * (ROAD_HALF + 0.6 + rnd() * 1.5), rot: rnd() * 6.28, seed: rnd() });
  }
}

function addPothole(terrain, type, z, u, rnd, scale, spawns) {
  const p = POTHOLES[type];
  const r = (p.r[0] + rnd() * (p.r[1] - p.r[0])) * scale;
  const f = { type: 'pothole', kind: type, z, u: Math.max(-ROAD_HALF + r * 0.6, Math.min(ROAD_HALF - r * 0.6, u)), r, depth: p.depth * Math.sqrt(scale), sz: p.sz, water: p.water };
  if (rnd() < 0.12 && type !== 'pothole_picnic') f.painted = true;
  terrain.addFeature(f);
  if (type !== 'pothole_s' || rnd() < 0.15) spawns.push({ type, z, u: f.u, r: f.r, feature: f, branch: type === 'pothole_m' && rnd() < 0.35, warn: rnd() < 0.25 });
  return f;
}

function placeOne(terrain, type, z, rnd, scale, spawns, lanePos) {
  if (POTHOLES[type]) {
    let u = lanePos();
    if (type === 'cratera' || type === 'pothole_picnic') u = (rnd() < 0.5 ? -1 : 1) * (1 + rnd() * 2.5);
    addPothole(terrain, type, z, u, rnd, scale, spawns);
    return;
  }
  switch (type) {
    case 'lombada': {
      const f = { type: 'bump', z, w: 1.1 * Math.min(scale, 1.6), h: 0.12 * Math.min(scale, 1.8), painted: rnd() < 0.8 };
      terrain.addFeature(f);
      spawns.push({ type, z, feature: f, warn: rnd() < 0.6 });
      break;
    }
    case 'tartarugas': spawns.push({ type, z }); break;
    case 'dirt': case 'mud': {
      const len = 35 + rnd() * 40;
      if (!terrain.segmentAt(z) && !terrain.segmentAt(z + len)) terrain.segments.push({ type, z0: z, z1: z + len });
      break;
    }
    default:
      spawns.push({ type, z, u: lanePos(), side: rnd() < 0.5 ? -1 : 1, seed: rnd() });
  }
}

// A flooded pothole with fish in it brings a sign of its own, on its side of the road: where another
// sign meant for z goes instead, so that neither hides the other.
export function clearOfFish(terrain, z, side) {
  const taken = at => terrain.features.some(f => f.kind === 'pothole_fish' && (f.u >= 0 ? 1 : -1) === side && Math.abs(f.z - at) < 9);
  for (let i = 0; i < 12 && taken(z); i++) z += 7;
  return z;
}
