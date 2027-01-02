// The alien and the Cristo: one or two draw calls each, a sane size, no broken numbers; and the cards
// that stand in front of a billboard are taken out of the landscape.
import assert from 'node:assert/strict';
import * as THREE from 'three';

// canvases and images the modules make on loading or building
const ctx = new Proxy({}, { get: (_, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => ({})), set: () => true });
globalThis.document ??= { createElement: () => ({ getContext: () => ctx, width: 0, height: 0 }) };
globalThis.Image ??= class {};

function look(group) {
  let meshes = 0, tris = 0;
  group.updateMatrixWorld(true);
  group.traverse(o => {
    if (!o.isMesh) return;
    meshes++; const p = o.geometry.attributes.position; tris += (o.geometry.index?.count ?? p.count) / 3;
    for (const a of Object.values(o.geometry.attributes)) for (const v of a.array) if (!Number.isFinite(v)) throw new Error('not a number in ' + o.type);
  });
  return { meshes, tris, size: new THREE.Box3().setFromObject(group).getSize(new THREE.Vector3()) };
}

const { cristo } = await import('../src/world/cristo.js');
const c = look(cristo());
assert.ok(c.meshes === 2 && c.tris < 9000, `Cristo: ${c.meshes} meshes, ${c.tris} triangles`);
const body = new THREE.Box3().setFromObject(cristo().children[0]).getSize(new THREE.Vector3());
assert.ok(body.x > 30 && body.x < 38 && body.y > 36 && body.y < 46, `Cristo: ${body.x.toFixed(0)} by ${body.y.toFixed(0)} m`);

const { createServer } = await import('vite'); // the other modules import pictures
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { et } = await vite.ssrLoadModule('/src/world/props.js');
  const g = et(), e = look(g);
  assert.ok(e.meshes === 2 && e.tris < 9000, `alien: ${e.meshes} meshes, ${e.tris} triangles`);
  assert.ok(e.size.y > 1.2 && e.size.y < 1.7, `alien: ${e.size.y.toFixed(2)} m tall`);
  g.userData.rock(3); look(g);

  const { goat } = await vite.ssrLoadModule('/src/world/props.js');
  for (const coat of [0, 1, 2]) {
    const g = goat({ coat }), near = look(g), far = look(goat({ coat, far: true })), box = new THREE.Box3().setFromObject(g);
    assert.ok(near.tris < 9000 && far.tris < near.tris / 5, `goat: ${near.tris} triangles, ${far.tris} from afar`);
    assert.ok(Math.abs(box.min.y) < 0.02 && near.size.y > 0.95 && near.size.y < 1.3, `goat: feet at ${box.min.y.toFixed(3)}, ${near.size.y.toFixed(2)} m tall`);
    assert.ok(g.userData.legs.length === 4 && g.userData.head && g.userData.tail, 'the parts that move');
  }

  const { floraCard, clearBoards } = await vite.ssrLoadModule('/src/world/flora.js');
  const land = new THREE.Group(), inst = new THREE.InstancedMesh(floraCard('taquara').children[0].geometry, new THREE.MeshBasicMaterial(), 4), m = new THREE.Matrix4();
  // on the board, in front of it, behind it, and far down the road
  [[12, 100], [13, 94], [12, 112], [12, 160]].forEach(([x, z], i) => inst.setMatrixAt(i, m.makeScale(8, 8, 8).setPosition(x, 0, z)));
  land.add(inst);
  assert.equal(clearBoards(land, [new THREE.Vector3(12, 0, 100)]), 2);
  const left = []; for (let i = 0; i < inst.count; i++) { inst.getMatrixAt(i, m); left.push(m.elements[14]); }
  assert.deepEqual(left.sort((a, b) => a - b), [112, 160]);
} finally { await vite.close(); }
console.log('figures ok');
process.exit(0);
