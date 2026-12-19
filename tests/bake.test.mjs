// mergePlain: plain parts become one mesh; glowing parts and parts marked to move stay separate.
import * as THREE from 'three';
import { mergePlain } from '../src/gfx/bake.js';

let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const part = (opts = {}) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xff8800, ...opts }));
const meshes = g => { let n = 0; g.traverse(o => { if (o.isMesh) n++; }); return n; };

// three's MeshStandardMaterial defaults to emissiveIntensity 1 with a black emissive: still plain
const cone = new THREE.Group();
cone.add(part(), part(), part());
check(meshes(mergePlain(cone)) === 1, 'three default-material parts merge into one mesh');

const lamp = new THREE.Group();
lamp.add(part(), part(), part({ emissive: 0xffffff, emissiveIntensity: 2 }));
check(meshes(mergePlain(lamp)) === 2, 'a lit part stays separate from the merged rest');

const toll = new THREE.Group();
const arm = new THREE.Group();
arm.userData.keep = true;
arm.add(part());
toll.add(part(), part(), arm);
mergePlain(toll);
check(arm.children.length === 1 && meshes(toll) === 2, 'a part under userData.keep is not merged away');

if (fail) { console.log(`\n${fail} failed`); process.exit(1); }
console.log('\nall bake checks passed');
