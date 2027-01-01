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

// Bare branches: `stems` of them from the ground, forking until they are twigs. `rise`: how much of
// the height is trunk. Pale on the sunny side, so that a thicket reads grey-white from afar.
function scrub(seed, stems, rise) {
  return (ctx, size) => {
    let s = seed * 7919; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip();
    const grow = (x, y, ang, len, w, n) => {
      const bend = ang + (rnd() - 0.5) * 0.5, mx = x + Math.cos(ang) * len * 0.5, my = y + Math.sin(ang) * len * 0.5, ex = mx + Math.cos(bend) * len * 0.5, ey = my + Math.sin(bend) * len * 0.5, l = 0.75 + rnd() * 0.5;
      for (const [off, k] of [[0, 0.5], [-w * 0.18, 1]]) {
        ctx.strokeStyle = `rgb(${150 * l * k},${131 * l * k},${110 * l * k})`; ctx.lineWidth = Math.max(2, w * (k < 1 ? 1 : 0.62));
        ctx.beginPath(); ctx.moveTo(x + off, y); ctx.quadraticCurveTo(mx + off, my, ex + off, ey); ctx.stroke();
      }
      if (n <= 0) return;
      for (let i = 0, c = n > 2 ? 3 : 2 + (rnd() < 0.6); i < c; i++) grow(ex, ey, Math.max(-3.05, Math.min(-0.09, ang + (i - (c - 1) / 2) * 0.62 + (rnd() - 0.5) * 0.5)), len * (0.62 + rnd() * 0.24), w * 0.64, n - 1);
    };
    for (let i = 0; i < stems; i++) {
      const t = stems > 1 ? i / (stems - 1) - 0.5 : 0;
      grow(size * (0.5 + t * 0.16), size, -Math.PI / 2 + t * (stems > 4 ? 2 : 0.7), size * 0.3 * rise * (stems > 4 ? 1.5 : 1) * (0.85 + rnd() * 0.3), stems > 4 ? 8 : 17, stems > 4 ? 4 : 5);
    }
  };
}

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
  // the leafless scrub of the dry season, drawn branch by branch
  garrancho: { draw: scrub(3, 9, 0.5), aspect: 1.25, height: 2.3 },
  galhada: { draw: scrub(11, 3, 0.8), aspect: 1, height: 4.8 },
  mato: { url: shrub, aspect: 716 / 256, height: 0.9, tint: '#8a7448' },
  juazeiro: { url: mango, aspect: 506 / 512, height: 9, tint: '#5d7030' },
  taquara: { url: bamboo, aspect: 480 / 512, height: 9, tint: '#4a7f26' },
};

// All species share one atlas (4 x 4 slots of 512 px) and one material, so the track's merge
// pass draws every tree and shrub of a stretch of road in one call. Images fill in as they load.
const SLOT = 512, PAD = 40, COLS = 4, ROWS = 4; // wide gutters: low mips would bleed in the neighbours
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
    const x0 = (i % COLS) * SLOT + PAD, y0 = Math.floor(i / COLS) * SLOT + PAD, side = SLOT - PAD * 2;
    if (FLORA[kind].draw) { ctx.save(); ctx.translate(x0, y0); FLORA[kind].draw(ctx, side); ctx.restore(); return; }
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(tinted(img, FLORA[kind].tint), x0, y0, side, side);
      map.needsUpdate = true;
    };
    img.src = FLORA[kind].url;
  });
  const mat = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
  // both faces of a card are lit as if facing up: double-sided materials flip the normal on back
  // faces, which turned one plane of every tree black
  mat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
      // a card seen along its edge is a sliver floating in the air: the one across it does the work
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        float edgeOn = abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition)));
        if (edgeOn < 0.13 + 0.12 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`);
  };
  mat.customProgramCacheKey = () => 'flora-card';
  mat.userData.unshaded = true; // the two cards would cast a hard wedge on each other (see scatterGLB)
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

// A yellow ipê whose crown stands inside a green one shows through it as loose strips: the cards
// cut each other. Takes the green trees that close to an ipê out of a built landscape.
export function clearIpes(group) {
  const big = ['mango', 'cerrado', 'bamboo', 'euca', 'taquara', 'juazeiro'], ipes = [];
  eachPlant(group, ['ipe'], (o, i, x, z, r) => ipes.push({ x, z, r }));
  return thin(group, big, (x, z, r) => ipes.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2));
}

// Nobody rents a billboard with a tree growing through it: nothing tall within reach of the board
// or between it and the cars coming up the road (+z). `boards`: their positions.
export function clearBoards(group, boards) {
  return thin(group, KINDS, (x, z, r, h) => h > 1.6 && boards.some(b => Math.abs(x - b.x) < 3.4 + r && z - b.z < 1 + r && b.z - z < 7 + r));
}

// fn(mesh, index, x, z, crown radius, height) for every card of these species in the landscape
function eachPlant(group, kinds, fn) {
  const m = new THREE.Matrix4();
  for (const kind of kinds) {
    const geo = cache.get(kind)?.children[0].geometry;
    if (geo) for (const o of group.children) if (o.isInstancedMesh && o.geometry === geo) for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      const e = m.elements, h = Math.hypot(e[0], e[1], e[2]);
      fn(o, i, e[12], e[14], 0.42 * h * FLORA[kind].aspect, h);
    }
  }
}

function thin(group, kinds, out) {
  const cut = new Map(), m = new THREE.Matrix4();
  eachPlant(group, kinds, (o, i, x, z, r, h) => { if (out(x, z, r, h)) cut.set(o, [...(cut.get(o) || []), i]); });
  let n = 0;
  for (const [o, list] of cut) for (const i of list.reverse()) { // the last one takes the free place
    o.getMatrixAt(o.count - 1, m); o.setMatrixAt(i, m); o.count--; n++;
  }
  for (const o of cut.keys()) if (!o.count) group.remove(o);
  return n;
}
