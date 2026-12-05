// Optional real 3D assets. scripts/optimize-assets.mjs writes public/assets/manifest.json listing
// optimized GLBs; anything not listed falls back to the procedural models.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { loadCharacterLibrary } from './world/characters.js';

const BASE = import.meta.env.BASE_URL;
let manifest = null;
let loader = null;
const cache = new Map();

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
  for (const k of ['vehicles', 'props']) manifest[k] ||= {};
  for (const k of ['characters', 'animations']) manifest[k] ||= [];
  for (const k of ['characters', 'animations']) manifest[k].forEach(e => (e.file = BASE + e.file));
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
  return c;
}

export function missingAssets(vehicles) {
  const m = manifest || { vehicles: {}, characters: [], animations: [] };
  return {
    vehicles: vehicles.filter(v => !m.vehicles[v.id]).map(v => v.name),
    characters: m.characters.length === 0,
    animations: m.animations.length === 0,
  };
}
