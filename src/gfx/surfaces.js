// Physically based road and ground surfaces generated at load time: asphalt micro-relief normal
// map, roughness variation, and a world-space wetness model (darker albedo, glossy film, puddles
// that go mirror-flat) driven by the weather.
import * as THREE from 'three';

const cache = new Map();

// Tileable value noise, summed over octaves; returns a Float32Array in [0, 1].
function fbm(size, octaves, seed, base = 4) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base << o;
    const g = new Float32Array(cells * cells).map(rnd);
    const step = size / cells;
    for (let y = 0; y < size; y++) {
      const gy = y / step, y0 = Math.floor(gy) % cells, y1 = (y0 + 1) % cells, fy = gy - Math.floor(gy), sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < size; x++) {
        const gx = x / step, x0 = Math.floor(gx) % cells, x1 = (x0 + 1) % cells, fx = gx - Math.floor(gx), sx = fx * fx * (3 - 2 * fx);
        const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
        out[y * size + x] += amp * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy);
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function dataTexture(size, fill, { srgb = false, repeat = true } = {}) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) fill(i, data, i * 4);
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// Normal map from a height field (central differences, wrapping).
function normalFromHeight(h, size, strength) {
  return dataTexture(size, (i, d, o) => {
    const x = i % size, y = (i / size) | 0;
    const l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
    const u = h[((y - 1 + size) % size) * size + x], dn = h[((y + 1) % size) * size + x];
    const nx = (l - r) * strength, ny = (u - dn) * strength, nz = 1;
    const len = Math.hypot(nx, ny, nz);
    d[o] = (nx / len * 0.5 + 0.5) * 255; d[o + 1] = (ny / len * 0.5 + 0.5) * 255; d[o + 2] = (nz / len * 0.5 + 0.5) * 255; d[o + 3] = 255;
  });
}

// Asphalt: aggregate grains on top of gentle undulation.
export function asphaltMaps() {
  if (cache.has('asphalt')) return cache.get('asphalt');
  const N = 512;
  const low = fbm(N, 5, 1234, 8);
  const h = new Float32Array(N * N);
  let s = 99;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < h.length; i++) h[i] = low[i] * 0.6;
  // aggregate stones: small bumps with sharp edges
  for (let k = 0; k < 9000; k++) {
    const cx = rnd() * N, cy = rnd() * N, r = 0.8 + rnd() * 2.2, ht = 0.3 + rnd() * 0.5;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d < 1) { const i = ((y + N) % N) * N + ((x + N) % N); h[i] = Math.max(h[i], ht * Math.sqrt(1 - d * d)); }
    }
  }
  const normal = normalFromHeight(h, N, 2.2);
  // roughness: grains are a little shinier (polished by tyres), binder is matte
  const rough = dataTexture(N, (i, d, o) => { const v = 0.95 - h[i] * 0.35 - low[i] * 0.1; d[o] = d[o + 1] = d[o + 2] = Math.max(0, Math.min(1, v)) * 255; d[o + 3] = 255; });
  const maps = { normal, rough };
  cache.set('asphalt', maps);
  return maps;
}

// Scanned PBR sets (Poly Haven, CC0) in public/assets/textures/, 1024² WebP. `avg` is the mean
// albedo, so a set can be tinted to any target colour (color = target / avg).
export const PHOTO_SETS = {
  asphalt: { name: 'asphalt_02', avg: [0.355, 0.352, 0.332] },
  grass: { name: 'aerial_grass_rock', avg: [0.446, 0.381, 0.143] },
  laterite: { name: 'red_laterite_soil_stones', avg: [0.396, 0.244, 0.182] },
  leaves: { name: 'forest_leaves_02', avg: [0.557, 0.440, 0.229] },
};

const loader = new THREE.TextureLoader();

function photo(file, srgb) {
  const t = loader.load(import.meta.env.BASE_URL + 'assets/textures/' + file);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// { map, normal, rough, avg } for a PHOTO_SETS key; textures fill in once loaded.
export function photoSet(key) {
  if (cache.has('photo' + key)) return cache.get('photo' + key);
  const { name, avg } = PHOTO_SETS[key];
  const set = { map: photo(name + '_diff.webp', true), normal: photo(name + '_nor.webp'), rough: photo(name + '_rough.webp'), avg: new THREE.Color().setRGB(...avg, THREE.SRGBColorSpace) };
  cache.set('photo' + key, set);
  return set;
}

// Low-frequency mask: puddles where it is high, used in world space (one tile ≈ 30 m).
export function puddleMask() {
  if (cache.has('puddle')) return cache.get('puddle');
  const N = 256;
  const n = fbm(N, 4, 777, 4);
  const t = dataTexture(N, (i, d, o) => { d[o] = d[o + 1] = d[o + 2] = n[i] * 255; d[o + 3] = 255; });
  cache.set('puddle', t);
  return t;
}

// Shared uniforms: the weather updates `wet` every frame.
export const surfaceUniforms = { uWet: { value: 0 }, tPuddle: { value: null } };

// Patch a MeshStandardMaterial with world-space wetness and large-scale colour variation.
// `puddles` lets standing water form (roads); terrain only darkens and gets a sheen.
// `detail` multiplies a photo albedo in world space (tile `detailScale` metres) onto the
// asphalt strip of the road texture (u between 1/14 and 13/14), normalised by its mean colour.
// `grey` keeps only the albedo's luminance (the material colour sets the hue).
// `detile` lays the albedo down a second time, larger and turned, in patches: no visible repeat.
// `toned` takes the hue from the vertex colours, the ground's albedo, and the scan's relief only.
// `surf` (a texture) enables unpaved stretches: the geometry's `surf` attribute (x dirt, y mud,
// 0..1, z wheel tracks) swaps the asphalt and its markings for photo earth, dry or dark and wet.
// Wind ripples on sand: long wavering crests a hand apart, gone where they would be finer than a pixel.
const RIPPLES = `
  {
    vec2 w = vWPos.xz; float bend = texture2D(tPuddle, w / 19.0).r * 9.0 + texture2D(tPuddle, w / 4.1).r * 1.6;
    float ph = (w.x * 0.45 + w.y) * 22.0 + bend * 3.0, keep = 1.0 - smoothstep(0.4, 1.6, fwidth(ph));
    float patchy = smoothstep(0.3, 0.6, texture2D(tPuddle, w / 27.0 + 0.3).r);
    vec3 lean = (viewMatrix * vec4(0.45, 0.0, 1.0, 0.0)).xyz;
    normal = normalize(normal + lean * (cos(ph) * 0.2 + cos(ph * 2.0) * 0.07) * keep * (0.35 + 0.65 * patchy));
  }`;

export function wettable(material, { puddles = true, macro = 0.25, gloss = 0.08, detail = null, detailScale = 2.4, surf = null, grey = false, detile = false, toned = false, edge = null, ripples = false } = {}) {
  surfaceUniforms.tPuddle.value ||= puddleMask();
  material.onBeforeCompile = sh => {
    sh.uniforms.uWet = surfaceUniforms.uWet;
    sh.uniforms.tPuddle = surfaceUniforms.tPuddle;
    if (detail) {
      sh.uniforms.tDetail = { value: detail.map };
      sh.uniforms.uDetailAvg = { value: detail.avg };
    }
    if (surf) sh.uniforms.tSurf = { value: surf };
    if (edge) { sh.uniforms.uEdge = { value: edge.tint || new THREE.Color(1, 1, 1) }; sh.uniforms.uDrift = { value: edge.drift || 0 }; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;${surf ? '\nattribute vec3 surf; varying vec3 vSurf;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;${surf ? '\nvSurf = surf;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nuniform float uWet;\nuniform sampler2D tPuddle;\nfloat gPuddle;${edge ? '\nuniform vec3 uEdge; uniform float uDrift;' : ''}${detail ? '\nuniform sampler2D tDetail;\nuniform vec3 uDetailAvg;' : ''}${surf ? '\nuniform sampler2D tSurf; varying vec3 vSurf;' : ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${detile ? `{
          vec3 again = texture2D(map, mat2(0.8, -0.6, 0.6, 0.8) * vWPos.xz / 15.0).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * again, 0.25 + 0.6 * smoothstep(0.38, 0.62, texture2D(tPuddle, vWPos.xz / 47.0).r));
        }` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${grey ? `{
          // a scan in the wrong hue (red earth for white sand): keep its light and shade only,
          // the material colour gives the hue
          vec3 texel = diffuseColor.rgb / max(diffuse, vec3(1e-3));
          diffuseColor.rgb = diffuse * dot(texel, vec3(0.299, 0.587, 0.114));
        }` : ''}
        ${toned ? `{
          // the vertex colour is the ground's own albedo, the scan only its light and shade
          diffuseColor.rgb = diffuse * vColor.rgb * dot(diffuseColor.rgb / max(diffuse * vColor.rgb, vec3(1e-3)), vec3(0.2126, 0.7152, 0.0722));
        }` : ''}
        ${detail ? `{
          float strip = smoothstep(0.065, 0.08, vMapUv.x) * smoothstep(0.935, 0.92, vMapUv.x);
          vec3 det = texture2D(tDetail, vWPos.xz / ${detailScale.toFixed(2)}).rgb / uDetailAvg;
          diffuseColor.rgb *= mix(vec3(1.0), clamp(det, 0.0, 2.0), strip);
        }` : ''}
        ${edge ? `{
          // the asphalt ends in a broken line: bites taken out of it, loose chunks beyond, then the
          // earth (or sand, which drifts in over the paint) of the field next to it
          float au = abs(vMapUv.x - 0.5) * 14.0, side = sign(vMapUv.x - 0.5) * 3.7;
          float n1 = texture2D(tPuddle, vWPos.xz / 5.3 + side).r - 0.5, n2 = texture2D(tPuddle, vWPos.zx / 1.1 + side).r - 0.5, n3 = texture2D(tPuddle, vWPos.xz / 0.23).r - 0.5;
          float over = au - 6.12 + n1 * 0.7 + n2 * 0.45 + n3 * 0.12 + uDrift * (0.15 + n1 * 1.6);
          float soft = max(0.03, fwidth(au)) + uDrift * 0.16, ground = smoothstep(-soft, soft, over);
          float chunk = smoothstep(0.17, 0.21, n3 + n2 * 0.35) * (1.0 - smoothstep(0.1, 0.55, over)) * (1.0 - uDrift);
          vec3 soil = texture2D(tSurf, vWPos.xz / 3.2).rgb;
          float l = dot(soil, vec3(0.2126, 0.7152, 0.0722));
          soil = ${edge.tint ? 'true' : 'false'} ? uEdge * l : mix(soil, vec3(l) * vec3(1.25, 1.05, 0.8), 0.35) * 1.1 * uEdge;
          diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(-0.35, 0.0, over) * (1.0 - uDrift); // dust and damp along the lip
          diffuseColor.rgb = mix(diffuseColor.rgb, soil * (0.85 + 0.5 * (n2 + 0.2)), ground * (1.0 - chunk));
          roughnessFactor = mix(roughnessFactor, 0.97, ground);
        }` : ''}
        ${surf ? `{
          vec3 earth = texture2D(tSurf, vWPos.xz / 3.2).rgb;${grey ? '\n          earth = vec3(dot(earth, vec3(0.299, 0.587, 0.114))) * vec3(1.5, 1.4, 1.2); // pale sand shoulders' : ''}
          float clump = texture2D(tPuddle, vWPos.xz / 7.0).r;
          float dirtK = smoothstep(0.35, 0.65, vSurf.x + (clump - 0.5) * 0.7); // ragged edges
          // the driven earth is paler and more ochre than the fields (dust, sun-baked), ruts darker
          vec3 driven = mix(earth, vec3(dot(earth, vec3(0.33))) * vec3(1.25, 1.05, 0.8), 0.35) * 1.18;
          diffuseColor.rgb = mix(diffuseColor.rgb, driven * mix(0.85, 1.15, clump) * (1.0 - vSurf.z * 0.32), dirtK);
          diffuseColor.rgb = mix(diffuseColor.rgb, earth * vec3(0.32, 0.25, 0.19), vSurf.y);
          roughnessFactor = mix(roughnessFactor, 0.97 - vSurf.z * 0.15, dirtK);
          roughnessFactor = mix(roughnessFactor, 0.22, vSurf.y);
        }` : ''}
        float macroN = texture2D(tPuddle, vWPos.xz / 90.0).r;
        diffuseColor.rgb *= 1.0 + (macroN - 0.5) * ${macro.toFixed(3)};
        float pm = texture2D(tPuddle, vWPos.xz / 31.0 + 0.37).r;
        gPuddle = ${puddles ? 'smoothstep(0.56, 0.64, pm) * smoothstep(0.15, 0.6, uWet)' : '0.0'};
        float film = uWet * (0.6 + 0.4 * smoothstep(0.3, 0.6, pm));
        diffuseColor.rgb *= mix(1.0, 0.5, film);
        roughnessFactor = mix(roughnessFactor, ${gloss.toFixed(3)}, film * 0.75);
        roughnessFactor = mix(roughnessFactor, 0.02, gPuddle);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, gPuddle);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, max(gPuddle, uWet * 0.5)));' + (ripples ? RIPPLES : ''));
  };
  material.customProgramCacheKey = () => 'wettable' + puddles + macro + gloss + !!detail + detailScale + !!surf + grey + detile + toned + !!edge + !!edge?.tint + ripples;
  return material;
}
