// Pure road/terrain math: centerline, height field with potholes, bumps and segments.
// Shared by the visual meshes, the physics trimeshes and the AI.

export const ROAD_HALF = 6;      // asphalt half width (two 4 m lanes + shoulders)
export const LANE_OFFSET = 2.2;  // center of each lane from the centerline
export const EDGE = 7;           // where the road mesh ends and terrain begins
export const WORLD_HALF = 70;    // terrain half width
export const RAIL = 1.9;         // guard rail of a mountain road: metres out from the asphalt's edge
export const ROCK = 3;           // foot of its rock wall, same measure

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// A road down a mountain: legs that cross the slope one way, then the other, joined by tight bends
// (inner radius ~14 m). The road stays a function of z, so a leg turns at most ~58 degrees off it.
function switchbacks(t, rnd) {
  const keys = [[t.start, 0], [62, 0]];
  let z = 62, dir = rnd() < 0.5 ? -1 : 1, cur = 0;
  while (z < t.end) {
    const h = dir * (0.86 + rnd() * 0.16);
    z += Math.abs(h - cur) * 34;
    keys.push([z, h]);
    z += 22 + rnd() * 38;
    keys.push([z, h]);
    cur = h; dir = -dir;
  }
  return keys;
}

export class Terrain {
  constructor(route, seed = 1) {
    this.route = route;
    this.length = route.length;
    this.start = -60;
    this.end = route.length + 80;
    const rnd = mulberry32(seed * 9973 + route.length);
    this.buildCurve(rnd, route.curves ?? 1);
    this.hills = [
      { a: (2.5 + rnd() * 3) * (route.hilly ?? 1), f: 1 / (200 + rnd() * 100), p: rnd() * 6 },
      { a: (0.8 + rnd()) * Math.sqrt(route.hilly ?? 1), f: 1 / (70 + rnd() * 30), p: rnd() * 6 },
    ];
    this.features = [];   // potholes / bumps / bulges / dips: {type, z, u, r, depth, ...}
    this.decals = [];     // surface-only wear: patches, cracks, tyre shreds, roadkill
    this.wear = route.wear ?? 1; // how worn out the asphalt is (ruts, waves, broken edges)
    this.segments = [];   // {type:'dirt'|'mud'|'flood'|'obras', z0, z1}
    this.pads = [];       // level building plots: {side, u0, u1, z0, z1, y} (u as distance from the centerline)
    this.creeks = null;   // dry creeks crossing under a sertão road (caatinga.js)
    this.bucket = new Map(); // z-bucket index of features for fast height lookup
    if (route.forest) this.plantForest(seed);
  }

  // The road as a heading profile: straights, bends that ease into a target heading and S-bends,
  // integrated into the centerline (x as a function of z, so |heading| stays under ~52°). Bend
  // sharpness is capped (radius ~45 m) so the inner edge of the 14 m road never pinches.
  // `k` scales how winding the route is (a highway ~0.6, a serra 1.4).
  buildCurve(rnd, k) {
    const mountain = this.route.mountain;
    const keys = mountain ? switchbacks(this, rnd) : [[this.start, 0], [110, 0]];
    let z = 110, cur = 0;
    let first = true;
    while (!mountain && z < this.end) {
      z += first ? 30 + rnd() * 40 : (50 + rnd() * 150) / (0.4 + k * 0.6); // the first bend comes early
      first = false;
      keys.push([z, cur]);
      const mag = Math.min(0.9, (0.22 + rnd() * 0.6) * k);
      let target = (rnd() < 0.5 ? -1 : 1) * mag;
      if (Math.abs(cur) > 0.25 && rnd() < 0.55) target = -Math.sign(cur) * mag; // S-bend
      else if (Math.abs(cur) > 0.25 && rnd() < 0.4) target = 0;                 // straighten out
      z += Math.max(40 + rnd() * 80, Math.abs(target - cur) * 70);
      keys.push([z, target]);
      cur = target;
    }
    const n = Math.ceil(this.end - this.start) + 3;
    this.curveZ0 = this.start;
    this.hTab = new Float32Array(n);
    this.xTab = new Float32Array(n);
    this.sTab = new Float32Array(n);
    let ki = 0;
    for (let i = 0; i < n; i++) {
      const zz = this.start + i;
      while (ki < keys.length - 2 && keys[ki + 1][0] < zz) ki++;
      const [z0, h0] = keys[ki], [z1, h1] = keys[Math.min(ki + 1, keys.length - 1)];
      this.hTab[i] = h0 + (h1 - h0) * smooth(z0, z1, zz);
      if (i > 0) {
        const hm = (this.hTab[i] + this.hTab[i - 1]) / 2;
        this.xTab[i] = this.xTab[i - 1] + Math.tan(hm);
        this.sTab[i] = this.sTab[i - 1] + 1 / Math.cos(hm);
      }
    }
    if (mountain) this.wallTable(keys);
    // the start line sits at x = 0
    const x0 = this.tab(this.xTab, 0), s0 = this.tab(this.sTab, 0);
    for (let i = 0; i < n; i++) { this.xTab[i] -= x0; this.sTab[i] -= s0; }
  }

  tab(t, z) {
    const f = Math.min(t.length - 1.001, Math.max(0, z - this.curveZ0)), i = Math.floor(f), a = f - i;
    return t[i] * (1 - a) + t[i + 1] * a;
  }

  // Which side the mountain is on, along the route: +1 on the +u side, -1 on the other, passing
  // through 0 in the middle of each switchback. A leg heading +x comes down with the slope above it
  // on its +x side, the next one the other way round.
  wallTable(keys) {
    this.wTab = new Float32Array(this.hTab.length);
    let ki = 0;
    for (let i = 0; i < this.wTab.length; i++) {
      const z = this.start + i;
      while (ki < keys.length - 2 && keys[ki + 1][0] < z) ki++;
      const [z0, h0] = keys[ki], [z1, h1] = keys[ki + 1] || keys[ki], mid = (z0 + z1) / 2;
      const a = Math.sign(h0 || h1), b = Math.sign(h1 || h0); // the first straight belongs to the first leg
      this.wTab[i] = a + (b - a) * smooth(mid - 16, mid + 16, z);
    }
  }

  // The forest of the Amazon routes stands on both sides of a cleared verge. Three plots per route
  // have been cut down to twice the depth and more.
  plantForest(seed) {
    this.forestSeed = seed * 3.7;
    this.clearings = [0.2, 0.47, 0.76].map((at, i) => ({
      z: this.length * (at + 0.05 * vnoise(seed * 1.3, i * 7.1)), side: (seed + i) % 2 ? 1 : -1, len: 52 + 12 * vnoise(seed * 2.1, i * 3.3), depth: 27 + 5 * vnoise(seed, i * 5.7),
    }));
    // length of the edge itself, for whatever is laid along it: in and out of the plots
    this.edgeS = {};
    for (const side of [-1, 1]) {
      const tab = (this.edgeS[side] = new Float32Array(this.hTab.length));
      for (let i = 1; i < tab.length; i++) {
        const z = this.start + i;
        tab[i] = tab[i - 1] + Math.hypot(this.arc(z) - this.arc(z - 1), this.forestEdge(side, z) - this.forestEdge(side, z - 1));
      }
    }
  }

  edgeLength(side, z) {
    const lo = this.start, hi = this.start + this.hTab.length - 1;
    return this.tab(this.edgeS[side], Math.min(hi, Math.max(lo, z))) + Math.min(0, z - lo) + Math.max(0, z - hi);
  }

  // Distance from the centreline to the first plants of the forest.
  forestEdge(side, z) {
    let e = 14.4 + 1.5 * vnoise(z * 0.045, side * 7.7 + this.forestSeed) + 0.8 * vnoise(z * 0.21, side * 3.1 + this.forestSeed);
    for (const c of this.clearings) if (c.side === side) e += c.depth * smooth(c.len / 2 + 9, c.len / 2 - 9, Math.abs(z - c.z));
    return e;
  }

  // How much of a rock wall (0..1) or of a drop (0..-1) stands beside the road on the side of `u`.
  cliff(u, z) { return this.wTab ? Math.sign(u) * this.tab(this.wTab, z) : 0; }

  // Height of the rock wall's top edge above the road.
  wallHeight(z) { return 9.5 + 3.5 * vnoise(z * 0.035, 8.3) + 1.6 * vnoise(z * 0.13, 2.9); }

  // Lateral centerline offset at distance z.
  cx(z) { return this.tab(this.xTab, z); }

  // Heading (radians around Y) of the road at z: the direction of travel is +Z.
  heading(z) { return this.tab(this.hTab, z); }

  // Distance driven along the road up to z (longer than z in bends): texture coordinates.
  arc(z) { return this.tab(this.sTab, z); }

  // World x of the point `u` metres to the side of the centerline (perpendicular distance), at z.
  // Every placement goes through here so the road keeps its width in bends.
  xAt(u, z) { return this.cx(z) + u / Math.cos(this.heading(z)); }

  hill(z) {
    let y = 0;
    for (const h of this.hills) y += h.a * Math.sin(z * h.f + h.p);
    return y;
  }

  // How far into a flooded stretch: 0 on dry road, 1 from 8 m inside either end.
  sunk(seg, z) { return smooth(seg.z0, seg.z0 + 8, z) * (1 - smooth(seg.z1 - 8, seg.z1, z)); }

  floodLevel(seg) { return this.hill((seg.z0 + seg.z1) / 2) - 0.08; }

  base(z) {
    let y = this.hill(z);
    // still water lies level: so does the road under it, easing back to its slope on either side
    for (const s of this.segments) if (s.type === 'flood' && z > s.z0 - 30 && z < s.z1 + 30) {
      y += (this.hill((s.z0 + s.z1) / 2) - y) * smooth(s.z0 - 30, s.z0, z) * (1 - smooth(s.z1, s.z1 + 30, z));
    }
    if (!this.route.mountain) return y;
    const s = Math.max(0, this.arc(z) - 60); // a level grid, then downhill all the way
    return y - (s * s / (s + 40)) * this.route.mountain.grade;
  }

  addFeature(f) {
    this.features.push(f);
    const r = f.r || f.w || 1;
    for (let b = Math.floor((f.z - r) / 10); b <= Math.floor((f.z + r) / 10); b++) {
      if (!this.bucket.has(b)) this.bucket.set(b, []);
      this.bucket.get(b).push(f);
    }
  }

  segmentAt(z) {
    for (const s of this.segments) if (z >= s.z0 && z <= s.z1) return s;
    return null;
  }

  // Height at road-local coords (u lateral from centerline, z along route).
  heightLocal(u, z) {
    let y = this.base(z);
    const au = Math.abs(u);
    if (au > ROAD_HALF) {
      // shoulder → shallow ditch → rolling field rising away from the road
      const t = au - ROAD_HALF;
      if (this.route.avenue) return y + 0.18 * smooth(0.95, 1.5, t); // level sidewalks behind a kerb a car can climb
      y += -0.25 * smooth(0, 1.5, t) + 0.25 * smooth(2.5, 6, t) + (this.wTab ? 0 : Math.max(0, t - 6) * 0.12);
      // the shoulder sits a few centimetres below the asphalt: dropping a wheel off the edge hurts
      y -= this.wear * 0.085 * (1 - smooth(0.25, 1.4, t)) * (0.7 + 0.3 * vnoise(z * 0.3, 4.2));
      y += vnoise(u * 0.08, z * 0.08) * 1.2 * smooth(6, 20, t);
      if (this.wTab) {
        const m = this.cliff(u, z);
        if (m > 0) y += m * (this.wallHeight(z) * smooth(ROCK + 1.3, ROCK + 6.5, t) + 4 * smooth(9, 24, t) - Math.max(0, t - 24) * 0.6); // over a rounded crest, not up for ever: the leg above is not far
        else y += m * (9 * smooth(RAIL + 0.6, 9, t) + Math.max(0, t - 9) * 0.8);
        y -= (1 - Math.abs(m)) * Math.max(0, t - 11) * 0.45; // the spur outside a bend falls away too
      }
      const low = this.segmentAt(z);
      if (low?.type === 'flood') y -= this.sunk(low, z) * 0.45 * (1 - smooth(4, 10, t)); // the hollow is wider than the road
      if (this.creeks) y -= this.creek(u, z);
      return this.pads.length ? this.level(u, z, y) : y;
    }
    // road crown
    y += 0.06 * (1 - (au / ROAD_HALF) ** 2);
    const w = this.wear;
    if (w > 0) {
      // wheel ruts pressed in by loaded trucks, deeper where the asphalt is tired
      const tired = 0.45 + 0.55 * (vnoise(3.1, z * 0.02) * 0.5 + 0.5);
      for (const lane of [-LANE_OFFSET, LANE_OFFSET]) for (const side of [-0.85, 0.85]) {
        const d = u - lane - side;
        y -= w * 0.03 * tired * Math.exp(-(d * d) / 0.07);
      }
      // settled, wavy asphalt and a crumbling edge
      y += w * (vnoise(u * 0.35, z * 0.11) * 0.03 + vnoise(u * 0.9 + 7, z * 0.45) * 0.01);
      y -= w * 0.03 * smooth(ROAD_HALF - 0.6, ROAD_HALF, au) * (0.5 + 0.5 * vnoise(z * 0.7, 1.7));
    }
    const seg = this.segmentAt(z);
    if (seg) {
      const fade = smooth(seg.z0, seg.z0 + 8, z) * (1 - smooth(seg.z1 - 8, seg.z1, z));
      if (seg.type === 'dirt') y += fade * (vnoise(u * 0.9, z * 0.7) * 0.07 + vnoise(u * 0.3, z * 0.25) * 0.08);
      if (seg.type === 'mud') y += fade * (-0.12 + vnoise(u * 1.2, z * 0.5) * 0.05 - 0.07 * Math.exp(-((au - LANE_OFFSET) ** 2) / 0.3));
      if (seg.type === 'flood') y -= this.sunk(seg, z) * 0.45;
    }
    const list = this.bucket.get(Math.floor(z / 10));
    if (list) {
      for (const f of list) {
        const dz = z - f.z;
        if (f.type === 'bump') {
          if (Math.abs(dz) < f.w) y += f.h * Math.cos((dz / f.w) * Math.PI * 0.5) ** 2 * (1 - smooth(ROAD_HALF - 0.6, ROAD_HALF, au));
          continue;
        }
        if (f.type === 'dip') { // a sunken stretch across the road
          if (Math.abs(dz) < f.w) y -= f.depth * Math.cos((dz / f.w) * Math.PI * 0.5) ** 2;
          continue;
        }
        if (f.type === 'bulge') { // asphalt pushed up by roots or heat
          const d2 = Math.hypot(u - f.u, dz * 0.8);
          if (d2 < f.r) y += f.h * smooth(f.r, 0, d2);
          continue;
        }
        const du = u - f.u;
        const d = Math.sqrt(du * du + dz * dz * (f.sz || 1));
        if (d < f.r) {
          // flat-bottomed bowl with a fairly sharp lip: the lip is what hurts
          y -= f.depth * smooth(f.r, f.r * 0.72, d) + f.depth * 0.25 * smooth(f.r * 0.7, 0, d);
        }
      }
    }
    return y;
  }

  // How deep a dry creek has cut the ground at (u, z). The bed winds away from the road on both
  // sides and dives under it in a culvert: road and shoulder stay whole.
  creek(u, z) {
    if (!this.creeks) return 0;
    const au = Math.abs(u);
    if (au < ROAD_HALF + 1.8) return 0;
    for (const c of this.creeks) {
      if (Math.abs(z - c.z) > c.reach) continue;
      const mid = c.z + 6 * vnoise(u * 0.05, c.seed) * smooth(ROAD_HALF + 2, 26, au);
      return c.depth * smooth(c.w, c.w * 0.35, Math.abs(z - mid)) * smooth(ROAD_HALF + 1.8, ROAD_HALF + 3, au);
    }
    return 0;
  }

  // Cut and fill for the building plots: flat inside, eased back into the slope around them.
  level(u, z, y) {
    let sum = 0, wy = 0, top = 0;
    for (const p of this.pads) {
      if (u * p.side < 0 || z < p.z0 - 5 || z > p.z1 + 5) continue;
      const au = Math.abs(u);
      const out = Math.hypot(Math.max(0, p.u0 - au, (au - p.u1) * 0.6), Math.max(0, p.z0 - z, z - p.z1) * 0.5);
      const w = 1 - smooth(0, 2.5, out);
      const k = w / (1.001 - w); // a plot's own flat outweighs its neighbour's slope
      sum += k; wy += k * p.y; top = Math.max(top, w);
    }
    return sum > 0 ? y + (wy / sum - y) * top : y;
  }

  // Nothing asked to keep off the plots stands on the banks of a pond either.
  padAt(u, z, margin = 0) {
    return this.pads.find(p => { const m = p.pond && margin >= 1 ? margin + 5 : margin; return u * p.side > 0 && Math.abs(u) > p.u0 - m && Math.abs(u) < p.u1 + m && z > p.z0 - m && z < p.z1 + m; }) || null;
  }

  // Road-local coordinates for a world position (u: perpendicular distance from the centerline).
  toLocal(x, z) {
    return { u: (x - this.cx(z)) * Math.cos(this.heading(z)), z };
  }

  height(x, z) {
    return this.heightLocal(this.toLocal(x, z).u, z);
  }

  featureAt(u, z, margin = 0.3) {
    const list = this.bucket.get(Math.floor(z / 10));
    if (!list) return null;
    for (const f of list) {
      if (f.type === 'bump' || f.type === 'dip') { if (Math.abs(z - f.z) < f.w + margin) return f; continue; }
      const du = u - f.u, dz = z - f.z;
      if (du * du + dz * dz < (f.r + margin) ** 2) return f;
    }
    return null;
  }

  // Everything in [z0, z1] the AI should care about.
  featuresBetween(z0, z1) {
    const out = [];
    for (let b = Math.floor(z0 / 10); b <= Math.floor(z1 / 10); b++) {
      const list = this.bucket.get(b);
      if (list) for (const f of list) if (f.z >= z0 && f.z <= z1 && !out.includes(f)) out.push(f);
    }
    return out;
  }
}
