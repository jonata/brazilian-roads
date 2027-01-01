// Bake a multi-mesh prop group into one vertex-colored geometry, then scatter it as an
// InstancedMesh: one draw call per prop type no matter how many trees line the road.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const bakedMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true });
// vegetation: keeps its authored normals (soft crowns) and is visible from both sides (fronds)
const smoothMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });

export function bakeGroup(group, filter = null) {
  group.updateMatrixWorld(true);
  const geos = [];
  group.traverse(o => {
    if (!o.isMesh || !o.visible || (filter && !filter(o))) return;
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

// The same baked copy as a model for scatterGLB, which splits it into culled chunks and can swap in
// a simpler one far away.
export function bakedModel(group, { smooth = false } = {}) {
  return new THREE.Group().add(new THREE.Mesh(bakeGroup(group), smooth ? smoothMat : bakedMat));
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

// Textured GLB prop scattered along the road: one InstancedMesh per part and 200 m chunk (the
// pipeline merges parts per material, so a model is a handful of draw calls per chunk).
// The model is normalised first: base on the ground, centred, scaled to `height` metres (or
// `length` metres along its longest side); `grounded: false` keeps the model's own origin instead,
// for buildings whose foundations belong below ground. Cut-out foliage gets alpha testing instead of blending.
export function scatterGLB(parent, model, transforms, { height = null, length = null, shadows = true, yaw = 0, pitch = 0, far = null, lods = null, chunk = 150, grounded = true } = {}) {
  if (!model || !transforms.length) return [];
  // with `far` (the simplified copy) every chunk gets both versions; `lods` collects them for
  // updateLods() to switch by camera distance
  if (far && lods) {
    const chunks = new Map();
    const near = scatterGLB(parent, model, transforms, { height, length, shadows, yaw, pitch, chunk });
    const farM = scatterGLB(parent, far, transforms, { height, length, shadows: false, yaw, pitch, chunk });
    for (const [m, isFar] of [...near.map(m => [m, false]), ...farM.map(m => [m, true])]) {
      const key = m.userData.chunk;
      if (!chunks.has(key)) chunks.set(key, { center: m.userData.center, near: [], far: [] });
      chunks.get(key)[isFar ? 'far' : 'near'].push(m);
      m.visible = !isFar;
    }
    lods.push(...chunks.values());
    return near.concat(farM);
  }
  // `pitch` tips the model over (a tyre lying flat): measured with the tilt applied
  const rx0 = model.rotation.x;
  model.rotation.x = rx0 + pitch;
  model.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(model);
  const size = bb.getSize(new THREE.Vector3()), center = bb.getCenter(new THREE.Vector3());
  const k = height ? height / size.y : length ? length / Math.max(size.x, size.z) : 1;
  const norm = new THREE.Matrix4().makeRotationY(yaw)
    .multiply(new THREE.Matrix4().makeScale(k, k, k))
    .multiply(grounded ? new THREE.Matrix4().makeTranslation(-center.x, -bb.min.y, -center.z) : new THREE.Matrix4());
  const meshes = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  model.traverse(o => {
    if (!o.isMesh) return;
    const local = norm.clone().multiply(o.matrixWorld);
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mt of mats) {
      if (mt.transparent && mt.map) { mt.transparent = false; mt.alphaTest = 0.45; mt.depthWrite = true; mt.side = THREE.DoubleSide; }
    }
    // one InstancedMesh per `chunk` metres of road so chunks behind the camera or in the fog are culled
    const chunks = new Map();
    for (const t of transforms) { const c = Math.floor(t.z / chunk); if (!chunks.has(c)) chunks.set(c, []); chunks.get(c).push(t); }
    for (const [key, list] of chunks) {
      const inst = new THREE.InstancedMesh(o.geometry, o.material, list.length);
      list.forEach((t, i) => {
        p.set(t.x, t.y, t.z);
        q.setFromAxisAngle(up, t.rot || 0);
        s.setScalar(t.scale || 1);
        inst.setMatrixAt(i, m.compose(p, q, s).multiply(local));
      });
      inst.castShadow = shadows;
      inst.receiveShadow = !mats[0].userData.unshaded;
      inst.computeBoundingSphere();
      inst.userData.chunk = key;
      inst.userData.center = list.reduce((a, t) => a.set(a.x + t.x / list.length, 0, a.z + t.z / list.length), new THREE.Vector3());
      parent.add(inst);
      meshes.push(inst);
    }
  });
  model.rotation.x = rx0;
  model.updateMatrixWorld(true);
  return meshes;
}

// Near chunks show the full models (and cast shadows), far ones the simplified copies.
export function updateLods(lods, camPos, dist) {
  const d2 = dist * dist;
  for (const c of lods) {
    const near = (c.center.x - camPos.x) ** 2 + (c.center.z - camPos.z) ** 2 < d2;
    for (const m of c.near) m.visible = near;
    for (const m of c.far) m.visible = !near;
  }
}

// One draw call for the plain parts of a static prop (signs, stalls, booths): untextured,
// non-glowing meshes are merged into one vertex-coloured mesh; textured or glowing parts (sign
// faces, lamps) stay as they are. Call before the prop is placed.
export function mergePlain(group) {
  // glowing = a lit emissive colour (three's default intensity is 1 with a black emissive)
  const glows = mt => mt.emissiveIntensity > 0.5 && mt.emissive?.getHex() !== 0;
  // parts that move later (a barrier arm, a flash, a horse's legs) are marked userData.keep
  const kept = m => { for (let o = m; o && o !== group; o = o.parent) if (o.userData.keep) return true; return false; };
  const plain = m => !m.isSkinnedMesh && !m.isInstancedMesh && m.material?.isMeshStandardMaterial && !m.material.map && !m.material.transparent && !glows(m.material) && !kept(m);
  const parts = [];
  group.traverse(o => { if (o.isMesh && plain(o)) parts.push(o); });
  if (parts.length < 2) return group;
  const geo = bakeGroup(group, plain);
  for (const o of parts) o.parent.remove(o);
  const m = new THREE.Mesh(geo, bakedMat);
  m.castShadow = true; m.receiveShadow = true;
  group.add(m);
  return group;
}


// Fold the small instanced meshes of a built track (a sign variant placed twice, three bunting
// colours, a kiosk...) into static merged meshes: one per material, shadow flag and `chunk` metres
// of road. Each of those meshes was a draw call of its own however few vertices it had; merged
// they still cull by chunk. Meshes switched by updateLods() and large ones stay instanced.
export function consolidate(group, { chunk = 600, maxVerts = 6000 } = {}) {
  const lodMeshes = new Set((group.userData.lods || []).flatMap(c => [...c.near, ...c.far]));
  group.updateMatrixWorld(true);
  const toGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map(), done = [];
  const m = new THREE.Matrix4(), w = new THREE.Matrix4();
  for (const o of [...group.children]) {
    if (!o.isInstancedMesh || lodMeshes.has(o) || o.instanceColor || o.morphTargetInfluences || Array.isArray(o.material)) continue;
    if (o.geometry.attributes.position.count * o.count > maxVerts) continue;
    const base = floatCopy(o.geometry);
    const sig = Object.keys(base.attributes).sort().join(',');
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      w.multiplyMatrices(toGroup, o.matrixWorld).multiply(m);
      const g = base.clone().applyMatrix4(w);
      g.computeBoundingBox();
      const c = Math.floor((g.boundingBox.min.z + g.boundingBox.max.z) / 2 / chunk);
      const key = `${o.material.uuid}|${o.castShadow}|${sig}|${c}`;
      if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, receive: o.receiveShadow, order: o.renderOrder, geos: [] });
      buckets.get(key).geos.push(g);
    }
    done.push(o);
  }
  for (const o of done) group.remove(o);
  for (const b of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(b.geos, false), b.material);
    mesh.castShadow = b.cast; mesh.receiveShadow = b.receive; mesh.renderOrder = b.order;
    mesh.geometry.computeBoundingSphere();
    group.add(mesh);
  }
  return { removed: done.length, added: buckets.size };
}

// Non-indexed float copy of a geometry: quantised (normalised integer) attributes would clamp
// once moved to world coordinates.
function floatCopy(geo) {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) {
    const n = a.count, s = a.itemSize, arr = new Float32Array(n * s);
    for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) arr[i * s + j] = a.getComponent(i, j);
    out.setAttribute(k, new THREE.BufferAttribute(arr, s));
  }
  return out;
}

// Normals averaged over every face that shares a position (the topology stays as it is, so
// quantised, interleaved and skinning attributes are untouched).
export function smoothNormals(geo) {
  const pos = geo.attributes.position, n = pos.count, idx = geo.index;
  const key = i => `${Math.round(pos.getX(i) * 1e3)},${Math.round(pos.getY(i) * 1e3)},${Math.round(pos.getZ(i) * 1e3)}`;
  const keys = Array.from({ length: n }, (_, i) => key(i)), sum = new Map();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tris = idx ? idx.count / 3 : n / 3;
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    const fn = c.sub(b).cross(a.sub(b)); // area-weighted
    for (const i of [i0, i1, i2]) { const s = sum.get(keys[i]); if (s) s.add(fn); else sum.set(keys[i], fn.clone()); }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = sum.get(keys[i]).clone().normalize(); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
  geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
  return geo;
}

