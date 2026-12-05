// Graphics presets and auto-detection. Tuned so cheap phones stay above 30 fps.
export const PRESETS = {
  low: { name: 'low', surfaceMaps: false, pixelRatio: 0.75, shadows: 0, shadowSize: 0, bloom: false, gtao: false, grade: false, smaa: false, motionBlur: false, grass: 0, roadStep: 0.7, roadDz: 0.9, sceneryDensity: 26, particles: 400, aiCount: 3, antialias: false, far: 260, rainDrops: 1200 },
  medium: { name: 'medium', surfaceMaps: true, pixelRatio: 1, shadows: 1, shadowSize: 1024, bloom: false, gtao: false, grade: true, smaa: false, motionBlur: false, grass: 0, roadStep: 0.5, roadDz: 0.6, sceneryDensity: 18, particles: 900, aiCount: 4, antialias: false, far: 380, rainDrops: 2500 },
  high: { name: 'high', surfaceMaps: true, pixelRatio: 1.5, shadows: 2, shadowSize: 2048, bloom: true, gtao: false, grade: true, smaa: true, motionBlur: true, grass: 1, roadStep: 0.35, roadDz: 0.5, sceneryDensity: 13, particles: 1600, aiCount: 4, antialias: true, far: 520, rainDrops: 5000 },
  ultra: { name: 'ultra', surfaceMaps: true, pixelRatio: 2, shadows: 3, shadowSize: 4096, bloom: true, gtao: true, grade: true, smaa: true, motionBlur: true, grass: 2, roadStep: 0.3, roadDz: 0.4, sceneryDensity: 10, particles: 2500, aiCount: 5, antialias: true, far: 700, rainDrops: 8000 },
};

export function isMobile() {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && window.innerWidth < 1100);
}

export function detectQuality() {
  const mobile = isMobile();
  let gpu = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
  } catch { /* ignore */ }
  const weak = /Mali-4|Mali-T|Adreno \(TM\) [3-5]\d\d|PowerVR|SwiftShader|llvmpipe|Intel\(R\) HD Graphics [2-5]/i.test(gpu);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (mobile) return weak || mem <= 3 || cores <= 4 ? 'low' : 'medium';
  if (weak) return 'low';
  if (/RTX|RX [67]\d\d\d|Apple M[2-9]|Radeon Pro/i.test(gpu) && cores >= 8) return 'ultra';
  return cores >= 4 ? 'high' : 'medium';
}

// Watches frame times during the first seconds of a race and steps down if needed.
export class FpsGovernor {
  constructor(onDowngrade) { this.samples = []; this.onDowngrade = onDowngrade; this.done = false; this.t = 0; }
  sample(dt) {
    if (this.done) return;
    this.t += dt;
    if (this.t < 2) return; // skip warm-up
    this.samples.push(dt);
    if (this.samples.length >= 180) {
      const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
      this.done = true;
      if (1 / avg < 27) this.onDowngrade();
    }
  }
}
