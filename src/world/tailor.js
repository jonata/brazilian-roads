// Cuts clothes from a body mesh. Works on plain arrays so it can be tested without a renderer.
//
// Coordinates: the T-posed body scaled to height 1, feet at y = 0, facing +z, left arm along +x
// (1 unit is about 1.72 m, 0.006 is a centimetre).
//
// A garment is the patch of body surface it covers, cut cleanly along its hems and moved off the
// skin: a shirt falls straight from the chest and shoulder blades, trousers from the thighs, sleeves
// round out into tubes. It keeps the body's bone weights, so it follows every animation.

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

// Texture rows (v from top to bottom, 0..1): each garment part wraps once around in u,
// with the front centred on u = 0.25 and the back on u = 0.75.
export const ROWS = { torso: [0, 0.25], legs: [0.25, 0.5], sleeves: [0.5, 0.6875], vest: [0.6875, 0.9375], shoes: [0.9375, 1] };
export const SPAN = { torso: [0.46, 0.9], legs: [0, 0.6], sleeves: [0.06, 0.42], vest: [0.46, 0.9], shoes: [0, 0.14] };
const PART = { torso: 0, legs: 1, sleeves: 2, vest: 3, shoes: 4 };
const uAround = a => { const u = a / TAU + 0.25; return u - Math.floor(u); };
const rowV = (row, x) => { const [v0, v1] = ROWS[row], [a, b] = SPAN[row]; return lerp(v1, v0, Math.min(1, Math.max(0, (x - a) / (b - a)))); };

// Weld a body: positions [x,y,z...] already scaled, 4 bones per vertex, triangles.
export function weld(position, skinIndex, skinWeight, index, joints) {
  const map = new Map(), remap = [], verts = [];
  for (let i = 0; i < position.length / 3; i++) {
    const p = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    const key = p.map(v => Math.round(v * 4000)).join();
    let k = map.get(key);
    if (k === undefined) {
      const w = [];
      for (let j = 0; j < 4; j++) if (skinWeight[i * 4 + j] > 0.001) w.push([skinIndex[i * 4 + j], skinWeight[i * 4 + j]]);
      map.set(key, k = verts.length);
      verts.push({ p, w });
    }
    remap.push(k);
  }
  const tris = [];
  for (let t = 0; t < index.length; t += 3) {
    const a = remap[index[t]], b = remap[index[t + 1]], c = remap[index[t + 2]];
    if (a !== b && b !== c && a !== c) tris.push([a, b, c]);
  }
  const body = { verts, tris, remap, joints };
  body.profile = measure(body);
  return body;
}

const NT = 36, NH = 100; // angle and height bins
const bin = h => Math.min(NH - 1, Math.max(0, Math.floor(h * NH)));

// Radius tables: torso(h, angle), each leg(h, angle), sleeve radius along x.
function measure({ verts, joints }) {
  const tables = { torso: new Float32Array(NT * NH), leg: new Float32Array(NT * NH) };
  let zs = 0, n = 0;
  for (const { p } of verts) if (p[1] > 0.6 && p[1] < 0.75 && Math.abs(p[0]) < 0.09) { zs += p[2]; n++; }
  const cz = zs / n;
  // the leg's centre at each height
  const sum = Array.from({ length: NH }, () => [0, 0, 0, 0, 0]); // min x, max x, min z, max z, seen
  for (const { p } of verts) {
    if (p[1] > 0.47 || p[0] < 0) continue;
    const s = sum[bin(p[1])];
    if (!s[4]) { s[0] = s[1] = p[0]; s[2] = s[3] = p[2]; s[4] = 1; }
    s[0] = Math.min(s[0], p[0]); s[1] = Math.max(s[1], p[0]); s[2] = Math.min(s[2], p[2]); s[3] = Math.max(s[3], p[2]);
  }
  const centre = sum.map(s => (s[4] ? [(s[0] + s[1]) / 2, (s[2] + s[3]) / 2] : null));
  // the foot points forward: from the ankle down keep the shin's centre
  for (let i = 5; i >= 0; i--) centre[i] = centre[6];
  for (let i = 6; i < NH; i++) centre[i] ||= centre[i - 1];
  // above the crotch the axis stays where the thighs put it
  for (let i = 44; i < NH; i++) centre[i] = centre[44];
  const c2 = centre.map((_, i) => [0, 1].map(k => { let a = 0, m = 0; for (let j = -3; j <= 3; j++) if (centre[i + j]) { a += centre[i + j][k]; m++; } return a / m; }));
  const put = (tab, h, a, r) => { const i = bin(h) * NT + Math.floor((a / TAU + 1) * NT) % NT; tab[i] = Math.max(tab[i], r); };
  for (const { p } of verts) {
    const ax = Math.abs(p[0]);
    if (p[1] > 0.44 && p[1] < 0.8 && ax < joints.shoulderX * 1.05) put(tables.torso, p[1], Math.atan2(p[0], p[2] - cz), Math.hypot(p[0], p[2] - cz));
    if (p[1] < 0.5 && p[1] > 0.04) { const c = c2[bin(p[1])]; put(tables.leg, p[1], Math.atan2(ax - c[0], p[2] - c[1]), Math.hypot(ax - c[0], p[2] - c[1])); }
  }
  // arm: greatest radius around the shoulder-wrist line, along x
  const arm = new Float32Array(NH);
  for (const { p } of verts) {
    const ax = Math.abs(p[0]);
    if (ax > joints.shoulderX && ax < joints.wristX && p[1] > 0.7) arm[bin(ax)] = Math.max(arm[bin(ax)], Math.hypot(p[1] - joints.armY, p[2] - joints.armZ));
  }
  for (const t of [tables.torso, tables.leg]) fill(t);
  // foot outline seen from above, and its instep, along z: the last a shoe is built on
  const NZ = 24, lo = new Float32Array(NZ).fill(9), hi = new Float32Array(NZ).fill(-9), top = new Float32Array(NZ);
  for (const { p } of verts) if (p[0] > 0 && p[1] < 0.05) { const i = Math.min(NZ - 1, Math.max(0, Math.floor((p[2] + 0.08) / 0.18 * NZ))); lo[i] = Math.min(lo[i], p[0]); hi[i] = Math.max(hi[i], p[0]); top[i] = Math.max(top[i], p[1]); }
  const used = [...lo.keys()].filter(i => hi[i] > lo[i] + 0.004), end = used.at(-1);
  const last = z => {
    let c = 0, w = 0, t = 0, n = 0;
    const at = (z + 0.08) / 0.18 * NZ - 0.5;
    for (const i of used) { const k = Math.exp(-((i - Math.min(at, end)) ** 2) / 2.5); c += k * (lo[i] + hi[i]) / 2; w += k * (hi[i] - lo[i]) / 2; t += k * top[i]; n += k; }
    return { c: c / n, w: w / n, t: t / n };
  };
  const toe = (end + 1) / NZ * 0.18 - 0.08;
  return { cz, last, toe, centre: c2, arm, ...tables };
}

// Fill empty bins from their neighbours, then blur a little around and along.
function fill(t) {
  for (let pass = 0; pass < 6; pass++) for (let h = 0; h < NH; h++) for (let a = 0; a < NT; a++) {
    const i = h * NT + a;
    if (t[i]) continue;
    const n = [h * NT + (a + 1) % NT, h * NT + (a + NT - 1) % NT, Math.max(0, h - 1) * NT + a, Math.min(NH - 1, h + 1) * NT + a].map(j => t[j]).filter(Boolean);
    if (n.length) t[i] = Math.max(...n);
  }
}
const blur = (t, passes) => {
  let s = t;
  for (let k = 0; k < passes; k++) {
    const o = new Float32Array(s.length);
    for (let h = 0; h < NH; h++) for (let a = 0; a < NT; a++) o[h * NT + a] = (2 * s[h * NT + a] + s[h * NT + (a + 1) % NT] + s[h * NT + (a + NT - 1) % NT] + s[Math.max(0, h - 1) * NT + a] + s[Math.min(NH - 1, h + 1) * NT + a]) / 6;
    s = o;
  }
  return s;
};
// Cloth falls from the widest point above it, drawing in by `taper` per centimetre-ish bin.
function hang(t, top, taper) {
  const o = Float32Array.from(t);
  for (let h = top - 1; h >= 0; h--) for (let a = 0; a < NT; a++) o[h * NT + a] = Math.max(o[h * NT + a], o[(h + 1) * NT + a] * (1 - taper));
  return blur(o, 3);
}
function sample(t, h, a) {
  const y = Math.min(NH - 1.001, Math.max(0, h * NH - 0.5)), x = ((a / TAU + 1) * NT - 0.5 + NT) % NT;
  const y0 = Math.floor(y), x0 = Math.floor(x), fy = y - y0, fx = x - x0, x1 = (x0 + 1) % NT, y1 = Math.min(NH - 1, y0 + 1);
  return lerp(lerp(t[y0 * NT + x0 % NT], t[y0 * NT + x1], fx), lerp(t[y1 * NT + x0 % NT], t[y1 * NT + x1], fx), fy);
}

// Keep the part of a patch where f(p) >= 0, cutting triangles along the edge.
function clip(verts, tris, f) {
  const val = verts.map(v => f(v.p)), cut = new Map(), out = [];
  const edge = (a, b) => {
    const key = a < b ? a * 1e6 + b : b * 1e6 + a;
    if (cut.has(key)) return cut.get(key);
    const t = val[a] / (val[a] - val[b]), A = verts[a], B = verts[b], w = new Map();
    for (const [i, x] of A.w) w.set(i, x * (1 - t));
    for (const [i, x] of B.w) w.set(i, (w.get(i) || 0) + x * t);
    const list = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), s = list.reduce((m, x) => m + x[1], 0);
    verts.push({ p: A.p.map((x, i) => lerp(x, B.p[i], t)), w: list.map(([i, x]) => [i, x / s]) });
    val.push(0);
    cut.set(key, verts.length - 1);
    return verts.length - 1;
  };
  for (const t of tris) {
    const poly = [];
    for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3];
      if (val[a] >= 0) poly.push(a);
      if (val[a] >= 0 !== val[b] >= 0 && val[a] !== 0 && val[b] !== 0) poly.push(edge(a, b));
    }
    for (let i = 2; i < poly.length; i++) if (poly[0] !== poly[i - 1] && poly[i - 1] !== poly[i] && poly[0] !== poly[i]) out.push([poly[0], poly[i - 1], poly[i]]);
  }
  return out;
}

function normals(verts, tris) {
  const n = verts.map(() => [0, 0, 0]);
  for (const [a, b, c] of tris) {
    const A = verts[a].p, B = verts[b].p, C = verts[c].p;
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [a, b, c]) for (let k = 0; k < 3; k++) n[i][k] += f[k];
  }
  for (const v of n) { const l = Math.hypot(...v) || 1; v[0] /= l; v[1] /= l; v[2] /= l; }
  return n;
}

// What a garment covers: a list of cuts, each >= 0 inside.
//   top:      { hem, sleeve | strap, neck, slope }   sleeve = |x| where it ends, strap = the same as
//             a fraction of the shoulder's |x| (sleeveless)
//   trousers: { waist, hem }
//   shoes:    { top }          gloves: from the wrist out
const reach = (g, joints) => g.sleeve ?? g.strap * joints.shoulderX;
function cuts(g, joints) {
  if (g.kind === 'trousers') return [p => g.waist - p[1], p => p[1] - g.hem, p => 0.2 - Math.abs(p[0])];
  if (g.kind === 'shoes') return [p => g.top - p[1]];
  if (g.kind === 'gloves') return [p => Math.abs(p[0]) - joints.wristX + 0.014];
  const neck = p => g.neck - (p[2] + 0.02) * g.slope - p[1];
  return [p => p[1] - g.hem, p => (p[1] < 0.66 ? 1 : reach(g, joints) - Math.abs(p[0])), neck, ...(g.open ? [p => (p[2] < 0 ? 1 : Math.abs(p[0]) - g.open)] : [])];
}

function shape(body, g, verts) {
  const { joints: J, profile: R } = body;
  const ease = g.ease ?? 0.006;
  if (g.kind === 'trousers') {
    const legs = hang(R.leg, 44, g.taper ?? 0.012);
    return (p, n) => {
      const s = Math.sign(p[0]) || 1, c = R.centre[bin(p[1])];
      const x = Math.abs(p[0]) - c[0], z = p[2] - c[1], r = Math.hypot(x, z) || 1e-4, a = Math.atan2(x, z);
      const low = 1 - smooth(0.4, 0.47, p[1]);
      const flare = (g.flare ?? 0) * (1 - smooth(g.hem, g.hem + 0.25, p[1]));
      const R1 = Math.max(r, lerp(r, Math.max(sample(legs, p[1], a), g.minR ?? 0.045), g.loose ?? 0.8)) + ease + flare;
      const o = [0, 1, 2].map(k => p[k] + n[k] * (ease + (p[1] > 0.52 ? (g.belt ?? 0) : 0)));
      const q = [s * Math.max(0.003, c[0] + x / r * R1), p[1], c[1] + z / r * R1];
      return [0, 1, 2].map(k => lerp(o[k], q[k], low));
    };
  }
  if (g.kind === 'shoes') return (p, n) => {
    const o = [p[0] + n[0] * ease, Math.max(-0.002, p[1] + n[1] * ease), p[2] + n[2] * ease];
    // forward of the ankle the shoe takes the shape of a last: no toes, a rounded cap, a flat sole
    const k = smooth(-0.015, 0.02, p[2]);
    if (!k) return o;
    const s = Math.sign(p[0]) || 1, L = R.last(p[2]), tip = R.toe + ease, cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.min(p[2], tip) - (tip - 0.035)) / 0.035) ** 2));
    const x = Math.abs(p[0]) - L.c, w = (L.w + ease) * (0.6 + 0.4 * cap), t = (Math.min(L.t, 0.05) + ease * 1.2) * (0.6 + 0.4 * cap);
    const a = Math.atan2(p[1] - 0.012, x), c = Math.cos(a), d = Math.sin(a);
    const q = [s * (L.c + w * Math.sign(c) * Math.abs(c) ** 0.7), d > 0 ? 0.012 + (t - 0.012) * d ** 0.8 : -0.002, Math.min(tip, o[2])];
    return o.map((v, i) => lerp(v, q[i], k));
  };
  if (g.kind === 'gloves') return (p, n) => p.map((x, k) => x + n[k] * ease);
  const torso = hang(R.torso, 78, g.taper ?? 0.005);
  return (p, n) => {
    const ax = Math.abs(p[0]);
    const o = [0, 1, 2].map(k => p[k] + n[k] * ease);
    // body of the garment
    const wT = (1 - smooth(0.7, 0.785, p[1])) * (1 - smooth(J.shoulderX * 1.0, J.shoulderX * 1.25, ax));
    if (wT > 0) {
      const z = p[2] - R.cz, r = Math.hypot(p[0], z) || 1e-4, a = Math.atan2(p[0], z);
      const tuck = g.tuck ? 1 - smooth(g.hem, g.hem + 0.05, p[1]) : 0;
      let q = Math.max(r, lerp(r, sample(torso, p[1], a), g.loose ?? 0.9)) + ease;
      q = lerp(q, r + 0.002, tuck);
      if (!g.tuck) q += (g.flare ?? 0.004) * (1 - smooth(g.hem, g.hem + 0.12, p[1]));
      o[0] = lerp(o[0], p[0] / r * q, wT); o[2] = lerp(o[2], R.cz + z / r * q, wT);
    }
    // sleeves: from the armhole out they round into a tube
    const wS = smooth(J.shoulderX * 1.05, J.shoulderX * 1.05 + 0.05, ax);
    if (wS > 0) {
      const y = p[1] - J.armY, z = p[2] - J.armZ, r = Math.hypot(y, z) || 1e-4;
      let tube = 0; for (let i = -2; i <= 2; i++) tube += R.arm[bin(ax) + i] || R.arm[bin(ax)]; tube /= 5;
      const end = smooth(reach(g, J) - 0.06, reach(g, J), ax);
      const q = Math.max(r, lerp(r, tube * (g.sleeveFit ?? 1.12), 0.75)) + ease + (g.cuff ?? 0.006) * end;
      o[1] = lerp(o[1], J.armY + y / r * q, wS); o[2] = lerp(o[2], J.armZ + z / r * q, wS);
      o[0] = lerp(o[0], p[0], wS); // no drift along the arm
    }
    return o;
  };
}

// Slack in the cloth that the silhouette shows: bunching at the elbows, knees and ankles.
function slack(body, g, p) {
  if (!g.bunch) return 0;
  const J = body.joints, wave = (x, f, ph) => Math.sin(x * f + ph);
  if (g.kind === 'trousers') {
    const a = Math.atan2(Math.abs(p[0]) - J.hipX, p[2]);
    const knee = 1 - smooth(0.02, 0.09, Math.abs(p[1] - J.kneeY)), ankle = 1 - smooth(g.hem, g.hem + 0.1, p[1]);
    return g.bunch * (wave(p[1], 170, a * 1.5) * Math.max(ankle, knee * 0.6));
  }
  const ax = Math.abs(p[0]), a = Math.atan2(p[1] - J.armY, p[2] - J.armZ);
  if (ax < J.shoulderX * 1.2) return g.bunch * 0.4 * wave(p[1], 90, p[0] * 40) * (1 - smooth(g.hem, g.hem + 0.12, p[1]));
  const elbow = 1 - smooth(0.02, 0.08, Math.abs(ax - J.elbowX)), cuff = smooth(reach(g, J) - 0.07, reach(g, J), ax);
  return g.bunch * wave(ax, 190, a * 1.4) * Math.max(elbow, cuff);
}

// Cut one garment. Returns { position, normal, uv, skinIndex, skinWeight, index } (arrays).
export function cutGarment(body, g) {
  const J0 = body.joints;
  const verts = body.verts.map(v => ({ p: v.p, w: v.w }));
  let tris = body.tris;
  for (const f of cuts(g, body.joints)) tris = clip(verts, tris, f);
  // a shirt tail hangs from the waist: the thighs swing under it instead of carrying it along
  if (!g.kind && J0.pelvis !== undefined) for (const v of verts) {
    const k = 0.75 * (1 - smooth(0.52, 0.57, v.p[1]));
    if (!k || !v.w.some(([i]) => J0.thighs.includes(i))) continue;
    const w = new Map(); let moved = 0;
    for (const [i, x] of v.w) { const m = J0.thighs.includes(i) ? x * k : 0; w.set(i, x - m); moved += m; }
    w.set(J0.pelvis, (w.get(J0.pelvis) || 0) + moved);
    v.w = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const s = v.w.reduce((m, x) => m + x[1], 0); v.w = v.w.map(([i, x]) => [i, x / s]);
  }
  // compact
  const ids = new Map(), V = [], T = tris.map(t => t.map(i => { if (!ids.has(i)) { ids.set(i, V.length); V.push({ ...verts[i], p: verts[i].p }); } return ids.get(i); }));
  // neighbours and open edges
  const nearSet = V.map(() => new Set()), count = new Map();
  for (const t of T) for (let i = 0; i < 3; i++) {
    const a = t[i], b = t[(i + 1) % 3]; nearSet[a].add(b); nearSet[b].add(a);
    const key = a < b ? a * 1e6 + b : b * 1e6 + a, e = count.get(key);
    if (e) e.n++; else count.set(key, { n: 1, a, b });
  }
  const rim = [...count.values()].filter(e => e.n === 1), onRim = new Set(rim.flatMap(e => [e.a, e.b]));
  const near = nearSet.map(s => [...s]);
  // muscles, navel and toes melt away before the cloth is moved off the skin
  const skin = V.map(v => v.p);
  const relax = (pts, k, keep) => {
    for (let it = 0; it < k; it++) pts = pts.map((p, i) => {
      const nb = near[i], k2 = nb.length;
      if (!k2 || keep(i)) return p;
      let x = 0, y = 0, z = 0;
      for (let j = 0; j < k2; j++) { const q = pts[nb[j]]; x += q[0]; y += q[1]; z += q[2]; }
      return [(p[0] + x / k2) / 2, (p[1] + y / k2) / 2, (p[2] + z / k2) / 2];
    });
    return pts;
  };
  const isRim = i => onRim.has(i);
  // an edge is one even curve: each hem point settles between its two neighbours along the hem
  const beside = new Map();
  for (const e of rim) for (const [i, j] of [[e.a, e.b], [e.b, e.a]]) { if (!beside.has(i)) beside.set(i, []); beside.get(i).push(j); }
  const even = (pts, k) => { for (let it = 0; it < k; it++) { const q = pts.slice(); for (const [i, js] of beside) if (js.length === 2) q[i] = pts[i].map((x, c) => (2 * x + pts[js[0]][c] + pts[js[1]][c]) / 4); pts = q; } return pts; };
  const n0 = normals(V, T), fit = shape(body, g, V);
  let P = V.map((v, i) => fit(v.p, n0[i]));
  P = relax(even(P, 24), g.relax ?? 10, isRim);
  // relaxing shrinks: push back out wherever the cloth came closer to the skin than its ease
  const least = (g.ease ?? 0.006) * 0.75;
  for (let pass = 0; pass < 2; pass++) {
    P = P.map((p, i) => {
      if (g.kind === 'shoes' && skin[i][2] > -0.015) return p;
      const d = (p[0] - skin[i][0]) * n0[i][0] + (p[1] - skin[i][1]) * n0[i][1] + (p[2] - skin[i][2]) * n0[i][2];
      return d < least ? p.map((x, k) => x + n0[i][k] * (least - d)) : p;
    });
    P = pass ? even(P, 6) : relax(P, 2, isRim);
  }
  V.forEach((v, i) => (v.p = P[i]));
  const n1 = normals(V, T);
  V.forEach((v, i) => { const s = slack(body, g, skin[i]); if (s) v.p = v.p.map((x, k) => x + n1[i][k] * s); });

  // hems turn in toward the skin, collars stand up and fold over
  const extra = [];
  const ring = (edges, make) => { const m = new Map(); const id = i => { if (!m.has(i)) { m.set(i, V.length); const p = make(i); V.push({ p, w: V[i].w, like: V[i].like ?? i }); skin.push(skin[i]); } return m.get(i); }; return edges.map(e => { const a = id(e.a), b = id(e.b); T.push([e.b, e.a, a], [e.b, a, b]); return { a, b }; }); };
  const neckRim = rim.filter(e => g.collar && [e.a, e.b].every(i => skin[i][1] > 0.78 && Math.abs(skin[i][0]) < 0.075));
  const hemRim = rim.filter(e => !neckRim.includes(e));
  ring(hemRim, i => V[i].p.map((x, k) => lerp(x, skin[i][k], 0.7)));
  if (neckRim.length) {
    const c = [0, 0]; for (const e of neckRim) { c[0] += V[e.a].p[2]; c[1]++; } const nz = c[0] / c[1];
    const out = (p, d, up) => { const l = Math.hypot(p[0], p[2] - nz) || 1; return [p[0] + p[0] / l * d, p[1] + up, p[2] + (p[2] - nz) / l * d]; };
    const from = T.length;
    // open at the throat
    const strip = neckRim.filter(e => ![e.a, e.b].some(i => V[i].p[2] > nz && Math.abs(V[i].p[0]) < (g.throat ?? 0.009)));
    const stand = ring(strip, i => out(V[i].p, -0.001, g.collar));
    const fold = ring(stand, i => out(V[i].p, 0.005, 0.0005));
    ring(fold, i => out(V[i].p, 0.012, -g.collar * 1.5));
    for (let t = from; t < T.length; t++) extra[t] = true;
  }

  // unwrap: every triangle belongs to one part, vertices split where parts or the wrap meet
  const J = body.joints, R = body.profile, N = normals(V, T);
  const out = { position: [], normal: [], uv: [], skinIndex: [], skinWeight: [], index: [] }, made = new Map();
  const vest = g.row === 'vest';
  // prints map to the hung cloth, flat across chest and back: u follows x between the sides, whose
  // distance is measured at each height (above the armholes it stays as wide as the chest)
  const side = new Float32Array(NH);
  for (const v of V) if (Math.abs(v.p[0]) < J.shoulderX * 1.15 && v.p[1] < 0.77) side[bin(v.p[1])] = Math.max(side[bin(v.p[1])], Math.abs(v.p[0]));
  for (let i = 1; i < NH; i++) side[i] ||= side[i - 1];
  for (let i = NH - 2; i >= 0; i--) side[i] ||= side[i + 1];
  const wide = Float32Array.from(side, (_, i) => { let m = 0; for (let j = -2; j <= 2; j++) m += side[Math.min(NH - 1, Math.max(0, i + j))]; return m / 5; });
  const flat = p => { const a = Math.asin(Math.max(-1, Math.min(1, p[0] / wide[bin(p[1])]))) / TAU; return p[2] >= R.cz ? 0.25 + a : ((0.75 - a) % 1 + 1) % 1; };
  T.forEach((t, ti) => {
    const c = [0, 1, 2].map(k => (skin[t[0]][k] + skin[t[1]][k] + skin[t[2]][k]) / 3), s = c[0] < 0 ? -1 : 1;
    const part = g.kind === 'trousers' ? 'legs' : g.kind === 'shoes' || g.kind === 'gloves' ? 'shoes' : !vest && Math.abs(c[0]) > J.shoulderX * 1.02 ? 'sleeves' : vest ? 'vest' : 'torso';
    const uv = t.map(i => {
      const p = V[i].p;
      if (extra[ti]) return [uAround(Math.atan2(p[0], p[2] + 0.02)), rowV(part, 0.895)];
      if (part === 'legs') { const k = R.centre[bin(p[1])]; return [uAround(Math.atan2(p[0] * s - k[0], p[2] - k[1])), rowV('legs', p[1])]; }
      if (g.kind === 'gloves') return [0.25, rowV('shoes', 0.1)]; // the boots' leather
      if (part === 'shoes') return [Math.min(1, Math.max(0, (p[2] + 0.08) / 0.18)), rowV('shoes', p[1])];
      if (part === 'sleeves') return [uAround(Math.atan2(p[1] - J.armY, p[2] - J.armZ)), rowV('sleeves', Math.abs(p[0]))];
      return [flat(p), rowV(part, p[1])];
    });
    if (part !== 'shoes' && Math.max(uv[0][0], uv[1][0], uv[2][0]) - Math.min(uv[0][0], uv[1][0], uv[2][0]) > 0.5) for (const q of uv) if (q[0] < 0.5) q[0] += 1;
    // a vertex is shared by the triangles of one part, on one leg, on the same side of the wrap
    const tag = (PART[part] * 2 + (part === 'legs' && s < 0 ? 1 : 0)) * 2 + (extra[ti] ? 1 : 0);
    for (let k = 0; k < 3; k++) {
      const i = t[k], key = (i * 32 + tag) * 2 + (uv[k][0] >= 1 ? 1 : 0);
      if (!made.has(key)) {
        made.set(key, out.position.length / 3);
        out.position.push(...V[i].p); out.normal.push(...N[i]); out.uv.push(uv[k][0], 1 - uv[k][1]);
        for (let j = 0; j < 4; j++) { out.skinIndex.push(V[i].w[j]?.[0] ?? 0); out.skinWeight.push(V[i].w[j]?.[1] ?? 0); }
      }
      out.index.push(made.get(key));
    }
  });
  return out;
}

// Which of the body's own triangles stay visible under these garments: skin well inside a garment
// is dropped (it can't poke through, and costs nothing).
export function visibleSkin(body, index, garments, margin = 0.02) {
  const fs = garments.map(g => cuts(g, body.joints));
  const hidden = body.verts.map(v => fs.some(list => list.every(f => f(v.p) > margin)));
  const out = [];
  for (let t = 0; t < index.length; t += 3) if (!(hidden[body.remap[index[t]]] && hidden[body.remap[index[t + 1]]] && hidden[body.remap[index[t + 2]]])) out.push(index[t], index[t + 1], index[t + 2]);
  return out;
}

// Is this point of the skin under the garment?
export const covers = (body, g, p) => cuts(g, body.joints).every(f => f(p) >= 0);

export function merge(parts) {
  const out = { position: [], normal: [], uv: [], skinIndex: [], skinWeight: [], index: [] };
  for (const p of parts) {
    const base = out.position.length / 3;
    for (const k of Object.keys(out)) for (const x of p[k]) out[k].push(k === 'index' ? x + base : x);
  }
  return out;
}
