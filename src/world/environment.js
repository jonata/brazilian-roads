// Sky, sun, fog, day/night, rain and random weather events.
import * as THREE from 'three';
import { createSky, sunDirection } from '../gfx/sky.js';
import { surfaceUniforms } from '../gfx/surfaces.js';

export class Environment {
  constructor(scene, renderer, route, quality) {
    this.scene = scene;
    this.route = route;
    this.quality = quality;
    const th = route.theme;
    this.night = th.time === 'night';
    this.fogColor = new THREE.Color(th.fog);
    this.sky = createSky(th, this.fogColor);
    this.sky.scale.setScalar(Math.min(1000, (quality.far + 400) * 0.5));
    scene.add(this.sky);
    if (this.night) {
      const g = new THREE.BufferGeometry();
      const pts = new Float32Array(1500 * 3);
      for (let i = 0; i < 1500; i++) {
        const v = new THREE.Vector3().randomDirection(); v.y = Math.abs(v.y) + 0.05; v.normalize().multiplyScalar(Math.min(850, (quality.far + 400) * 0.8));
        pts.set([v.x, v.y, v.z], i * 3);
      }
      g.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.5, sizeAttenuation: false, fog: false }));
      scene.add(this.stars);
    }
    scene.fog = new THREE.FogExp2(th.fog, th.fogDensity);
    this.baseFog = th.fogDensity;
    scene.background = this.fogColor;

    this.hemiBase = this.night ? 0.3 : 0.25;
    this.hemi = new THREE.HemisphereLight(th.sky, th.ground, this.hemiBase);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(th.time === 'dusk' ? 0xffb070 : this.night ? 0x8fa8ff : 0xfff2dd, (this.night ? 0.9 : 3.0) * Math.max(th.sun, this.night ? 0.5 : 0));
    this.sunDir = sunDirection(th);
    if (th.time === 'dusk') this.sunDir.y = Math.max(this.sunDir.y, 0.22); // keep long shadows usable
    if (quality.shadows > 0) {
      this.sun.castShadow = true;
      this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
      const s = quality.shadows > 2 ? 45 : 35;
      Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
      this.sun.shadow.bias = -0.0004;
      this.sun.shadow.normalBias = 0.03;
    }
    scene.add(this.sun, this.sun.target);
    renderer.toneMappingExposure = this.night ? 1.35 : th.time === 'dusk' ? 1.0 : 0.95;

    // player headlights (always exist, bright at night)
    this.headlight = new THREE.SpotLight(0xfff2cc, this.night ? 60 : 0, 70, 0.55, 0.5, 1.6);
    this.headlight.castShadow = false;
    scene.add(this.headlight, this.headlight.target);

    // rain
    this.rainOn = Math.random() < route.weather.rainChance;
    this.rainAmount = this.rainOn ? 1 : 0;
    this.rainTarget = this.rainAmount;
    // the road gets wet fast and dries slowly; at night there's always some dew on it
    this.dryWet = this.night ? 0.3 : 0;
    this.wetness = this.rainOn ? 1 : this.dryWet;
    surfaceUniforms.uWet.value = this.wetness;
    const n = quality.rainDrops;
    const rg = new THREE.BufferGeometry();
    this.rainPos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) this.resetDrop(i, true);
    rg.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: this.night ? 0x5a6470 : 0xaabbcc, transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false;
    this.rain.visible = this.rainOn;
    scene.add(this.rain);
    this.eventT = 20 + Math.random() * 25;
    this.flashT = 0;
  }

  resetDrop(i, initial) {
    const x = (Math.random() - 0.5) * 50, z = (Math.random() - 0.5) * 50, y = initial ? Math.random() * 25 : 25;
    this.rainPos.set([x, y, z, x + 0.05, y - 0.7, z + 0.15], i * 6);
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
    this.rain.material.opacity = 0.45 * this.rainAmount;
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
    if (this.flashT > 0) { this.flashT -= dt; this.hemi.intensity = 2.5; } else this.hemi.intensity = this.hemiBase * (1 - this.rainAmount * 0.35);
    // keep sun shadows around the player
    this.sun.position.copy(center).addScaledVector(this.sunDir, 80);
    this.sun.target.position.copy(center);
    this.sky.position.copy(center);
    if (this.stars) this.stars.position.copy(center);
    return msg;
  }

  get flash() { return this.flashT > 0 ? this.flashT * 1.6 : 0; }

  // wetness factor reduces grip
  get grip() { return 1 - this.rainAmount * 0.2; }
}
