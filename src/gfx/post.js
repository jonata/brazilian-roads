// Post-processing chain chosen by the quality preset: bloom, SSAO, speed blur.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SAOPass } from 'three/examples/jsm/postprocessing/SAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// Radial blur toward screen center, scaled by speed: cheap "motion blur" feel.
const SpeedBlur = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main(){
      vec2 dir = vUv - vec2(0.5, 0.45);
      float d = length(dir);
      vec4 c = vec4(0.0);
      for (int i = 0; i < 8; i++) { float k = float(i) / 7.0; c += texture2D(tDiffuse, vUv - dir * k * amount * d * 0.12); }
      gl_FragColor = c / 8.0;
    }`,
};

export class Post {
  constructor(renderer, scene, camera, quality) {
    this.renderer = renderer;
    this.enabled = quality.bloom || quality.ssao || quality.motionBlur;
    if (!this.enabled) return;
    const size = renderer.getSize(new THREE.Vector2());
    const composer = (this.composer = new EffectComposer(renderer));
    composer.addPass(new RenderPass(scene, camera));
    if (quality.ssao) {
      const sao = new SAOPass(scene, camera);
      Object.assign(sao.params, { saoBias: 0.5, saoIntensity: 0.012, saoScale: 6, saoKernelRadius: 30, saoBlur: true });
      composer.addPass(sao);
    }
    if (quality.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.35, 0.5, 0.88);
      composer.addPass(this.bloom);
    }
    if (quality.motionBlur) {
      this.blur = new ShaderPass(SpeedBlur);
      composer.addPass(this.blur);
    }
    composer.addPass(new OutputPass());
  }

  setSize(w, h) { this.composer?.setSize(w, h); }

  render(speed = 0, night = false) {
    if (!this.enabled) { this.renderer.render(this.renderer.__scene, this.renderer.__camera); return; }
    if (this.blur) this.blur.uniforms.amount.value = Math.max(0, (speed - 20) / 25);
    if (this.bloom) this.bloom.strength = night ? 0.8 : 0.3;
    this.composer.render();
  }
}
