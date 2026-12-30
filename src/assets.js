// Optional real 3D assets. scripts/optimize-assets.mjs writes public/assets/manifest.json listing
// optimized GLBs; anything not listed falls back to the procedural models.
import { ImageBitmapLoader } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { loadCharacterLibrary } from './world/characters.js';

const BASE = import.meta.env.BASE_URL;
let manifest = null;
let loader = null;
const cache = new Map();

// Decoding a model's embedded image can fail when the device is short of memory (several large
// models decoding at once on a phone): try it twice more before the texture is given up.
const loadBitmap = ImageBitmapLoader.prototype.load;
ImageBitmapLoader.prototype.load = function (url, onLoad, onProgress, onError) {
  let tries = 0;
  const attempt = () => loadBitmap.call(this, url, onLoad, onProgress, e => (++tries < 3 ? setTimeout(attempt, 250 * tries) : onError?.(e)));
  return attempt();
};

export function getLoader(renderer) {
  if (loader) return loader;
  loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  if (renderer) {
    const ktx2 = new KTX2Loader().setTranscoderPath(BASE + 'basis/').detectSupport(renderer);
    loader.setKTX2Loader(ktx2);
  }
  return loader;
}

export async function loadManifest() {
  if (manifest) return manifest;
  try {
    const r = await fetch(BASE + 'assets/manifest.json', { cache: 'no-cache' });
    manifest = r.ok ? await r.json() : {};
  } catch { manifest = {}; }
  for (const k of ['vehicles', 'props', 'animals']) manifest[k] ||= {};
  for (const k of ['characters', 'animations', 'people']) manifest[k] ||= [];
  for (const k of ['characters', 'animations', 'people']) manifest[k].forEach(e => (e.file = BASE + e.file));
  return manifest;
}

export async function initCharacters(renderer) {
  const m = await loadManifest();
  return loadCharacterLibrary(m, getLoader(renderer));
}

// Loaded lazily (per route / per selected vehicle) and cached.
// `lod` picks the simplified copy (fewer triangles, 512 px textures) the pipeline writes next to it.
export async function loadVehicleGLB(id, renderer, lod = false) {
  const m = await loadManifest();
  const entry = m.vehicles[id];
  if (!entry) return null;
  const file = lod ? entry.file.replace(/\.glb$/, '.lod1.glb') : entry.file;
  if (!cache.has(file)) cache.set(file, getLoader(renderer).loadAsync(BASE + file).then(g => g.scene).catch(() => null));
  const scene = await cache.get(file);
  if (!scene) return null;
  const c = scene.clone(true);
  c.userData.yaw = entry.yaw || 0;
  c.userData.tint = entry.tint || null;
  c.userData.paint = entry.paint || null;
  c.userData.wheels = entry.wheels !== false;
  c.userData.shift = entry.shift || 0;
  return c;
}

// The seated drivers (scripts/make-drivers.mjs), shared: CarModel.seatDriver copies the one it needs.
export async function loadDrivers(renderer) {
  const file = BASE + 'assets/characters/drivers.glb';
  if (!cache.has(file)) cache.set(file, getLoader(renderer).loadAsync(file).then(g => g.scene).catch(() => null));
  return cache.get(file);
}

// Scenery props by manifest name (e.g. 'palm', 'ph_old_tyre'), loaded once per race: a map of
// name -> scene (shared, not cloned: scatterGLB instances its meshes). Missing ones are skipped.
export async function loadProps(names, renderer, lod = false) {
  const m = await loadManifest();
  const out = {};
  await Promise.all(names.map(async n => {
    const entry = m.props[n];
    if (!entry) return;
    const file = lod ? entry.file.replace(/\.glb$/, '.lod1.glb') : entry.file;
    if (!cache.has(file)) cache.set(file, getLoader(renderer).loadAsync(BASE + file).then(g => g.scene).catch(() => null));
    const scene = await cache.get(file);
    if (scene) out[n] = scene;
  }));
  return out;
}


// Rigged animals by manifest name ('horse', 'donkey', 'dog'): name -> { scene, animations }, shared;
// callers clone with SkeletonUtils so each one keeps its own skeleton.
export async function loadAnimals(names, renderer) {
  const m = await loadManifest();
  const out = {};
  await Promise.all(names.map(async n => {
    const entry = m.animals[n];
    if (!entry) return;
    if (!cache.has(entry.file)) cache.set(entry.file, getLoader(renderer).loadAsync(BASE + entry.file).catch(() => null));
    const g = await cache.get(entry.file);
    if (g) out[n] = { scene: g.scene, animations: g.animations };
  }));
  return out;
}
