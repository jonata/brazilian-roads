// Brazilian roadside buildings: a photographed facade (bar, house, borracharia, mercadinho) on a
// one-storey box, side walls in the same material, a terracotta gable roof with overhangs and,
// on some, the blue caixa d'água. Each kit is one multi-material mesh, instanced by scatterGLB.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import facadeBar from './img/facade_bar.webp';
import facadeHouse from './img/facade_house.webp';
import facadeBorracharia from './img/facade_borracharia.webp';
import facadeMercadinho from './img/facade_mercadinho.webp';
import sideBar from './img/side_bar.webp';
import sideHouse from './img/side_house.webp';
import sideBorracharia from './img/side_borracharia.webp';
import sideMercadinho from './img/side_mercadinho.webp';

export const HOUSE_KITS = ['bar', 'house', 'borracharia', 'mercadinho'];
const IMGS = {
  bar: [facadeBar, sideBar], house: [facadeHouse, sideHouse],
  borracharia: [facadeBorracharia, sideBorracharia], mercadinho: [facadeMercadinho, sideMercadinho],
};

const loader = new THREE.TextureLoader();
const tex = (url, repeat = false) => {
  const t = loader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

// terracotta "telha colonial" rows, drawn once
let roofTex = null;
function roofTexture() {
  if (roofTex) return roofTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#7a3a22'; ctx.fillRect(0, 0, 256, 256);
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const x = col * 32 + (row % 2) * 16, y = row * 32;
    const g = ctx.createLinearGradient(x, 0, x + 32, 0);
    const base = 150 + rnd() * 50, dirt = rnd() * 40;
    g.addColorStop(0, `rgb(${base - 60 - dirt},${base * 0.45 - dirt},${base * 0.28})`);
    g.addColorStop(0.5, `rgb(${base - dirt / 2},${base * 0.55 - dirt / 2},${base * 0.36})`);
    g.addColorStop(1, `rgb(${base - 70 - dirt},${base * 0.4 - dirt},${base * 0.25})`);
    ctx.fillStyle = g;
    ctx.fillRect(x + 1, y, 30, 31);
    ctx.fillStyle = 'rgba(30,15,8,0.55)'; ctx.fillRect(x, y + 28, 32, 4); // overlap shadow
    if (rnd() < 0.2) { ctx.fillStyle = `rgba(70,80,40,${0.2 + rnd() * 0.3})`; ctx.fillRect(x + rnd() * 20, y + rnd() * 20, 10, 8); } // moss
  }
  roofTex = new THREE.CanvasTexture(c);
  roofTex.colorSpace = THREE.SRGBColorSpace;
  roofTex.wrapS = roofTex.wrapT = THREE.RepeatWrapping;
  return roofTex;
}

const cache = new Map();
const mats = new Map();
let shared = null;
function kitMaterials(kind) {
  if (!mats.has(kind)) {
    const [f, s] = IMGS[kind];
    mats.set(kind, { facade: new THREE.MeshStandardMaterial({ map: tex(f), roughness: 0.92 }), side: new THREE.MeshStandardMaterial({ map: tex(s, true), roughness: 0.95, side: THREE.DoubleSide }) });
  }
  return mats.get(kind);
}
function sharedMaterials() {
  return (shared ||= { roof: new THREE.MeshStandardMaterial({ map: roofTexture(), roughness: 0.85 }), tankMat: new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.5 }) });
}

// A building model: front facade on +z, base at y = 0, centred. `tank` adds the water tank.
export function houseKit(kind, tank = false) {
  const key = kind + tank;
  if (cache.has(key)) return cache.get(key);
  const W = 8, H = W / 2.02, D = 6.5, over = 0.45, pitch = 0.42;
  // materials are shared between a kit's variants and the roof and tank between all kits, so the
  // track's merge pass can put every house of a stretch of road in a few draw calls
  const { facade, side } = kitMaterials(kind), { roof, tankMat } = sharedMaterials();
  const g = new THREE.Group();
  // walls: front (photo), back and sides (the side strip, tiled)
  const front = new THREE.Mesh(new THREE.PlaneGeometry(W, H), facade); front.position.set(0, H / 2, D / 2); g.add(front);
  const sideGeo = (w) => { const p = new THREE.PlaneGeometry(w, H); const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 1.6); return p; };
  const back = new THREE.Mesh(sideGeo(W), side); back.rotation.y = Math.PI; back.position.set(0, H / 2, -D / 2); g.add(back);
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(sideGeo(D), side); m.rotation.y = sx * Math.PI / 2; m.position.set(sx * W / 2, H / 2, 0); g.add(m); }
  // gable roof: ridge parallel to the facade, triangular gable ends in the side material
  const rise = (D / 2 + over) * Math.tan(pitch), slope = (D / 2 + over) / Math.cos(pitch);
  for (const sz of [-1, 1]) {
    const p = new THREE.PlaneGeometry(W + over * 2, slope);
    const uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (W + over * 2) / 2, uv.getY(i) * slope / 2);
    const m = new THREE.Mesh(p, roof);
    m.rotation.x = sz > 0 ? -(Math.PI / 2 - pitch) : Math.PI + (Math.PI / 2 - pitch);
    m.position.set(0, H + (D / 2) * Math.tan(pitch) - rise / 2, sz * (D / 2 + over) / 2);
    g.add(m);
  }
  const gable = new THREE.BufferGeometry();
  const hh = (D / 2) * Math.tan(pitch);
  gable.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -D / 2, 0, 0, D / 2, 0, hh, 0], 3));
  gable.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, D / 1.6, 0, D / 3.2, hh / H], 2));
  gable.computeVertexNormals();
  for (const sx of [-1, 1]) { const m = new THREE.Mesh(gable, side); m.position.set(sx * W / 2, H, 0); if (sx < 0) m.scale.x = -1; g.add(m); }
  if (tank) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.55, 0.9, 14), tankMat);
    t.position.set(W * 0.25, H + hh + 0.3, -D * 0.15);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.68, 0.12, 14), t.material); lid.position.y = 0.5; t.add(lid);
    g.add(t);
  }
  // one mesh per material: facade, walls (sides, back, gables), roof, tank
  g.updateMatrixWorld(true);
  const byMat = new Map();
  g.traverse(o => {
    if (!o.isMesh) return;
    const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 2), 2));
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(geo);
  });
  const out = new THREE.Group();
  for (const [mat, geos] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true; m.receiveShadow = true;
    out.add(m);
  }
  cache.set(key, out);
  return out;
}
