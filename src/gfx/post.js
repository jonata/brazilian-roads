// Post-processing chain chosen by the quality preset:
// render (HDR) → camera motion blur → GTAO → bloom → tone map → film grade → SMAA.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { softenBloom } from './highlights.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';

// Camera motion blur: rebuild each pixel's world position from depth, project it with last frame's
// camera and smear along the difference. Pixels close to the camera (the player's own car in chase
// and cockpit views) are left sharp because they move with the camera.
const MotionBlur = {
  uniforms: {
    tDiffuse: { value: null }, tDepth: { value: null },
    invVP: { value: new THREE.Matrix4() }, prevVP: { value: new THREE.Matrix4() },
    strength: { value: 0 }, near: { value: 0.1 }, far: { value: 1000 },
  },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse, tDepth; uniform mat4 invVP, prevVP; uniform float strength, near, far; varying vec2 vUv;
    float linearDepth(float d){ float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
    void main(){
      float d = min(texture2D(tDepth, vUv).x, 0.99995);
      vec4 world = invVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      world /= world.w;
      vec4 prev = prevVP * world;
      vec2 prevUv = prev.xy / prev.w * 0.5 + 0.5;
      vec2 vel = (vUv - prevUv) * strength;
      vel *= smoothstep(6.0, 14.0, linearDepth(d));
      float len = length(vel);
      if (len > 0.04) vel *= 0.04 / len;
      vec4 c = texture2D(tDiffuse, vUv);
      if (len < 0.0008) { gl_FragColor = c; return; }
      for (int i = 1; i < 10; i++) c += texture2D(tDiffuse, vUv - vel * (float(i) / 9.0 - 0.35));
      gl_FragColor = c / 10.0;
    }`,
};

// Display-space grade: contrast curve, saturation, per-time-of-day tint, vignette,
// a touch of chromatic aberration toward the edges and animated film grain.
const Grade = {
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, contrast: { value: 1.08 }, saturation: { value: 1.05 },
    lift: { value: new THREE.Vector3(0, 0, 0) }, gain: { value: new THREE.Vector3(1, 1, 1) },
    vignette: { value: 0.35 }, aberration: { value: 0.0015 }, grain: { value: 0.035 }, flash: { value: 0 },
  },
  vertexShader: VERT,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, contrast, saturation, vignette, aberration, grain, flash;
    uniform vec3 lift, gain; varying vec2 vUv;
    float hash(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
    void main(){
      vec2 dc = vUv - 0.5;
      float r2 = dot(dc, dc);
      vec2 off = dc * r2 * aberration * 4.0;
      vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      c = c * gain + lift * (1.0 - c);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.25);
      c *= 1.0 - vignette * smoothstep(0.12, 0.75, r2 * 2.2);
      c += (hash(vUv * 1000.0 + fract(time) * 100.0) - 0.5) * grain;
      c = mix(c, vec3(1.0), flash);
      gl_FragColor = vec4(c, 1.0);
    }`,
};

const GRADES = {
  day: { contrast: 1.1, saturation: 1.08, lift: [0.0, 0.005, 0.015], gain: [1.03, 1.0, 0.96], vignette: 0.3, grain: 0.025 },
  dusk: { contrast: 1.12, saturation: 1.1, lift: [0.02, 0.0, 0.02], gain: [1.06, 0.98, 0.9], vignette: 0.4, grain: 0.03 },
  night: { contrast: 1.08, saturation: 1.0, lift: [0.008, 0.016, 0.034], gain: [0.98, 1.0, 1.06], vignette: 0.5, grain: 0.045 },
};

export class Post {
  constructor(renderer, scene, camera, quality, time = 'day') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.enabled = quality.grade || quality.bloom || quality.motionBlur || quality.gtao;
    this.time = time;
    if (!this.enabled) return;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // without SMAA (medium), the scene pass itself is multisampled: hills and signs lose their stairs
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: quality.smaa ? 0 : 4 });
    rt.depthTexture = new THREE.DepthTexture(size.x, size.y);
    const composer = (this.composer = new EffectComposer(renderer, rt));
    composer.renderTarget2.depthTexture = new THREE.DepthTexture(size.x, size.y); // a clone would share rt's
    composer.addPass(new RenderPass(scene, camera));
    if (quality.motionBlur) {
      this.blur = new ShaderPass(MotionBlur);
      composer.addPass(this.blur);
      this.prevVP = new THREE.Matrix4();
      this.hasPrev = false;
    }
    if (quality.gtao) {
      const ao = (this.gtao = new GTAOPass(scene, camera, size.x, size.y));
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.5, scale: 1, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      composer.addPass(ao);
    }
    if (quality.bloom) {
      this.bloom = softenBloom(new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.3, 0.55, 1.0));
      composer.addPass(this.bloom);
    }
    composer.addPass(new OutputPass());
    this.grade = new ShaderPass(Grade);
    const g = GRADES[time] || GRADES.day;
    const u = this.grade.uniforms;
    u.contrast.value = g.contrast; u.saturation.value = g.saturation; u.vignette.value = g.vignette; u.grain.value = g.grain;
    u.lift.value.fromArray(g.lift); u.gain.value.fromArray(g.gain);
    if (!quality.motionBlur) u.aberration.value = 0.0008;
    composer.addPass(this.grade);
    if (quality.smaa) composer.addPass((this.smaa = new SMAAPass(size.x, size.y)));
    this.t = 0;
  }

  setSize(w, h) { this.composer?.setSize(w, h); }

  render(dt = 0.016, speed = 0, night = false, flash = 0) {
    if (!this.enabled) { this.renderer.render(this.scene, this.camera); return; }
    this.t += dt;
    if (this.blur) {
      const cam = this.camera;
      cam.updateMatrixWorld();
      const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const u = this.blur.uniforms;
      // camera cuts (mode switch, reset, replay) would smear the whole frame
      const pos = cam.getWorldPosition(new THREE.Vector3()), q = cam.getWorldQuaternion(new THREE.Quaternion());
      if (!this.hasPrev || pos.distanceTo(this.prevPos) > Math.max(4, speed * dt * 3) || q.angleTo(this.prevQ) > 0.3) this.prevVP.copy(vp);
      this.hasPrev = true;
      (this.prevPos ||= new THREE.Vector3()).copy(pos);
      (this.prevQ ||= new THREE.Quaternion()).copy(q);
      u.invVP.value.copy(vp).invert();
      u.prevVP.value.copy(this.prevVP);
      // shutter: blur as if exposed for ~1/50 s regardless of frame rate, fading in with speed
      u.strength.value = THREE.MathUtils.clamp(0.02 / Math.max(dt, 0.004), 0, 2.5) * THREE.MathUtils.smoothstep(speed, 6, 22) * 0.9;
      u.near.value = cam.near; u.far.value = cam.far;
      u.tDepth.value = this.composer.readBuffer.depthTexture;
      this.prevVP.copy(vp);
    }
    if (this.bloom) {
      // by day only real light sources bloom (the low dusk sun on a roof rack is not one)
      this.bloom.strength = night ? 0.55 : 0.18;
      this.bloom.threshold = night ? 1.05 : 1.8;
    }
    this.grade.uniforms.time.value = this.t;
    this.grade.uniforms.flash.value = flash;
    this.composer.render(dt);
  }

  // a camera cut (mode switch, reset) must not smear the whole frame
  cut() { this.hasPrev = false; }
}
