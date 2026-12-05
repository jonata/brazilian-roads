// Pooled GPU point particles: dust, mud, water, smoke, sparks, confetti.
import * as THREE from 'three';
import { smokeSprite } from '../gfx/textures.js';

const PRESETS = {
  dust: { color: [0.62, 0.52, 0.38], size: [0.8, 2.2], life: [0.8, 1.6], grav: -0.3, drag: 1.5, alpha: 0.45 },
  mud: { color: [0.27, 0.19, 0.1], size: [0.25, 0.5], life: [0.5, 0.9], grav: 9, drag: 0.4, alpha: 1 },
  water: { color: [0.75, 0.85, 0.95], size: [0.3, 0.8], life: [0.4, 0.8], grav: 9, drag: 0.6, alpha: 0.7 },
  smoke: { color: [0.25, 0.25, 0.25], size: [0.8, 2.0], life: [1.2, 2.2], grav: -1.2, drag: 0.8, alpha: 0.5 },
  steam: { color: [0.9, 0.9, 0.9], size: [0.6, 1.4], life: [0.8, 1.4], grav: -1.5, drag: 1, alpha: 0.45 },
  spark: { color: [1, 0.75, 0.3], size: [0.08, 0.16], life: [0.2, 0.45], grav: 9, drag: 0.2, alpha: 1, add: true },
  confetti: { color: null, size: [0.12, 0.2], life: [2.5, 4], grav: 1.2, drag: 1.5, alpha: 1 },
  debris: { color: [0.3, 0.3, 0.3], size: [0.1, 0.2], life: [0.6, 1.2], grav: 9.8, drag: 0.3, alpha: 1 },
};

class Pool {
  constructor(scene, max, additive) {
    this.max = max;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: smokeSprite() }, scale: { value: 400 } },
      vertexShader: `attribute float size; attribute vec4 color; varying vec4 vColor; uniform float scale;
        void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vColor;
        void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vColor.rgb, vColor.a * t.a); if (gl_FragColor.a < 0.01) discard; }`,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
    this.p = [];
    for (let i = 0; i < max; i++) this.p.push({ alive: false });
    this.cursor = 0;
  }
  spawn(o) {
    const p = this.p[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    Object.assign(p, o, { alive: true, age: 0 });
  }
  update(dt) {
    let n = 0;
    for (const p of this.p) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.age >= p.life) { p.alive = false; continue; }
      p.vy -= p.grav * dt;
      const dr = Math.max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vz *= dr; if (p.grav < 0) p.vy *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor !== undefined && p.y < p.floor) { p.y = p.floor; p.vy *= -0.2; p.vx *= 0.5; p.vz *= 0.5; }
      const k = p.age / p.life;
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.col[n * 4] = p.r; this.col[n * 4 + 1] = p.g; this.col[n * 4 + 2] = p.b;
      this.col[n * 4 + 3] = p.a * (k < 0.1 ? k * 10 : 1 - (k - 0.1) / 0.9);
      this.size[n] = p.s * (p.grow ? 1 + k * 1.5 : 1);
      n++;
    }
    const g = this.points.geometry;
    g.setDrawRange(0, n);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
  }
}

const CONFETTI = [[1, 0.2, 0.5], [0.2, 0.9, 0.6], [1, 0.85, 0.1], [0.3, 0.5, 1], [0.9, 0.3, 1]];

export class Particles {
  constructor(scene, budget = 1500) {
    this.normal = new Pool(scene, budget, false);
    this.add = new Pool(scene, Math.max(100, budget / 5), true);
    this.budgetScale = budget / 1500;
  }
  setScale(h) {
    this.normal.points.material.uniforms.scale.value = h * 0.7;
    this.add.points.material.uniforms.scale.value = h * 0.7;
  }
  emit(type, pos, count = 10, { vel = null, spread = 1, up = 2, floor } = {}) {
    const pr = PRESETS[type];
    const pool = pr.add ? this.add : this.normal;
    count = Math.max(1, Math.round(count * Math.min(1, this.budgetScale)));
    for (let i = 0; i < count; i++) {
      const c = pr.color || CONFETTI[(Math.random() * CONFETTI.length) | 0];
      const tint = 0.85 + Math.random() * 0.3;
      pool.spawn({
        x: pos.x + (Math.random() - 0.5) * spread * 0.5, y: pos.y + Math.random() * 0.2, z: pos.z + (Math.random() - 0.5) * spread * 0.5,
        vx: (vel?.x || 0) + (Math.random() - 0.5) * spread * 3, vy: (vel?.y || 0) + Math.random() * up, vz: (vel?.z || 0) + (Math.random() - 0.5) * spread * 3,
        r: c[0] * tint, g: c[1] * tint, b: c[2] * tint, a: pr.alpha,
        s: pr.size[0] + Math.random() * (pr.size[1] - pr.size[0]),
        life: pr.life[0] + Math.random() * (pr.life[1] - pr.life[0]),
        grav: pr.grav, drag: pr.drag, grow: type === 'smoke' || type === 'dust' || type === 'steam', floor,
      });
    }
  }
  update(dt) { this.normal.update(dt); this.add.update(dt); }
}
