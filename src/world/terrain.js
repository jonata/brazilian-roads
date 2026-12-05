// Pure road/terrain math: centerline, height field with potholes, bumps and segments.
// Shared by the visual meshes, the physics trimeshes and the AI.

export const ROAD_HALF = 6;      // asphalt half width (two 4 m lanes + shoulders)
export const LANE_OFFSET = 2.2;  // center of each lane from the centerline
export const EDGE = 7;           // where the road mesh ends and terrain begins
export const WORLD_HALF = 70;    // terrain half width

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

function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export class Terrain {
  constructor(route, seed = 1) {
    this.route = route;
    this.length = route.length;
    this.start = -60;
    this.end = route.length + 80;
    const rnd = mulberry32(seed * 9973 + route.length);
    this.curve = [
      { a: 14 + rnd() * 10, f: 1 / (260 + rnd() * 120), p: rnd() * 6 },
      { a: 6 + rnd() * 6, f: 1 / (110 + rnd() * 60), p: rnd() * 6 },
    ];
    this.hills = [
      { a: 2.5 + rnd() * 3, f: 1 / (200 + rnd() * 100), p: rnd() * 6 },
      { a: 0.8 + rnd(), f: 1 / (70 + rnd() * 30), p: rnd() * 6 },
    ];
    this.features = [];   // potholes / bumps: {type, z, u, r, depth, ...}
    this.segments = [];   // {type:'dirt'|'mud'|'flood'|'obras', z0, z1}
    this.bucket = new Map(); // z-bucket index of features for fast height lookup
  }

  // Lateral centerline offset at distance z (flattened near the start line).
  cx(z) {
    const ramp = smooth(0, 120, z);
    let x = 0;
    for (const c of this.curve) x += c.a * Math.sin(z * c.f + c.p) - c.a * Math.sin(c.p);
    return x * ramp;
  }

  // Heading (radians around Y) of the road at z: the direction of travel is +Z.
  heading(z) {
    return Math.atan2(this.cx(z + 1) - this.cx(z - 1), 2);
  }

  base(z) {
    let y = 0;
    for (const h of this.hills) y += h.a * Math.sin(z * h.f + h.p);
    return y;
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
      y += -0.25 * smooth(0, 1.5, t) + 0.25 * smooth(2.5, 6, t) + Math.max(0, t - 6) * 0.12;
      y += vnoise(u * 0.08, z * 0.08) * 1.2 * smooth(6, 20, t);
      return y;
    }
    // road crown
    y += 0.06 * (1 - (au / ROAD_HALF) ** 2);
    const seg = this.segmentAt(z);
    if (seg) {
      const fade = smooth(seg.z0, seg.z0 + 8, z) * (1 - smooth(seg.z1 - 8, seg.z1, z));
      if (seg.type === 'dirt') y += fade * (vnoise(u * 0.9, z * 0.7) * 0.07 + vnoise(u * 0.3, z * 0.25) * 0.08);
      if (seg.type === 'mud') y += fade * (-0.12 + vnoise(u * 1.2, z * 0.5) * 0.05 - 0.07 * Math.exp(-((au - LANE_OFFSET) ** 2) / 0.3));
      if (seg.type === 'flood') y -= fade * 0.45;
    }
    const list = this.bucket.get(Math.floor(z / 10));
    if (list) {
      for (const f of list) {
        const dz = z - f.z;
        if (f.type === 'bump') {
          if (Math.abs(dz) < f.w) y += f.h * Math.cos((dz / f.w) * Math.PI * 0.5) ** 2 * (1 - smooth(ROAD_HALF - 0.6, ROAD_HALF, au));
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

  // Road-local coordinates for a world position (approximate, fine for gentle curves).
  toLocal(x, z) {
    return { u: x - this.cx(z), z };
  }

  height(x, z) {
    return this.heightLocal(x - this.cx(z), z);
  }

  featureAt(u, z, margin = 0.3) {
    const list = this.bucket.get(Math.floor(z / 10));
    if (!list) return null;
    for (const f of list) {
      if (f.type === 'bump') { if (Math.abs(z - f.z) < f.w + margin) return f; continue; }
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
