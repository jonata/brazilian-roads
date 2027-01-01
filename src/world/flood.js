// Stretches of road under water. The road dips into a hollow (terrain.js), the water fills it to one
// level, and its shore is wherever the ground comes up through that level: shallow, clear and ragged
// at the rim, opaque in the middle.
import * as THREE from 'three';
import { smooth, vnoise } from './terrain.js';

const US = []; // columns across: metres from the centreline
for (let u = -21; u <= 21; u += 1) US.push(u);

// Water over the ground at (u, z), metres; negative on dry land. The ditches beside the road run on
// for ever, so the water also thins out towards both ends of the stretch and into the fields.
export function floodDepth(terrain, seg, u, z) {
  const wobble = 1.6 * vnoise(u * 0.35, z * 0.3) + 0.7 * vnoise(u * 1.3 + 4, z * 1.1);
  const ends = Math.min(z - seg.z0, seg.z1 - z) + wobble;
  return terrain.floodLevel(seg) - terrain.heightLocal(u, z) - 0.5 * (1 - smooth(0, 6, ends)) - 0.8 * smooth(12, 19, Math.abs(u) + wobble);
}

export function floodGeometry(terrain, seg) {
  const z0 = seg.z0 - 4, n = Math.ceil((seg.z1 - seg.z0 + 8) / 1.2), dz = (seg.z1 - seg.z0 + 8) / n, w = US.length, y = terrain.floodLevel(seg);
  const pos = [], uv = [], depth = [], idx = [];
  for (let j = 0; j <= n; j++) for (const u of US) {
    const z = z0 + j * dz, x = terrain.xAt(u, z);
    pos.push(x, y, z); uv.push(x / 5, z / 5); depth.push(floodDepth(terrain, seg, u, z));
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < w - 1; i++) {
    const a = j * w + i, q = [a, a + w, a + 1, a + w + 1];
    if (q.every(k => depth[k] <= -0.05)) continue; // dry, and not even damp
    idx.push(q[0], q[1], q[2], q[2], q[1], q[3]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(idx);
  return g;
}

// `ripples`: a tiling normal map. `clear`: a rain lagoon over white sand instead of river mud.
export function floodWater(terrain, ripples, clear) {
  const normalMap = ripples.clone();
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(1, 1); normalMap.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ color: clear ? 0x35564f : 0x54401f, roughness: 0.06, metalness: 0, transparent: true, depthWrite: false, normalMap, normalScale: new THREE.Vector2(0.3, 0.3), envMapIntensity: clear ? 0.8 : 0.62 });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float depth; varying float vDepth; varying vec2 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDepth = depth; vAt = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying float vDepth; varying vec2 vAt; float gCalm;
      float ragged(vec2 p) { return sin(p.x * 3.1 + sin(p.y * 2.3) * 1.7) * sin(p.y * 2.7 + sin(p.x * 1.9) * 1.3); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float d = vDepth + 0.012 * ragged(vAt) + 0.008 * ragged(vAt * 2.7 + 3.0);
        float deep = smoothstep(0.0, 0.3, d);
        // scum and bubbles gather in a broken line along the rim
        float rim = smoothstep(0.0, 0.015, d) * smoothstep(0.05, 0.02, d) * smoothstep(-0.1, 0.5, ragged(vAt * 1.3 + 7.0));
        diffuseColor.rgb = mix(diffuseColor.rgb * 1.5, diffuseColor.rgb, deep) + rim * vec3(${clear ? '0.35, 0.38, 0.36' : '0.22, 0.17, 0.10'});
        // gusts: bands of ruffled water that stop mirroring the sky, and drifts of leaves and foam
        vec2 w = vAt * 0.16 + 0.5 * vec2(sin(vAt.y * 0.11), sin(vAt.x * 0.13));
        float gust = smoothstep(-0.25, 0.6, ragged(w) + 0.5 * ragged(w * 2.3 + 1.7));
        float drift = smoothstep(0.55, 0.9, ragged(vAt * 0.42 + 5.0)) * smoothstep(0.25, 0.75, ragged(vAt * 6.1)) * smoothstep(0.05, 0.12, d);
        diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.72, 1.2, gust), ${clear ? 'vec3(0.20, 0.22, 0.17)' : 'vec3(0.07, 0.075, 0.03)'}, drift * 0.75);
        gCalm = (1.0 - gust) * (1.0 - drift);
        diffuseColor.a = max(smoothstep(0.0, 0.035, d) * mix(0.42, ${clear ? '0.86' : '0.94'}, deep), rim * 0.6);
        // the ground it has just left is dark and wet
        float damp = smoothstep(-0.05, -0.004, d) * (1.0 - smoothstep(0.0, 0.03, d)) * ${clear ? '0.22' : '0.5'};
        diffuseColor.rgb *= mix(1.0, 0.25, damp * (1.0 - diffuseColor.a)); diffuseColor.a = max(diffuseColor.a, damp);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.42, roughnessFactor, gCalm);');
  };
  mat.customProgramCacheKey = () => 'flood' + !!clear;
  return terrain.segments.filter(s => s.type === 'flood').map(seg => {
    const m = new THREE.Mesh(floodGeometry(terrain, seg), mat);
    m.receiveShadow = true;
    m.onBeforeRender = () => { const t = performance.now() * 1e-5; normalMap.offset.set(t * 1.3, t * 2.1); };
    return m;
  });
}
