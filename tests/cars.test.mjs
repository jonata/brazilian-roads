// The cars: straight bodies, whole wheels, someone at the wheel, plates, and light enough for a phone.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { VEHICLES, AI_DRIVERS } from '../src/data/vehicles.js';
import { wheelGeometry } from '../src/vehicle/wheelGeometry.js';

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const PUB = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../public');
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };

const manifest = JSON.parse(fs.readFileSync(path.join(PUB, 'assets/manifest.json'), 'utf8'));
const cars = VEHICLES.filter(v => v.kind === 'car');

// every vertex of a model in world space
function points(doc) {
  const out = [], v = [0, 0, 0];
  for (const n of doc.getRoot().listNodes()) {
    if (!n.getMesh()) continue;
    const m = new THREE.Matrix4().fromArray(n.getWorldMatrix());
    for (const p of n.getMesh().listPrimitives()) { const a = p.getAttribute('POSITION'); for (let i = 0; i < a.getCount(); i++) out.push(new THREE.Vector3(...a.getElement(i, v)).applyMatrix4(m)); }
  }
  return out;
}
const prims = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives());
const triangles = list => list.reduce((n, p) => n + p.getIndices().getCount() / 3, 0);

for (const car of cars) for (const lod of [false, true]) {
  const file = manifest.vehicles[car.id].file.replace(/\.glb$/, lod ? '.lod1.glb' : '.glb'), doc = await io.read(path.join(PUB, file)), name = path.basename(file);
  check(prims(doc).every(p => p.getMode() === 4), `${name}: only triangles, no drawn outlines`);
  const n = triangles(prims(doc)), max = lod ? 21500 : 36500;
  check(n <= max, `${name}: ${n | 0} triangles <= ${max}`);
  // straight: the middle of the car is the same line at the nose and at the tail
  const pts = points(doc), box = new THREE.Box3().setFromPoints(pts), size = box.getSize(new THREE.Vector3());
  const long = size.x > size.z ? 'x' : 'z', side = long === 'x' ? 'z' : 'x', L = size[long];
  const middle = (a, b) => { const s = pts.filter(p => { const k = (p[long] - box.min[long]) / L; return k >= a && k <= b; }).map(p => p[side]).reduce(([lo, hi], x) => [Math.min(lo, x), Math.max(hi, x)], [Infinity, -Infinity]); return (s[0] + s[1]) / 2; };
  const skew = Math.abs(middle(0, 0.1) - middle(0.9, 1)) / L;
  check(skew < 0.006, `${name}: body straight (nose and tail ${(skew * 100).toFixed(2)}% of the length apart)`);
}

// the wheels we draw ourselves have no gap to see daylight through, from either side
for (const [r, w] of [[0.3, 0.2], [0.38, 0.26]]) {
  const mesh = new THREE.Mesh(wheelGeometry(r, w), new THREE.MeshBasicMaterial()), ray = new THREE.Raycaster();
  let holes = 0;
  for (const s of [-1, 1]) for (let k = 0.05; k < 0.98; k += 0.03) for (let a = 0; a < 6.28; a += 0.5) {
    ray.set(new THREE.Vector3(s, Math.cos(a) * r * k, Math.sin(a) * r * k), new THREE.Vector3(-s, 0, 0));
    const hit = ray.intersectObject(mesh)[0];
    if (!hit || Math.sign(hit.point.x) !== s) holes++; // seen from outside: the near face, not the far one
  }
  check(holes === 0, `wheel ${r} m: solid from both sides (${holes} holes)`);
}

const drivers = await io.read(path.join(PUB, 'assets/characters/drivers.glb')), nodes = new Map(drivers.getRoot().listNodes().map(n => [n.getName(), n]));
for (const look of ['player', ...AI_DRIVERS.filter(a => cars.some(c => c.id === a.vehicle)).map(a => a.look)]) {
  const body = nodes.get(look), head = nodes.get(look + '_head');
  check(body && head && Array.isArray(head.getExtras().at), `driver "${look}" has a body and a head that turns at the neck`);
  if (body && head) { const n = triangles([...body.getMesh().listPrimitives(), ...head.getMesh().listPrimitives()]); check(n <= 3100, `driver "${look}": ${n | 0} triangles <= 3100`); }
}
for (const c of cars) {
  check(c.seat?.length === 2 && c.seat[0] > 0, `${c.id}: the driver sits on the left`);
  check(/^[A-Z]{3}(-\d{4}|\d[A-Z]\d{2})$/.test(c.plate?.[0] || ''), `${c.id}: Brazilian plate ${c.plate?.[0]}`);
}
for (const m of VEHICLES.filter(v => v.kind === 'moto')) check(/^[A-Z]{3}-\d{4}$/.test(m.plate?.[0] || ''), `${m.id}: Brazilian plate ${m.plate?.[0]}`);
check(new Set(VEHICLES.map(c => c.plate[0])).size === VEHICLES.length, 'no two vehicles share a plate');
for (const v of VEHICLES) for (const [end, [x, y]] of Object.entries(v.lamps || {})) check(Math.abs(x) < 0.9 && y > 0.3 && y < 1.3, `${v.id}: ${end} lamps at a height and width lamps have`);
// a cab with no seats of its own shows through the glass
for (const id of ['ka', 'hilux', 'kombi']) check(!!cars.find(c => c.id === id).seats, `${id}: the empty cab gets seats`);

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nall car checks passed');
