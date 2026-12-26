// Photographic Brazilian trees and shrubs as crossed alpha-cut cards: real silhouettes and bark
// for a few triangles each, instanced along the road by scatterGLB. Normals point up, so the light
// baked into the photo reads the same from every side.
import * as THREE from 'three';
import mango from './img/flora_mango.webp';
import ipe from './img/flora_ipe.webp';
import cerrado from './img/flora_cerrado.webp';
import caatinga from './img/flora_caatinga.webp';
import amazon from './img/flora_amazon.webp';
import bamboo from './img/flora_bamboo.webp';
import euca from './img/flora_euca.webp';
import shrub from './img/flora_shrub.webp';
import mandacaru from './img/flora_mandacaru.webp';
import xiquexique from './img/flora_xiquexique.webp';

// image aspect (width / height) and typical height in metres
export const FLORA = {
  mango: { url: mango, aspect: 506 / 512, height: 9 },
  ipe: { url: ipe, aspect: 505 / 512, height: 8 },
  cerrado: { url: cerrado, aspect: 469 / 512, height: 6 },
  caatinga: { url: caatinga, aspect: 593 / 512, height: 4.5 },
  amazon: { url: amazon, aspect: 244 / 512, height: 26 },
  bamboo: { url: bamboo, aspect: 480 / 512, height: 9 },
  euca: { url: euca, aspect: 207 / 512, height: 20 },
  shrub: { url: shrub, aspect: 716 / 256, height: 1.4 },
  mandacaru: { url: mandacaru, aspect: 234 / 512, height: 5 },
  xiquexique: { url: xiquexique, aspect: 386 / 256, height: 1.3 },
  // the same plants without their flowers, for the deep green of the Amazon (`tint`: hue laid over)
  mata: { url: shrub, aspect: 716 / 256, height: 1.4, tint: '#3f7a22' },
  taquara: { url: bamboo, aspect: 480 / 512, height: 9, tint: '#4a7f26' },
};

// All species share one atlas (4 x 3 slots of 512 px) and one material, so the track's merge
// pass draws every tree and shrub of a stretch of road in one call. Images fill in as they load.
const SLOT = 512, PAD = 40, COLS = 4, ROWS = 3; // wide gutters: low mips would bleed in the neighbours
const KINDS = Object.keys(FLORA);

// The picture with its light and shade kept and its hue replaced.
export function tinted(img, tint) {
  if (!tint) return img;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d');
  x.drawImage(img, 0, 0);
  x.globalCompositeOperation = 'color'; x.globalAlpha = 0.8;
  x.fillStyle = tint; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'destination-in'; x.globalAlpha = 1; // the fill also reached the empty parts
  x.drawImage(img, 0, 0);
  return c;
}

let atlas = null;
function atlasMaterial() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = SLOT * COLS; c.height = SLOT * ROWS;
  const ctx = c.getContext('2d');
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  KINDS.forEach((kind, i) => {
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(tinted(img, FLORA[kind].tint), (i % COLS) * SLOT + PAD, Math.floor(i / COLS) * SLOT + PAD, SLOT - PAD * 2, SLOT - PAD * 2);
      map.needsUpdate = true;
    };
    img.src = FLORA[kind].url;
  });
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  // both faces of a card are lit as if facing up: double-sided materials flip the normal on back
  // faces, which turned one plane of every tree black
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);');
  };
  mat.customProgramCacheKey = () => 'flora-card';
  return (atlas = mat);
}

const cache = new Map();

export function floraCard(kind) {
  if (cache.has(kind)) return cache.get(kind);
  const f = FLORA[kind], slot = KINDS.indexOf(kind);
  const mat = atlasMaterial();
  // this species' cell of the atlas (texture v runs up from the canvas bottom)
  const u0 = ((slot % COLS) * SLOT + PAD) / (SLOT * COLS), du = (SLOT - PAD * 2) / (SLOT * COLS);
  const v1 = 1 - (Math.floor(slot / COLS) * SLOT + PAD) / (SLOT * ROWS), dv = (SLOT - PAD * 2) / (SLOT * ROWS);
  const w = f.aspect, planes = [];
  for (const yaw of [0, Math.PI / 2]) {
    const g = new THREE.PlaneGeometry(w, 1);
    g.translate(0, 0.5, 0);
    g.rotateY(yaw);
    planes.push(g);
  }
  const geo = new THREE.BufferGeometry();
  const pos = [], uv = [], idx = [];
  for (const g of planes) {
    const base = pos.length / 3;
    pos.push(...g.attributes.position.array);
    const a = g.attributes.uv.array;
    for (let i = 0; i < a.length; i += 2) uv.push(u0 + a[i] * du, v1 - (1 - a[i + 1]) * dv);
    idx.push(...g.index.array.map(i => i + base));
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, mat));
  cache.set(kind, group);
  return group;
}
