// Things laid on the ground: painted lines cross the road square to it on curves and lie on its
// surface, and no dune edge hangs above the ground it stands on or reaches the asphalt.
import assert from 'node:assert/strict';
import { Terrain, ROAD_HALF } from '../src/world/terrain.js';
import { mound, moundTop, roadStrip } from '../src/world/drape.js';
import { ROUTES } from '../src/data/routes.js';

for (const route of ROUTES) {
  const t = new Terrain(route, 7);
  for (let z = 60; z < t.length; z += 37) {
    const p = roadStrip(t, z, 0.5, ROAD_HALF - 0.3).attributes, n = p.position.count;
    for (let i = 0; i < n; i++) {
      const l = t.toLocal(p.position.getX(i), p.position.getZ(i));
      assert.ok(Math.abs(l.u) < ROAD_HALF, `${route.id} ${z}: line leaves the road`);
      const over = p.position.getY(i) - t.heightLocal(l.u, l.z);
      assert.ok(over > -0.02 && over < 0.06, `${route.id} ${z}: line ${over.toFixed(3)} m off the surface`);
      assert.ok(p.normal.getY(i) > 0.5, `${route.id} ${z}: line faces down`);
    }
    for (const side of [-1, 1]) {
      const geo = mound(t, side * 38, z, { yaw: z, rx: 100, rz: 50, h: 15 }), m = geo.attributes, ix = geo.index.array;
      // the faces too, not only their corners
      for (let i = 0; i < ix.length; i += 3) for (const [a, b, c] of [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2], [1, 1, 0], [0, 1, 1], [1, 0, 1]]) {
        const w = a + b + c, at = k => (m.position.array[ix[i] * 3 + k] * a + m.position.array[ix[i + 1] * 3 + k] * b + m.position.array[ix[i + 2] * 3 + k] * c) / w;
        const l = t.toLocal(at(0), at(2));
        if (Math.abs(l.u) < ROAD_HALF + 5) assert.ok(at(1) < t.heightLocal(l.u, l.z), `${route.id} ${z}: dune face over the verge`);
      }
      for (let i = 0; i < m.position.count; i++) {
        const l = t.toLocal(m.position.getX(i), m.position.getZ(i)), over = m.position.getY(i) - t.heightLocal(l.u, l.z);
        if (Math.abs(l.u) < ROAD_HALF + 3) assert.ok(over < 0, `${route.id} ${z}: dune over the road`);
        if (i >= m.position.count - 24) assert.ok(over < 0, `${route.id} ${z}: dune edge in the air`);
      }
    }
  }
}
// what is planted on a dune stands on its sand, and only dunes that cover a spot raise it
{
  const t = new Terrain(ROUTES.find(r => r.landmark === 'dunes'), 7);
  let over = 0;
  for (let z = 80; z < t.length; z += 90) for (const side of [-1, 1]) {
    const geo = mound(t, side * 50, z, { yaw: z, rx: 70, rz: 40, h: 12 }), p = geo.attributes.position.array, ix = geo.index.array;
    for (let i = 0; i < ix.length; i += 9) {
      const at = k => (p[ix[i] * 3 + k] + p[ix[i + 1] * 3 + k] + p[ix[i + 2] * 3 + k]) / 3;
      const top = moundTop(geo, at(0), at(2));
      // the faces overlap a little where the dune dives under the verge; elsewhere the match is exact
      if (at(1) > t.height(at(0), at(2))) { assert.ok(Math.abs(top - at(1)) < 0.01, `planted ${(top - at(1)).toFixed(2)} m off the sand`); over++; }
    }
    assert.equal(moundTop(geo, t.xAt(side * 50, z), z + 200), -Infinity);
  }
  assert.ok(over > 1000, `only ${over} spots on dunes`);
}
console.log('all drape checks passed');
