// Instanced grass along the roadside: a pool of 10 m slabs recycled ahead of the camera,
// wind-animated in the vertex shader, lit with up-facing normals so it blends into the terrain.
import * as THREE from 'three';
import { ROAD_HALF } from './terrain.js';

const SLAB = 10;

// three crossed, tapered, slightly bent blades per instance
function clumpGeometry() {
  const pos = [], uv = [], idx = [];
  const blades = 5;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI + (b % 2) * 0.4;
    const ox = Math.cos(a * 2.3) * 0.09, oz = Math.sin(a * 1.7) * 0.09;
    const dx = Math.cos(a), dz = Math.sin(a);
    const lean = 0.12 + (b % 3) * 0.06, h = 0.75 + (b % 3) * 0.2;
    const base = pos.length / 3;
    const segs = 3;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, w = 0.045 * (1 - t * 0.9);
      const bend = lean * t * t;
      for (const s of [-1, 1]) {
        pos.push(ox + dx * w * s + dz * bend, h * t, oz + dz * w * s - dx * bend);
        uv.push(s * 0.5 + 0.5, t);
      }
    }
    for (let i = 0; i < segs; i++) {
      const k = base + i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  return g;
}

const STYLE = {
  farm: { base: 0x2f5a1c, tip: 0x9cbf4a, height: 0.34, density: 1 },
  town: { base: 0x34601f, tip: 0x93b84a, height: 0.24, density: 0.7 },
  sertao: { base: 0x6b5a2e, tip: 0xd8c27a, height: 0.3, density: 0.45 },
  jungle: { base: 0x1d4a16, tip: 0x6fa03a, height: 0.55, density: 1.1 },
  carnival: { base: 0x2f5a1c, tip: 0x8fb04a, height: 0.24, density: 0.6 },
};

export class Grass {
  constructor(scene, terrain, route, quality) {
    this.terrain = terrain;
    this.style = STYLE[route.theme.roadside] || STYLE.farm;
    this.width = quality.grass > 1 ? 22 : 13;
    this.ahead = quality.grass > 1 ? 130 : 80;
    this.perSlab = Math.round((quality.grass > 1 ? 2600 : 1300) * this.style.density);
    this.uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uFade: { value: this.ahead - 15 } };
    const st = this.style;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
    const base = new THREE.Color(st.base), tip = new THREE.Color(st.tip);
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.uniforms, { uBase: { value: base }, uTipC: { value: tip } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime, uFade; uniform vec3 uCam; varying float vT;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vT = uv.y;
          vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float fade = 1.0 - smoothstep(uFade * 0.7, uFade, distance(ip.xz, uCam.xz));
          transformed *= fade;
          float gust = sin(uTime * 1.3 + ip.x * 0.08 + ip.z * 0.05) * 0.5 + 0.5;
          float sway = sin(uTime * 2.4 + ip.x * 0.7 + ip.z * 0.9) * (0.06 + gust * 0.1);
          transformed.x += sway * uv.y * uv.y;
          transformed.z += sway * 0.6 * uv.y * uv.y;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uBase, uTipC; varying float vT;')
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(uBase, uTipC, smoothstep(0.0, 1.0, vT));')
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= mix(0.35, 1.0, vT);');
    };
    mat.customProgramCacheKey = () => 'grass';
    this.geo = clumpGeometry();
    this.mat = mat;
    this.slabs = [];
    const count = Math.ceil((this.ahead + 20) / SLAB) + 1;
    for (let i = 0; i < count; i++) {
      const m = new THREE.InstancedMesh(this.geo, mat, this.perSlab);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.perSlab * 3), 3);
      m.receiveShadow = true;
      m.castShadow = false;
      m.frustumCulled = false;
      m.userData.slab = null;
      m.visible = false;
      scene.add(m);
      this.slabs.push(m);
    }
    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), y: new THREE.Vector3(0, 1, 0) };
  }

  fill(mesh, slab) {
    const t = this.terrain, { m, q, s, p, c, y } = this.tmp;
    let seed = slab * 9301 + 49297;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const z0 = slab * SLAB;
    let n = 0;
    for (let i = 0; i < this.perSlab; i++) {
      const z = z0 + rnd() * SLAB;
      if (z < t.start - 50 || z > t.end + 50) continue;
      const side = rnd() < 0.5 ? -1 : 1;
      // denser close to the shoulder, thinning out into the field
      const u = side * (ROAD_HALF + 1.3 + Math.pow(rnd(), 1.6) * this.width);
      const x = t.cx(z) + u;
      const patch = Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.sin(z * 0.17 + x * 0.05);
      if (patch < -0.55 && rnd() < 0.8) continue;
      p.set(x, t.height(x, z) - 0.03, z);
      q.setFromAxisAngle(y, rnd() * 6.28);
      const h = this.style.height * (0.5 + rnd() * 0.8 + Math.max(0, patch) * 0.6) * (Math.abs(u) < ROAD_HALF + 2.2 ? 0.6 : 1);
      s.set(0.8 + rnd() * 0.6, h, 0.8 + rnd() * 0.6);
      m.compose(p, q, s);
      mesh.setMatrixAt(n, m);
      const v = 0.75 + rnd() * 0.45;
      mesh.setColorAt(n, c.setRGB(v * (0.95 + rnd() * 0.1), v, v * (0.9 + rnd() * 0.1)));
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.userData.slab = slab;
    mesh.visible = n > 0;
  }

  update(dt, camPos) {
    this.uniforms.uTime.value += dt;
    this.uniforms.uCam.value.copy(camPos);
    const first = Math.floor((camPos.z - 20) / SLAB), last = Math.floor((camPos.z + this.ahead) / SLAB);
    const want = new Set();
    for (let k = first; k <= last; k++) want.add(k);
    const free = [];
    for (const m of this.slabs) {
      if (m.userData.slab !== null && want.has(m.userData.slab)) want.delete(m.userData.slab);
      else free.push(m);
    }
    // refill at most two slabs a frame to avoid hitches; nearest first
    let budget = 2;
    for (const k of [...want].sort((a, b) => Math.abs(a * SLAB - camPos.z) - Math.abs(b * SLAB - camPos.z))) {
      const m = free.pop();
      if (!m || budget-- <= 0) break;
      this.fill(m, k);
    }
    for (const m of free) { m.visible = false; m.userData.slab = null; }
  }
}
