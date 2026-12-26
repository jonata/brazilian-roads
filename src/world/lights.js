// Night lighting: street lamps, a small pool of real spotlights that follows the nearest lamps,
// light shafts in the haze, and the long streak reflections every light leaves on wet asphalt.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF } from './terrain.js';
import { scatter } from '../gfx/bake.js';
import * as P from './props.js';
import { avenueLamps } from './avenuePlan.js';

const SODIUM = new THREE.Color(1.0, 0.62, 0.28);
const LED = new THREE.Color(0.85, 0.9, 1.0);
const HEAD = new THREE.Color(1.0, 0.92, 0.75);
const TAIL = new THREE.Color(1.0, 0.04, 0.02);

// Additive shaft of light: bright along silhouette-facing parts, fading away from the source.
function shaftMaterial(color, strength) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: color.clone() }, uStrength: { value: strength } },
    vertexShader: `varying vec3 vN, vV; varying float vH; varying vec3 vC;
      void main(){
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = m * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vN = normalize(mat3(m) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        vH = uv.y;
        vC = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vC = instanceColor;
        #endif
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying vec3 vN, vV; varying float vH; varying vec3 vC;
      void main(){
        float facing = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float along = pow(vH, 2.2);
        gl_FragColor = vec4(uColor * vC * facing * along * uStrength, 1.0);
      }`,
  });
}

// Soft elongated highlight used for the wet-road reflections and the ground glow under lamps.
function streakTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(64, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) {
    const u = (x / 63) * 2 - 1, v = y / 255; // v: 0 = far end (toward the light), 1 = toward the camera
    const across = Math.exp(-u * u * 7);
    const along = v < 0.3 ? Math.pow(v / 0.3, 1.5) : Math.pow(1 - (v - 0.3) / 0.7, 2.2);
    const a = across * along;
    const i = (y * 64 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255 * a; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  // the falloff is in the colour too (black rim), so additive blending can't show the quad's corners
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, 'rgba(115,115,115,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const LAMP_SPACING = { town: 36, carnival: 30, farm: 0, sertao: 0, jungle: 0, dunes: 0 };

export class NightLights {
  constructor(scene, terrain, route, quality, env) {
    this.scene = scene;
    this.terrain = terrain;
    this.env = env;
    this.quality = quality;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.lamps = this.placeLamps(route);
    this.buildLamps();
    this.poolSize = quality.name === 'low' ? 0 : quality.name === 'medium' ? 2 : quality.name === 'high' ? 4 : 6;
    this.pool = [];
    for (let i = 0; i < this.poolSize; i++) {
      const s = new THREE.SpotLight(0xffffff, 0, 26, 1.0, 0.7, 1.4);
      s.castShadow = false;
      this.group.add(s, s.target);
      this.pool.push(s);
    }
    // nearest oncoming/leading AI headlights also light the road (high and up)
    this.carPool = [];
    for (let i = 0; i < (quality.name === 'high' || quality.name === 'ultra' ? 2 : 0); i++) {
      const s = new THREE.SpotLight(0xfff0d8, 0, 40, 0.5, 1, 0.8);
      this.group.add(s, s.target);
      this.carPool.push(s);
    }
    const maxStreaks = 160;
    this.streaks = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: streakTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      maxStreaks,
    );
    this.streaks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(maxStreaks * 3), 3);
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 2;
    this.group.add(this.streaks);
    this.carCones = [];
    this.tmp = { m: new THREE.Matrix4(), q: new THREE.Quaternion(), s: new THREE.Vector3(), p: new THREE.Vector3(), c: new THREE.Color(), v: new THREE.Vector3(), w: new THREE.Vector3() };
  }

  placeLamps(route) {
    const t = this.terrain, lamps = [];
    const spacing = LAMP_SPACING[route.theme.roadside] || 0;
    const add = (z, side, color) => {
      const u = side * (ROAD_HALF + 1.0);
      const x = t.xAt(u, z);
      const ground = t.height(x, z);
      const hu = side * (ROAD_HALF - 1.6);
      lamps.push({ z, side, base: new THREE.Vector3(x, ground, z), head: new THREE.Vector3(t.xAt(hu, z), ground + 7.6, z), color });
    };
    if (route.avenue) for (const l of avenueLamps(t)) add(l.z, l.side, l.led ? LED : SODIUM);
    else if (spacing) {
      let i = 0;
      for (let z = 20; z < t.end - 10; z += spacing, i++) add(z, i % 2 ? 1 : -1, (i * 7) % 5 === 0 ? LED : SODIUM);
    } else if (route.theme.roadside !== 'jungle') {
      // rural roads: lit only around the start and finish towns and the odd gas station
      for (const z0 of [20, t.end - 160]) for (let k = 0; k < 5; k++) add(z0 + k * 34, k % 2 ? 1 : -1, SODIUM);
      for (let z = 400; z < t.end - 300; z += 520) for (let k = 0; k < 3; k++) add(z + k * 22, 1, LED);
    }
    lamps.sort((a, b) => a.z - b.z);
    return lamps;
  }

  buildLamps() {
    if (!this.lamps.length) return;
    // pole + arm baked into one instanced mesh
    const pole = new THREE.Group();
    const p = P.cyl(0.09, 0.14, 7.8, 0x6d7275, 8, { metalness: 0.6, roughness: 0.5 });
    p.position.y = 3.9; pole.add(p);
    const arm = P.box(0.08, 0.08, 2.75, 0x6d7275, { metalness: 0.6, roughness: 0.5 });
    arm.position.set(0, 7.75, 1.3); pole.add(arm);
    const housing = P.box(0.34, 0.12, 0.7, 0x3a3d40);
    housing.position.set(0, 7.7, 2.6); pole.add(housing);
    scatter(this.group, pole, this.lamps.map(l => ({ x: l.base.x, y: l.base.y, z: l.base.z, rot: l.side > 0 ? -Math.PI / 2 : Math.PI / 2 })), { shadows: false });
    // glowing heads (HDR colour so bloom catches them)
    const n = this.lamps.length;
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8).scale(0.17, 0.09, 0.32), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    const shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 3.4, 7.4, 20, 1, true), shaftMaterial(new THREE.Color(1, 1, 1), 0.05), n);
    const glows = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -1 }), n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
    this.lamps.forEach((l, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.terrain.heading(l.z));
      m.compose(l.head.clone().setY(l.head.y - 0.1), q, s);
      heads.setMatrixAt(i, m);
      heads.setColorAt(i, c.copy(l.color).multiplyScalar(12));
      m.compose(l.head.clone().setY(l.head.y - 3.8), q, s);
      shafts.setMatrixAt(i, m);
      shafts.setColorAt(i, l.color);
      const gy = this.terrain.height(l.head.x, l.z) + 0.04;
      m.compose(new THREE.Vector3(l.head.x, gy, l.z), q, s);
      glows.setMatrixAt(i, m);
      glows.setColorAt(i, c.copy(l.color).multiplyScalar(0.35));
    });
    for (const im of [heads, shafts, glows]) { im.computeBoundingSphere(); im.frustumCulled = false; this.group.add(im); }
    shafts.renderOrder = 3;
    this.shafts = shafts;
  }

  // Volumetric-looking beams in front of a car's headlights.
  attachCarCones(vehicle) {
    const geo = new THREE.CylinderGeometry(0.06, 2.4, 11, 18, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 5.5).rotateX(0.06);
    const mat = shaftMaterial(HEAD, 0.05);
    mat.userData.root = vehicle.model.root;
    // both beams of a car in one mesh (one draw call)
    const lights = vehicle.model.lights.front;
    if (!lights.length) return;
    const parent = lights[0].parent;
    const beams = mergeGeometries(lights.map(l => geo.clone().translate(l.position.x, l.position.y, l.position.z)));
    const cone = new THREE.Mesh(beams, mat);
    cone.renderOrder = 3;
    parent.add(cone);
    this.carCones.push({ cone, lights, mat });
  }

  // Ground point under a light where its reflection appears to the camera (mirror geometry).
  addStreak(i, src, height, cam, camH, color, strength) {
    const { m, q, s, p, c, v } = this.tmp;
    const t = height / (height + camH);
    p.set(src.x + (cam.x - src.x) * t, 0, src.z + (cam.z - src.z) * t);
    v.set(cam.x - p.x, 0, cam.z - p.z);
    const dist = v.length();
    if (dist < 4) return i; // right under the camera a streak is just a bright slab
    v.divideScalar(dist);
    const len = THREE.MathUtils.clamp((1.2 + dist * 0.12) * (1 + height * 0.3), 2, 28);
    const wid = 0.28 + height * 0.05 + dist * 0.004;
    p.addScaledVector(v, len * 0.12);
    p.y = this.terrain.height(p.x, p.z) + 0.03;
    q.setFromAxisAngle(this.tmp.w.set(0, 1, 0), Math.atan2(v.x, v.z));
    s.set(wid, 1, len);
    m.compose(p, q, s);
    this.streaks.setMatrixAt(i, m);
    const fog = Math.exp(-dist * this.env.scene.fog.density * 1.3);
    this.streaks.setColorAt(i, c.copy(color).multiplyScalar(Math.min(strength * fog, 0.4))); // brighter, the soft profile clips flat into a slab
    return i + 1;
  }

  update(dt, camera, vehicles, wetness) {
    const cam = camera.getWorldPosition(this.tmp.w.clone());
    const fwd = camera.getWorldDirection(new THREE.Vector3());
    const camH = Math.max(0.4, cam.y - this.terrain.height(cam.x, cam.z));
    const max = this.streaks.count;
    let n = 0;
    const haze = 0.035 + this.env.rainAmount * 0.06 + (this.env.fogBank > 0 ? 0.06 : 0);
    if (this.shafts) this.shafts.material.uniforms.uStrength.value = haze;
    // lamps near the camera: pick the closest ones in front for the real lights
    const near = [];
    for (const l of this.lamps) {
      if (l.z < cam.z - 40 || l.z > cam.z + 220) continue;
      const dx = l.head.x - cam.x, dz = l.z - cam.z;
      const d = Math.hypot(dx, dz);
      const ahead = (dx * fwd.x + dz * fwd.z) / (d || 1);
      if (ahead < -0.2 && d > 15) continue;
      near.push({ l, d, score: d - ahead * 12 });
      if (wetness > 0.02 && n < max) n = this.addStreak(n, l.head, l.head.y - this.terrain.height(l.head.x, l.z), cam, camH, l.color, 3.2 * wetness);
    }
    near.sort((a, b) => a.score - b.score);
    this.pool.forEach((s, i) => {
      const e = near[i];
      if (!e) { s.intensity = 0; return; }
      s.position.copy(e.l.head);
      s.target.position.set(e.l.head.x, e.l.head.y - 8, e.l.z);
      s.color.copy(e.l.color);
      s.intensity = 50; // more burns out a white roof passing underneath
    });
    // car lights
    const ais = [];
    for (const v of vehicles) {
      if (v.model.root.visible === false) continue;
      const lights = v.model.lights;
      for (const l of lights.front) {
        if (l.userData.broken || n >= max) continue;
        l.getWorldPosition(this.tmp.p);
        const src = this.tmp.p.clone();
        const toCam = src.clone().sub(cam);
        if (toCam.dot(fwd) < -2) continue;
        n = this.addStreak(n, src, Math.max(0.3, src.y - this.terrain.height(src.x, src.z)), cam, camH, HEAD, 1.6 * wetness * this.facing(l, cam));
      }
      for (const l of lights.rear) {
        // the player's own tail lights would streak between the car and the chase camera
        if (v.isPlayer || l.userData.broken || n >= max) continue;
        l.getWorldPosition(this.tmp.p);
        const src = this.tmp.p.clone();
        if (src.clone().sub(cam).dot(fwd) < -2) continue;
        const k = l.material.emissiveIntensity / 4;
        n = this.addStreak(n, src, Math.max(0.3, src.y - this.terrain.height(src.x, src.z)), cam, camH, TAIL, 1.3 * k * wetness * this.facing(l, cam));
      }
      if (!v.isPlayer) ais.push({ v, d: v.model.root.position.distanceTo(cam) });
    }
    this.streaks.count = n;
    this.streaks.instanceMatrix.needsUpdate = true;
    this.streaks.instanceColor.needsUpdate = true;
    ais.sort((a, b) => a.d - b.d);
    this.carPool.forEach((s, i) => {
      const a = ais[i];
      if (!a) { s.intensity = 0; return; }
      const root = a.v.model.root;
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion);
      s.position.copy(root.position).addScaledVector(f, a.v.model.d.len / 2 + 0.6).add(new THREE.Vector3(0, 5, 0)); // high up, or it only grazes the road
      s.target.position.copy(root.position).addScaledVector(f, a.v.model.d.len / 2 + 9);
      s.intensity = 60;
    });
    // beams read best from the side; seen along the axis they'd just wash over the car
    const axis = new THREE.Vector3(), to = new THREE.Vector3();
    for (const c of this.carCones) {
      c.cone.visible = c.lights.some(l => !l.userData.broken);
      const root = c.mat.userData.root;
      axis.set(0, 0, 1).applyQuaternion(root.quaternion);
      to.copy(cam).sub(root.position).normalize();
      const side = 1 - Math.abs(axis.dot(to));
      c.mat.uniforms.uStrength.value = haze * 0.5 * Math.max(0.03, Math.pow(side, 1.5));
    }
  }

  // Lights only reflect when they face the viewer at least a little.
  facing(light, cam) {
    const n = new THREE.Vector3(0, 0, light.position.z >= 0 ? 1 : -1).transformDirection(light.parent.matrixWorld);
    const to = cam.clone().sub(light.getWorldPosition(new THREE.Vector3())).normalize();
    return THREE.MathUtils.clamp(n.dot(to) * 1.5 + 0.2, 0, 1);
  }
}
