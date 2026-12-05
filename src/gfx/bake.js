// Bake a multi-mesh prop group into one vertex-colored geometry, then scatter it as an
// InstancedMesh: one draw call per prop type no matter how many trees line the road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const bakedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
// vegetation: keeps its authored normals (soft crowns) and is visible from both sides (fronds)
const smoothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });

export function bakeGroup(group) {
  group.updateMatrixWorld(true);
  const geos = [];
  group.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    let g = o.geometry.clone();
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(o.matrixWorld);
    const c = o.material.color || new THREE.Color(1, 1, 1);
    const e = o.material.emissive && o.material.emissiveIntensity > 0.5 ? o.material.emissive : null;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    const pre = g.attributes.color; // geometry that already carries painted colours
    for (let i = 0; i < n; i++) {
      const pr = pre ? pre.getX(i) : 1, pg = pre ? pre.getY(i) : 1, pb = pre ? pre.getZ(i) : 1;
      col[i * 3] = (e ? Math.min(1, c.r + e.r) : c.r) * pr; col[i * 3 + 1] = (e ? Math.min(1, c.g + e.g) : c.g) * pg; col[i * 3 + 2] = (e ? Math.min(1, c.b + e.b) : c.b) * pb;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    geos.push(g);
  });
  return mergeGeometries(geos, false);
}

export function scatter(scene, group, transforms, { shadows = true, smooth = false } = {}) {
  if (!transforms.length) return null;
  const geo = bakeGroup(group);
  const mesh = new THREE.InstancedMesh(geo, smooth ? smoothMat : bakedMat, transforms.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  transforms.forEach((t, i) => {
    p.set(t.x, t.y, t.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot || 0);
    s.setScalar(t.scale || 1);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return mesh;
}
