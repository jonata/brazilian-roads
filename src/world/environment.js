// Sky, sun, fog, day/night, rain and random weather events.
import * as THREE from 'three';
import { createSky, sunDirection } from '../gfx/sky.js';
import { mountainRanges } from './serra.js';
import { cityHorizon } from './avenue.js';
import { surfaceUniforms } from '../gfx/surfaces.js';

const BEAM_UP = 6;
const STORM_LIGHT = new THREE.Color(0xb9c4cc);

// The air under a rain cloud: the route's own fog colour, gone grey and darker.
export function stormFog(fog) {
  const l = fog.r * 0.2126 + fog.g * 0.7152 + fog.b * 0.0722;
  return new THREE.Color(l * 0.6, l * 0.63, l * 0.67).lerp(fog.clone().multiplyScalar(0.65), 0.2);
}

export class Environment {
  constructor(scene, renderer, route, quality) {
    this.scene = scene;
    this.route = route;
    this.quality = quality;
    const th = route.theme;
    this.night = th.time === 'night';
    this.fogColor = new THREE.Color(th.fog);
    this.clearFog = this.fogColor.clone();
    this.stormFog = this.night ? this.clearFog : stormFog(this.clearFog); // nights are dark enough as they are
    this.sky = createSky(th, this.fogColor);
    this.sky.scale.setScalar((quality.far + 80) * 1.0); // box corners stay inside the far plane
    scene.add(this.sky);
    if (this.night) {
      const g = new THREE.BufferGeometry();
      const pts = new Float32Array(1500 * 3);
      for (let i = 0; i < 1500; i++) {
        const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y) + 0.05; v.normalize().multiplyScalar((quality.far + 80) * 0.9);
        pts.set([v.x, v.y, v.z], i * 3);
      }
      g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      // round, soft stars of varied brightness (plain points render as squares)
      const col = new Float32Array(1500 * 3);
      for (let i = 0; i < 1500; i++) { const b = 0.35 + Math.random() ** 3 * 0.9; col.set([b, b, b * (0.9 + Math.random() * 0.2)], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const ctx = c.getContext('2d'), grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, '#fff'); grad.addColorStop(0.25, 'rgba(255,255,255,0.8)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 32, 32);
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.6, sizeAttenuation: false, fog: false, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false }));
      scene.add(this.stars);
    }
    this.horizon = route.avenue ? cityHorizon(th, quality.far, this.night) : route.mountain ? mountainRanges(th, quality.far) : horizonHills(th, quality, this.night, route.forest);
    scene.add(this.horizon);
    scene.fog = new THREE.FogExp2(th.fog, th.fogDensity);
    this.baseFog = th.fogDensity;
    scene.background = this.fogColor;

    const wild = this.night && route.forest; // no lamp for a hundred kilometres: more moon and stronger headlamps
    const dunes = !this.night && route.theme.roadside === 'dunes'; // light comes back up from the sand: shadows are pale violet, not sky blue
    this.hemiBase = wild ? 2.1 : this.night ? 1.1 : dunes ? 0.75 : 0.2;
    // at night the route's near-black sky colour would light nothing: a cool moonlit blue-teal
    // keeps the road, the verges and the hazards readable
    this.hemi = this.night ? new THREE.HemisphereLight(0x6f8ab8, 0x2a3326, this.hemiBase) : new THREE.HemisphereLight(dunes ? 0xe2b8b0 : th.sky, dunes ? 0xe8c9a0 : th.ground, this.hemiBase);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(th.time === 'dusk' ? 0xffb070 : this.night ? 0xa3b2d6 : 0xffe9cc, (this.night ? 0.75 : 3.5) * Math.max(th.sun, this.night ? 0.5 : 0));
    this.sunDir = sunDirection(th);
    if (th.time === 'dusk') this.sunDir.y = Math.max(this.sunDir.y, 0.22); // keep long shadows usable
    // moonlight shadows are faint: on medium they are not worth a second pass over the scene
    if (quality.shadows > 0 && !(this.night && quality.shadows < 2)) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
      const s = quality.shadows > 2 ? 45 : 35;
      Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.03;
    }
    scene.add(this.sun, this.sun.target);
    renderer.toneMappingExposure = this.night ? 1.25 : th.time === 'dusk' ? 1.0 : 0.95;

    // player headlights, only at night: a wide low beam on the lanes in front of the car and a
    // narrow one that reaches down the road (see aimHeadlights)
    this.beams = [];
    if (this.night) {
      const reach = quality.name !== 'low'; // cheap phones pay for one light, thrown further
      this.beams.push({ light: new THREE.SpotLight(0xffe9c0, (reach ? 95 : 135) * (wild ? 1.7 : 1), 70, 0.7, 1, 0.8), ahead: reach ? 11 : 15 });
      if (reach) this.beams.push({ light: new THREE.SpotLight(0xfff0d2, wild ? 300 : 135, 120, wild ? 0.3 : 0.24, 1, 0.8), ahead: 36 });
      for (const b of this.beams) scene.add(b.light, b.light.target);
    }
    // at night a soft cool fill rides with the camera onto the player's car, the way a chase
    // camera's crew light would: the car stays the most readable thing on screen
    if (this.night) {
      this.carFill = new THREE.SpotLight(0xbfd0ff, 14, 22, 0.3, 0.9, 1.4);
      scene.add(this.carFill, this.carFill.target);
    }

    // rain
    this.rainOn = Math.random() < route.weather.rainChance;
    this.rainAmount = this.rainOn ? 1 : 0;
    this.rainTarget = this.rainAmount;
    // the road gets wet fast and dries slowly; at night there's always some dew on it
    this.dryWet = this.night ? 0.3 : 0;
    this.wetness = this.rainOn ? 1 : this.dryWet;
    surfaceUniforms.uWet.value = this.wetness;
    const n = Math.round(quality.rainDrops * 1.4); // a tropical downpour, not a drizzle
    const rg = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) this.resetDrop(i, true);
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: this.night ? 0x6a7480 : 0xbccad6, transparent: true, opacity: 0.6 }));
    this.rain.frustumCulled = false;
    this.rain.visible = this.rainOn;
    scene.add(this.rain);
    this.eventT = 20 + Math.random() * 25;
    this.flashT = 0;
    this.sunBase = this.sun.intensity;
    this.setStorm(this.rainAmount);
  }

  // From bumper height the beams would only graze the asphalt and light nothing, so they start
  // BEAM_UP metres above a point just past the nose and look down at the road. `length`: the car's.
  aimHeadlights(root, length) {
    if (!this.beams.length) return;
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion);
    for (const { light, ahead } of this.beams) {
      light.position.copy(root.position).addScaledVector(fwd, length / 2 + 0.6);
      light.position.y += BEAM_UP;
      light.target.position.copy(root.position).addScaledVector(fwd, length / 2 + ahead);
    }
  }

  // Rain clouds over the day: grey sky and haze, hardly any sun and soft shadows. By night the sky
  // only loses its moon and stars.
  setStorm(k) {
    if (this.sky.material.uniforms?.cloud) this.sky.material.uniforms.cloud.value = k;
    if (this.night || Math.abs(k - (this.stormK ?? -1)) < 0.002) return;
    this.stormK = k;
    this.fogColor.copy(this.clearFog).lerp(this.stormFog, k);
    this.scene.fog.color.copy(this.fogColor);
    this.sky.material.uniforms.uFog.value.copy(this.fogColor);
    this.sun.intensity = this.sunBase * (1 - (this.route.theme.time === 'dusk' ? 0.95 : 0.8) * k); // a low sun would still glare off the wet road
    this.hemi.color.copy(this.clearSky ||= this.hemi.color.clone()).lerp(STORM_LIGHT, k);
    this.sun.shadow.intensity = 1 - 0.55 * k;
    // the silhouettes on the horizon are painted in the clear day's haze: shift them with it
    const c = this.clearFog, f = this.fogColor;
    this.horizon.traverse(o => o.isMesh && o.material.color.copy(o.userData.clear ||= o.material.color.clone()).multiply(new THREE.Color(f.r / c.r, f.g / c.g, f.b / c.b)));
  }

  // Two layers: a few long streaks close to the camera, the rest short and further out.
  resetDrop(i, initial) {
    const near = i % 5 === 0, a = Math.random() * Math.PI * 2, r = near ? 2 + Math.random() * 6 : 7 + Math.random() * 17;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, y = initial ? Math.random() * 25 : 22 + Math.random() * 4, len = (near ? 0.55 : 0.35) + Math.random() * 0.35;
    this.rainPos.set([x, y, z, x + len * 0.06, y - len, z + len * 0.18], i * 6);
  }

  // Random weather: sudden tropical rain, fog banks. Returns an announcement or null.
  tick(dt, center, progress, lang) {
    let msg = null;
    this.eventT -= dt;
    if (this.eventT < 0) {
      this.eventT = 25 + Math.random() * 30;
      const r = Math.random();
      if (!this.rainOn && r < 0.35 + this.route.weather.rainChance * 0.3) {
        this.rainOn = true; this.rainTarget = 1;
        msg = lang === 'en' ? 'Sudden tropical downpour!' : 'Toró do nada! Chuva tropical!';
      } else if (this.rainOn && r < 0.5 && this.route.weather.rainChance < 1) {
        this.rainOn = false; this.rainTarget = 0;
        msg = lang === 'en' ? 'Rain stopped. Now it is a sauna.' : 'Parou a chuva. Agora é sauna.';
      } else if (r > 0.8) {
        this.fogBank = 12;
        msg = lang === 'en' ? 'Fog bank! Can\'t see a thing.' : 'Neblina! Não dá pra ver nada.';
      }
    }
    this.rainAmount += (this.rainTarget - this.rainAmount) * Math.min(1, dt * 0.6);
    this.rain.visible = this.rainAmount > 0.02;
    const wetGoal = Math.max(this.dryWet, this.rainTarget);
    this.wetness += (wetGoal - this.wetness) * Math.min(1, dt * (wetGoal > this.wetness ? 0.25 : 0.02));
    surfaceUniforms.uWet.value = this.wetness;
    this.rain.material.opacity = 0.32 * this.rainAmount;
    if (this.fogBank > 0) this.fogBank -= dt;
    let fog = this.baseFog * (1 + this.rainAmount * 0.8) * (this.fogBank > 0 ? 2.8 : 1);
    if (this.route.fogRoute) fog *= 1 + Math.max(0, progress - 0.6) * 5; // the road to Acre dissolves
    this.scene.fog.density += (fog - this.scene.fog.density) * Math.min(1, dt);
    if (this.rain.visible) {
      const n = this.rainPos.length / 6;
      const fall = 28 * dt;
      for (let i = 0; i < n; i++) {
        const o = i * 6;
        this.rainPos[o + 1] -= fall; this.rainPos[o + 4] -= fall;
        if (this.rainPos[o + 1] < -2) this.resetDrop(i);
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.position.set(center.x, center.y - 3, center.z);
      if (this.night && Math.random() < dt * 0.05) this.flashT = 0.25; // lightning
    }
    if (this.flashT > 0) { this.flashT -= dt; this.hemi.intensity = 2.5; } else this.hemi.intensity = this.hemiBase + this.rainAmount * (this.night ? -0.15 * this.hemiBase : 1.5); // by day the whole cloud shines, softly
    // keep sun shadows around the player
    this.sun.position.copy(center).addScaledVector(this.sunDir, 80);
    this.sun.target.position.copy(center);
    this.sky.position.copy(center);
    this.horizon.position.set(center.x, center.y - 4, center.z);
    if (this.stars) { this.stars.position.copy(center); this.stars.material.opacity = 1 - this.rainAmount * 0.95; } // storm clouds hide them
    this.setStorm(this.rainAmount);
    return msg;
  }

  get flash() { return this.flashT > 0 ? this.flashT * 1.6 : 0; }

  // wetness factor reduces grip
  get grip() { return 1 - this.rainAmount * 0.2; }
}

// Two rings of distant hill silhouettes that travel with the player, just inside the far plane:
// a layered horizon instead of the terrain mesh simply ending against the sky. Coloured between
// the fog and the ground so the haze swallows them gradually.
// Over the Amazon there are no hills, only the ragged line of the canopy (`flat`).
function horizonHills(th, quality, night, flat = false) {
  const g = new THREE.Group();
  const R = (quality.far + 80) * 0.86;
  const fog = new THREE.Color(th.fog), ground = new THREE.Color(th.ground);
  [[R, 0.45, 1.0, 7], [R * 0.78, 0.62, 0.7, 13]].forEach(([r, mixK, amp, seed]) => {
    const N = flat ? 700 : 160, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const h = flat ? amp * (13 + 1.5 * Math.sin(a * 5 + seed) + 1.6 * Math.sin(a * 67 + seed) + 1.4 * Math.sin(a * 131 + seed * 2) + 1.2 * Math.sin(a * 223)) : amp * (14 + 10 * Math.sin(a * 3 + seed) + 7 * Math.sin(a * 7.3 + seed * 2) + 4 * Math.sin(a * 17 + seed * 3) + 2 * Math.sin(a * 41 + seed));
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, -10, z, x, Math.max(2, h), z);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const color = fog.clone().lerp(ground.clone().multiplyScalar(night ? 0.25 : 0.62), mixK);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: true }));
    m.frustumCulled = false;
    m.renderOrder = -1;
    g.add(m);
  });
  return g;
}

