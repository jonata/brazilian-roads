// The Serra do Rio do Rastro: a basalt wall on the mountain side of the road, a battered guard rail
// over the drop, chevron boards in the bends and, past the edge, ranges fading into the valley mist.
// The ground underneath (terrain.js: cliff, wallHeight) is what cars collide with; everything here
// is laid over it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_HALF, RAIL, ROCK, vnoise, smooth } from './terrain.js';
import { photoSet, surfaceUniforms } from '../gfx/surfaces.js';

// Stretches of z where test(z) holds, in steps of dz.
function runs(terrain, test, dz = 1) {
  const out = [];
  let from = null;
  for (let z = terrain.start; z <= terrain.end; z += dz) {
    if (test(z)) from ??= z;
    else if (from !== null) { out.push([from, z]); from = null; }
  }
  if (from !== null) out.push([from, terrain.end]);
  return out;
}

// ---- rock ----
const rockMats = {};
// `smooth`: weathered round instead of split along its faces. `cut`: a face blasted for a road, with
// its beds of stone and the half-round marks of the drill (needs uv in units of CUT metres).
const CUT = 3.4;
export function rockMaterial(smooth = false, cut = false) {
  const kind = cut ? 'cut' : smooth;
  if (rockMats[kind]) return rockMats[kind];
  // the stony laterite scan, read as grey: its relief and grain, the colour comes from the vertices
  const scan = photoSet('laterite');
  const rockMat = (rockMats[kind] = new THREE.MeshStandardMaterial({ map: scan.map, normalMap: scan.normal, normalScale: new THREE.Vector2(1.6, 1.6), vertexColors: true, roughness: 0.95, flatShading: !smooth && !cut, envMapIntensity: 0.6, side: THREE.DoubleSide }));
  rockMat.onBeforeCompile = sh => {
    sh.uniforms.uWet = surfaceUniforms.uWet;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWet;
        ${cut ? `
        float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
        float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float lump(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        // relief of the cut in metres, x across and y up; .y of the result is its shade
        vec2 cutFace(vec2 p) {
          // beds of uneven thickness that dip a little, parted only here and there
          float y = p.y - 0.07 * p.x + 1.5 * lump(p * vec2(0.13, 0.2)) + 0.35 * lump(p * vec2(0.6, 0.5));
          float bed = y / 2.1 + 0.3 * sin(y * 1.1), id = floor(bed), k = fract(bed);
          float open = smoothstep(0.45, 0.7, lump(p * vec2(0.28, 0.7) + 17.0)), joint = mix(1.0, smoothstep(0.0, 0.05, k) * smoothstep(1.0, 0.96, k), open);
          // broken blocks: the folds of the noise are the arrises
          float a = abs(lump(p * vec2(0.55, 0.8)) - 0.5) * 2.0, b = abs(lump(p * vec2(1.5, 2.1) + 5.0) - 0.5) * 2.0;
          // half of the drill's holes, where the face split along them
          float n = floor(p.x / 1.3), c = (fract(p.x / 1.3) - 0.3 - 0.4 * hash1(n)) / 0.06;
          float bore = smoothstep(0.55, 0.62, lump(vec2(n * 7.3, p.y * 0.35))) * max(0.0, 1.0 - c * c);
          return vec2(0.06 * joint + 0.18 * a + 0.07 * b - 0.05 * bore, mix(0.55, 1.0, joint) * (0.82 + 0.18 * smoothstep(0.0, 0.3, a)) * (0.84 + 0.16 * smoothstep(0.0, 0.3, b)) * (1.0 - 0.25 * bore) * (0.86 + 0.28 * hash1(id + 2.0)));
        }` : ''}`)
      .replace('#include <map_fragment>', `{
        float fine = dot(texture2D(map, vMapUv).rgb, vec3(0.299, 0.587, 0.114));
        float broad = dot(texture2D(map, vMapUv * 0.23 + 0.31).rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb *= clamp((fine * 0.6 + broad * 0.4) / 0.052, 0.3, 2.4);
        ${cut ? `diffuseColor.rgb *= cutFace(vMapUv * ${CUT.toFixed(1)}).y;` : ''}
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${cut ? `{
          vec2 at = vMapUv * ${CUT.toFixed(1)};
          float near = 1.0 - smoothstep(0.03, 0.16, fwidth(at.y)), h = cutFace(at).x; // too far to tell: would only shimmer
          // measured a pixel away each way: differences between neighbours would show as dots
          float hx = (cutFace(at + dFdx(at)).x - h) * near, hy = (cutFace(at + dFdy(at)).x - h) * near;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - 0.8 * sign(det) * (hx * r1 + hy * r2));
        }` : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\ndiffuseColor.rgb *= 1.0 - uWet * 0.4;\nroughnessFactor = mix(roughnessFactor, 0.35, uWet * 0.7);');
  };
  rockMat.customProgramCacheKey = () => 'serra-rock' + kind;
  return rockMat;
}

// Shape of the face: big buttresses, columns of basalt and ledges where one lava flow ends and the
// next begins. Metres towards the road (+) or into the mountain (-).
export function relief(s, y) {
  const ledge = y / 3.1 + vnoise(s * 0.05, 1.3) * 0.7, k = ledge - Math.floor(ledge);
  // each flow stands a little proud towards its top, then steps back in a shelf: nothing overhangs
  // nothing finer than the mesh can carry: the small breaks are drawn by the material
  return 1.1 * vnoise(s * 0.09, y * 0.07) + 0.7 * vnoise(s * 0.24 + 9, y * 0.12) + 0.25 * vnoise(s * 0.45, y * 0.3 + 4)
    + 0.75 * (k < 0.7 ? 0.05 + k * 0.4 : 0.33 - (k - 0.7) * 0.93);
}

// Position (u, y above the road edge) of the face at height fraction v, for the wall's side.
export function face(terrain, side, z, v) {
  const m = Math.max(0, terrain.cliff(side, z)), H = terrain.wallHeight(z) * m, y = H * v;
  // the foot never comes nearer than the collider in front of it
  const t = Math.max(ROCK - 0.1, ROCK + 0.75 + 3.9 * v ** 1.25 - relief(terrain.arc(z) * side, y) * Math.min(1, 0.35 + v * 3) * Math.min(1, m * 2));
  return { u: side * (ROAD_HALF + t), y };
}

export function rockWall(terrain, quality) {
  const ROWS = quality.shadows > 1 ? 20 : quality.surfaceMaps ? 12 : 8, step = quality.shadows > 1 ? 0.45 : quality.surfaceMaps ? 0.8 : 1.4;
  const basalt = new THREE.Color(0xa3937c), dark = new THREE.Color(0x685a4a), rust = new THREE.Color(0x9a7452), moss = new THREE.Color(0x5b7f36), c = new THREE.Color();
  const meshes = [];
  for (const side of [-1, 1]) for (const [a, b] of runs(terrain, z => terrain.cliff(side, z) > 0.03)) {
    for (let from = a; from < b; from += 60) {
      const to = Math.min(b, from + 60), n = Math.max(1, Math.round((to - from) / step)), pos = [], uv = [], col = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const z = from + ((to - from) * i) / n, y0 = terrain.heightLocal(side * ROAD_HALF, z), s = terrain.arc(z);
        for (let r = 0; r <= ROWS + 1; r++) {
          const v = Math.min(1, r / ROWS), f = face(terrain, side, z, v);
          // buried foot, and a last row folded back into the slope behind the lip
          // (both follow the ground down where the spur outside a bend falls away)
          const u = r > ROWS ? f.u + side * 3 : f.u;
          const y = r === 0 || r > ROWS ? Math.min(r ? f.y - 1.2 : -0.7, terrain.heightLocal(u, z) - y0 - 0.7) : f.y;
          pos.push(terrain.xAt(u, z), y0 + y, z);
          uv.push(s / CUT, y / CUT);
          const streak = vnoise(s * 0.8, y * 0.06 + 3), patch = vnoise(s * 0.16, y * 0.35 + 11);
          c.copy(basalt).lerp(dark, Math.max(0, streak) * 0.75).lerp(rust, Math.max(0, patch - 0.25) * 0.8);
          // moss in clumps: thick under the lip and at the foot, on the shelves in between
          const clump = 0.5 + 0.5 * vnoise(s * 1.9 + 3, y * 2.3) + 0.35 * vnoise(s * 4.3, y * 4.7);
          c.lerp(moss, Math.min(0.9, smooth(0.45, 0.8, clump * (smooth(0.6, 1, v + patch * 0.25) + smooth(0.2, 0, v) * 0.7 + smooth(0.2, 0.6, -patch) * 0.8))));
          c.multiplyScalar(0.62 + 0.38 * smooth(-0.9, 0.7, relief(s * side, f.y)) + 0.1 * v); // shade in the clefts
          col.push(c.r, c.g, c.b);
        }
      }
      const w = ROWS + 2;
      for (let i = 0; i < n; i++) for (let r = 0; r < ROWS + 1; r++) {
        const p = i * w + r, q = p + 1, p2 = p + w, q2 = p2 + 1;
        idx.push(...(side > 0 ? [p, q, p2, q, q2, p2] : [p, p2, q, q, p2, q2]));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, rockMaterial(false, true));
      m.receiveShadow = true;
      m.castShadow = quality.shadows > 1;
      meshes.push(m);
    }
  }
  return meshes;
}

// ---- guard rail ----
// W-shaped steel beam on posts. Every so often somebody has already tested it: the beam is bent
// outwards and sags, and one stretch in a while is freshly painted by the town hall.
const BEAM = [[0, 0.42], [-0.07, 0.47], [-0.07, 0.53], [0, 0.585], [-0.07, 0.64], [-0.07, 0.7], [0, 0.75]];

export function guardRail(terrain) {
  const pos = [], col = [], idx = [], posts = [];
  const steel = new THREE.Color(0x9da3a5), rust = new THREE.Color(0x7c4a2c), paint = new THREE.Color(0xe8c22a), c = new THREE.Color();
  for (const side of [-1, 1]) for (const [a, b] of runs(terrain, z => terrain.cliff(side, z) < 0.15)) {
    const s0 = terrain.arc(a), len = terrain.arc(b) - s0, n = Math.max(1, Math.round(len / 1.5)), base = pos.length / 3;
    let z = a;
    for (let i = 0; i <= n; i++) {
      const s = s0 + (len * i) / n;
      while (z < b && terrain.arc(z) < s) z += 0.1;
      const hit = smooth(0.62, 0.95, vnoise(s * 0.045, side * 5.7)), out = hit * 0.55, sag = hit * 0.3;
      const y = terrain.heightLocal(side * (ROAD_HALF + RAIL), z);
      const old = Math.min(1, Math.max(0, vnoise(s * 0.12, 3.3 * side) * 1.3) + hit * 0.7), fresh = vnoise(s * 0.02, 17 * side) > 0.62;
      for (const [du, h] of BEAM) {
        pos.push(terrain.xAt(side * (ROAD_HALF + RAIL + du + out), z), y + h + 0.1 - sag, z);
        c.copy(fresh ? paint : steel).lerp(rust, old * (fresh ? 0.3 : 0.75)).multiplyScalar(du ? 1 : 0.7);
        col.push(c.r, c.g, c.b);
      }
      if (i % 2 === 0) {
        const p = new THREE.BoxGeometry(0.12, 1.1, 0.16).toNonIndexed();
        p.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(terrain.xAt(side * (ROAD_HALF + RAIL + 0.1 + out), z), y + 0.3 - sag * 0.5, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, terrain.heading(z), -side * hit * 0.4, 'YXZ')), new THREE.Vector3(1, 1, 1)));
        c.copy(steel).lerp(rust, 0.35 + old * 0.4).multiplyScalar(0.75);
        p.deleteAttribute('uv');
        p.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
        posts.push(p);
      }
      if (i < n) for (let k = 0; k < BEAM.length - 1; k++) {
        const p = base + i * BEAM.length + k, q = p + BEAM.length;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = [mergeGeometries([g.toNonIndexed(), ...posts])];
  const m = new THREE.Mesh(out[0], new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide }));
  m.receiveShadow = true; m.castShadow = true;
  return [m];
}

// ---- chevron boards round the outside of each switchback ----
export function bends(terrain) {
  const out = [];
  for (let z = terrain.start + 1; z < terrain.end; z++) {
    const a = terrain.tab(terrain.wTab, z - 1), b = terrain.tab(terrain.wTab, z);
    if (a * b <= 0 && a !== b && (out.at(-1)?.z ?? -99) < z - 5) out.push({ z, side: Math.sign(a - b) }); // the outside: +u when the road turns from +x to -x
  }
  return out;
}

export function chevrons(terrain) {
  const c = document.createElement('canvas'); c.width = 96; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#f2c200'; x.fillRect(0, 0, 96, 128);
  x.fillStyle = '#111'; x.beginPath();
  for (const [px, py] of [[14, 12], [44, 12], [82, 64], [44, 116], [14, 116], [52, 64]]) x.lineTo(px, py);
  x.fill();
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const plates = [], backs = [];
  for (const { z, side } of bends(terrain)) for (let k = -3; k <= 3; k++) {
    const zz = z + k * 5;
    if (zz < 5 || zz > terrain.length) continue;
    const u = side * (ROAD_HALF + RAIL + 0.45), px = terrain.xAt(u, zz), y = terrain.heightLocal(u, zz);
    // turned to whoever is coming down the road; the arrow points into the bend, away from the board
    const at = new THREE.Matrix4().makeRotationY(terrain.heading(zz - 7) + Math.PI + side * 0.35).setPosition(px, y, zz);
    const plate = new THREE.PlaneGeometry(0.6, 0.8).translate(0, 1.55, 0.03);
    if (side < 0) { const uv = plate.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
    plates.push(plate.applyMatrix4(at));
    backs.push(new THREE.BoxGeometry(0.6, 0.8, 0.02).translate(0, 1.55, 0).applyMatrix4(at), new THREE.BoxGeometry(0.07, 1.9, 0.07).translate(0, 0.6, -0.04).applyMatrix4(at));
  }
  if (!plates.length) return [];
  return [
    new THREE.Mesh(mergeGeometries(plates), new THREE.MeshStandardMaterial({ map, roughness: 0.55 })),
    new THREE.Mesh(mergeGeometries(backs), new THREE.MeshStandardMaterial({ color: 0x8b9092, roughness: 0.6, metalness: 0.3 })),
  ];
}

// ---- the view ----
// The slopes sink into the valley mist before their mesh ends: 0 (clear) to 1 (gone) per vertex,
// by depth below the road and by distance from it, in uneven banks.
export function valleyMist(terrain, pos, cols) {
  const out = new Float32Array(pos.length / 3);
  for (let i = 0; i < out.length; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], bank = 7 * vnoise(x * 0.035, z * 0.035);
    out[i] = Math.max(smooth(10, 38, terrain.base(z) - y + bank), smooth(40, 64, Math.abs(cols[i % cols.length]) + bank));
  }
  return out;
}

export function sinkIntoMist(material) {
  const patch = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (sh, r) => {
    patch(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float mist; varying float vMist;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMist = mist;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vMist;')
      // first into the mist's colour, then thinning out grain by grain, so the mesh has no outline
      // against the ranges behind it
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        #ifdef USE_FOG
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(0.0, 0.6, vMist));
        #endif
        if (vMist > 0.55 + 0.44 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
  };
  material.customProgramCacheKey = () => key() + 'mist';
}

// Ranges behind ranges, each paler than the one in front, standing in a sea of mist far below the
// road. They travel with the player like the sky does.
export function mountainRanges(theme, far) {
  const g = new THREE.Group(), R = (far + 80) * 0.9;
  const fog = new THREE.Color(theme.fog), near = new THREE.Color(0x3d6170), c = new THREE.Color();
  const N = 220;
  // radius, height of the peaks, height of the foot, strength of the colour, seed
  [[1, 46, -60, 0.24, 3], [0.94, 26, -70, 0.42, 11], [0.88, 2, -80, 0.6, 23], [0.82, -26, -95, 0.78, 37]].forEach(([k, top, foot, strong, seed], layer) => {
    const pos = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      // noise on a circle, so the ring closes; sharp crests from the folded octave
      const fold = 1 - Math.abs(vnoise(x * 3.2 + seed, z * 3.2)), h = (far / 520) * (top + 34 * vnoise(x * 1.7 + seed, z * 1.7 - seed) + 26 * (fold - 0.6) + 7 * vnoise(x * 13 + seed, z * 13) + 2.5 * vnoise(x * 40, z * 40 + seed));
      const y0 = foot * (far / 520);
      for (const [y, s] of [[y0 - 160, 0], [y0, 0], [y0 + (h - y0) * 0.55, strong * 0.55], [h, strong]]) {
        pos.push(x * R * k, y, z * R * k);
        c.copy(fog).lerp(near, s);
        col.push(c.r, c.g, c.b);
      }
      if (i < N) for (let r = 0; r < 3; r++) { const p = i * 4 + r, q = p + 4; idx.push(p, p + 1, q, p + 1, q + 1, q); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    m.frustumCulled = false;
    m.renderOrder = -5 + layer;
    g.add(m);
  });
  return g;
}
