// Potholes are painted on the road mesh's own triangles: at every quality each hole is covered
// from edge to edge, by faces the road mesh has too, so the road can never show inside a hole.
import assert from 'node:assert/strict';
import { Terrain, mulberry32, EDGE } from '../src/world/terrain.js';
import { planLayout } from '../src/world/layout.js';
import { sampleGrid, roadColumns, roadPatch, ROAD_CHUNK } from '../src/world/groundPhysics.js';
import { PRESETS } from '../src/quality.js';
import { ROUTES } from '../src/data/routes.js';

// one number per face: its corners, in order, at the precision the graphics card gets
const f32 = new Float32Array(9), bits = new Uint32Array(f32.buffer);
const face = (p, i, k) => {
  for (let c = 0; c < 9; c++) f32[c] = p[i[k + (c / 3 | 0)] * 3 + c % 3];
  let a = 0x811c9dc5, b = 0x1234567;
  for (let c = 0; c < 9; c++) { a = Math.imul(a ^ bits[c], 0x01000193); a ^= a >>> 15; b = Math.imul(b ^ bits[c], 0x5bd1e995); b ^= b >>> 13; }
  return (a >>> 0) * 0x200000 + (b >>> 11);
};
let holes = 0, buried = 0;
for (const route of ROUTES) {
  const t = new Terrain(route, 7);
  planLayout(t, route, mulberry32(7));
  for (const q of Object.values(PRESETS)) {
    const cols = roadColumns(q.roadStep), road = new Set();
    for (let z = t.start; z < t.end; z += ROAD_CHUNK) {
      const s = sampleGrid(t, z, Math.min(t.end, z + ROAD_CHUNK), q.roadDz, cols);
      for (let k = 0; k < s.idx.length; k += 3) road.add(face(s.pos, s.idx, k));
    }
    for (const f of t.features) {
      if (f.type !== 'pothole') continue;
      holes++;
      const ru = 1.75 * f.r, rz = ru / Math.sqrt(f.sz || 1);
      const p = roadPatch(t, q.roadDz, cols, f.u - ru, f.u + ru, f.z - rz, f.z + rz);
      let area = 0, uMin = 1e9, uMax = -1e9, zMin = 1e9, zMax = -1e9;
      for (let i = 0; i < p.at.length; i += 2) { uMin = Math.min(uMin, p.at[i]); uMax = Math.max(uMax, p.at[i]); zMin = Math.min(zMin, p.at[i + 1]); zMax = Math.max(zMax, p.at[i + 1]); }
      assert.ok(uMin <= Math.max(-EDGE, f.u - ru) + 1e-6 && uMax >= Math.min(EDGE, f.u + ru) - 1e-6, `${route.id} ${q.name}: hole cut off across the road`);
      assert.ok(zMin <= Math.max(t.start, f.z - rz) + 1e-6 && zMax >= Math.min(t.end, f.z + rz) - 1e-6, `${route.id} ${q.name}: hole cut off along the road`);
      for (let k = 0; k < p.idx.length; k += 3) {
        assert.ok(road.has(face(p.pos, p.idx, k)), `${route.id} ${q.name}: hole at ${f.z.toFixed(0)} m has a face the road does not`);
        const [a, b, c] = [0, 1, 2].map(n => p.idx[k + n] * 2);
        area += Math.abs((p.at[b] - p.at[a]) * (p.at[c + 1] - p.at[a + 1]) - (p.at[c] - p.at[a]) * (p.at[b + 1] - p.at[a + 1])) / 2;
        // how far the road stood over the bowl that used to be drawn on its own grid
        const u = (p.at[a] + p.at[b] + p.at[c]) / 3, z = (p.at[a + 1] + p.at[b + 1] + p.at[c + 1]) / 3;
        buried = Math.max(buried, (p.pos[p.idx[k] * 3 + 1] + p.pos[p.idx[k + 1] * 3 + 1] + p.pos[p.idx[k + 2] * 3 + 1]) / 3 - t.heightLocal(u, z));
      }
      assert.ok(Math.abs(area - (uMax - uMin) * (zMax - zMin)) < 1e-3, `${route.id} ${q.name}: gap or overlap inside a hole`);
    }
  }
}
assert.ok(holes > 500, `only ${holes} holes checked`);
console.log(`all pothole checks passed (${holes} holes; the road bridges bowls by up to ${buried.toFixed(2)} m)`);
