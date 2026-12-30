import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Wheels for the models that ship without any (and the procedural cars): one vertex-coloured mesh
// for tyre and steel rim, plus the hubcap, which can come off. Both faces are alike, so one
// geometry serves either side of the car.
const wheelGeos = new Map();
export function wheelGeometry(radius, width) {
  const key = `${radius}|${width}`;
  if (wheelGeos.has(key)) return wheelGeos.get(key);
  const lathe = (half, color) => {
    // half profile [share of the radius, share of the half width] from the outer face to the middle,
    // mirrored: a closed ring, no gap for daylight between rim and tyre
    const pts = [...half, ...half.slice(0, -1).reverse().map(([r, x]) => [r, -x])].map(([r, x]) => new THREE.Vector2(r * radius, x * width / 2));
    const g = new THREE.LatheGeometry(pts.reverse(), 28).toNonIndexed(); // from -x to +x: faces out
    const n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    return g;
  };
  const tyre = lathe([[0.6, 0.72], [0.66, 0.92], [0.76, 1], [0.88, 0.97], [0.96, 0.84], [0.995, 0.66], [1, 0.3], [1, 0]], 0x1a1a1b);
  const rim = lathe([[0.001, 0.7], [0.16, 0.7], [0.2, 0.52], [0.44, 0.44], [0.52, 0.6], [0.58, 0.86], [0.64, 0.9], [0.64, 0]], 0x5b5e62);
  const g = mergeGeometries([tyre, rim]);
  g.rotateZ(Math.PI / 2);
  wheelGeos.set(key, g);
  return g;
}
