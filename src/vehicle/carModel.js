// Vehicle visuals: procedural stylized models per shape (or a cleaned GLB), plus damage visuals.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { wheelGeometry } from './wheelGeometry.js';
import { box, cyl, sphere, mat, ladderRack } from '../world/props.js';
import { vehicleDims, groundClearance } from './carPhysics.js';
import { createCharacter } from '../world/characters.js';
import { helmetMesh } from '../world/kit.js';

const glass = () => new THREE.MeshPhysicalMaterial({ color: 0x0a0e12, metalness: 0, roughness: 0.03, ior: 1.5, specularIntensity: 1, envMapIntensity: 1.5 });
const chrome = () => new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.12 });

function paint(color) {
  return new THREE.MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2 });
}

// Area-weighted normals shared by every vertex at the same position: rounded edges shade smoothly
// even on a non-indexed mesh, and stay smooth after dents.
export function smoothNormals(g) {
  const p = g.attributes.position, n = p.count;
  const acc = new Map(), keys = new Array(n);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), cb = new THREE.Vector3(), ab = new THREE.Vector3();
  for (let i = 0; i < n; i++) keys[i] = `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i + 2 < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    cb.subVectors(c, b).cross(ab.subVectors(a, b));
    for (let k = 0; k < 3; k++) { const v = acc.get(keys[i + k]); if (v) v.add(cb); else acc.set(keys[i + k], cb.clone()); }
  }
  const nn = g.attributes.normal, t = new THREE.Vector3();
  for (let i = 0; i < n; i++) { t.copy(acc.get(keys[i])).normalize(); nn.setXYZ(i, t.x, t.y, t.z); }
  nn.needsUpdate = true;
}

// Box with segments and rounded edges; top face narrowed and slanted front/back to make cabins
// and hoods. Keeps BoxGeometry's per-face UVs and material groups (used for window frames).
function shapedBox(w, h, d, { top = 1, front = 0, rear = 0, round = 0, segs = [6, 3, 10], bevel } = {}, material) {
  const sg = [Math.max(segs[0], Math.ceil(w / 0.22)), Math.max(segs[1], Math.ceil(h / 0.12)), Math.max(segs[2], Math.ceil(d / 0.25))];
  const g = new THREE.BoxGeometry(w, h, d, ...sg).toNonIndexed();
  const p = g.attributes.position;
  const r = bevel ?? Math.min(w, h, d) * 0.2;
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
  const v = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    // round: project onto the inner box, then push back out by the bevel radius
    v.fromBufferAttribute(p, i);
    q.set(THREE.MathUtils.clamp(v.x, -ix, ix), THREE.MathUtils.clamp(v.y, -iy, iy), THREE.MathUtils.clamp(v.z, -iz, iz));
    v.sub(q);
    const len = v.length();
    if (len > 1e-6) v.multiplyScalar(r / len);
    let x = q.x + v.x, y = q.y + v.y, z = q.z + v.z;
    const ty = (y + h / 2) / h; // 0 bottom → 1 top
    x *= 1 - (1 - top) * ty;
    if (z > 0) z -= front * ty * (z / (d / 2));
    else z += rear * ty * (-z / (d / 2));
    if (round > 0) {
      // pull corners toward an ellipsoid for a softer silhouette
      const ex = x / (w / 2), ey = (y) / (h / 2), ez = z / (d / 2);
      const ln = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1;
      const k = Math.max(Math.abs(ex), Math.abs(ey), Math.abs(ez)) / ln;
      x = x * (1 - round) + x * k * round; y = y * (1 - round) + y * k * round; z = z * (1 - round) + z * k * round;
    }
    p.setXYZ(i, x, y, z);
  }
  smoothNormals(g);
  g.userData.rest = Float32Array.from(p.array);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

// Cabin faces drawn as glass framed by body-coloured pillars (one material per box face:
// +x, -x, roof, floor, windscreen, rear window).
function cabinMaterials(color, { tint = 0x0a0e12, pillars = 1 } = {}) {
  const hex = '#' + new THREE.Color(color).getHexString(), glassHex = '#' + new THREE.Color(tint).getHexString();
  const make = draw => {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    const r = document.createElement('canvas');
    r.width = 256; r.height = 128;
    const rc = r.getContext('2d');
    ctx.fillStyle = hex; ctx.fillRect(0, 0, 256, 128);
    rc.fillStyle = '#6b6b6b'; rc.fillRect(0, 0, 256, 128); // paint roughness ≈ 0.42 (clearcoat on top)
    const glassRect = (x, y, w, h) => {
      ctx.fillStyle = glassHex; ctx.fillRect(x, y, w, h);
      rc.fillStyle = '#080808'; rc.fillRect(x, y, w, h);
      // black ceramic band around the glass
      ctx.strokeStyle = '#050505'; ctx.lineWidth = 4; ctx.strokeRect(x, y, w, h);
    };
    draw(glassRect);
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const rough = new THREE.CanvasTexture(r);
    return new THREE.MeshPhysicalMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.3 });
  };
  const side = make(g => {
    if (pillars > 1) { g(18, 16, 104, 92); g(134, 16, 104, 92); } else { g(18, 16, 220, 92); }
  });
  const roof = new THREE.MeshPhysicalMaterial({ color, metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.05 });
  const front = make(g => g(14, 10, 228, 104));
  const rear = make(g => g(22, 14, 212, 92));
  return [side, side, roof, roof, front, rear];
}

const wheelMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1 });

// Hubcap: a shallow dome whose texture is drawn unrolled (across: around the wheel, up: from the
// rim to the centre), a ring of slots between two raised bands.
let capMat = null;
const capGeos = new Map();
function hubcapMaterial() {
  if (capMat) return capMat;
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d'), slots = 12, w = c.width / slots;
  const shade = g.createLinearGradient(0, 0, 0, 128);
  [[0, '#8e9297'], [0.1, '#c9ccd0'], [0.2, '#a9adb2'], [0.7, '#b9bcc0'], [0.74, '#74787d'], [0.8, '#c4c7ca'], [1, '#aeb1b5']].forEach(([k, v]) => shade.addColorStop(k, v));
  g.fillStyle = shade; g.fillRect(0, 0, c.width, 128);
  for (let i = 0; i < slots; i++) {
    const x = (i + 0.5) * w;
    g.fillStyle = '#e3e5e7'; g.beginPath(); g.roundRect(x - 27, 29, 54, 46, 12); g.fill();
    g.fillStyle = '#17181a'; g.beginPath(); g.roundRect(x - 24, 32, 48, 42, 11); g.fill();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
  return (capMat = new THREE.MeshStandardMaterial({ map, roughness: 0.38, metalness: 0.35, side: THREE.DoubleSide }));
}
function hubcapGeometry(radius, width) {
  const key = `cap${radius}|${width}`;
  if (capGeos.has(key)) return capGeos.get(key);
  const face = s => new THREE.LatheGeometry([[0.61, 0.9], [0.57, 0.98], [0.3, 1.02], [0.17, 1.04], [0.15, 1.12], [0.001, 1.14]].map(([r, x]) => new THREE.Vector2(r * radius, s * x * width / 2)), 28);
  const g = mergeGeometries([face(1), face(-1)]);
  capGeos.set(key, g);
  return g;
}

function wheel(radius, width) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(wheelGeometry(radius, width), wheelMat);
  tire.castShadow = true;
  g.add(tire);
  const hub = new THREE.Mesh(hubcapGeometry(radius, width), hubcapMaterial());
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  g.userData.tire = tire;
  g.userData.hubcap = hub;
  return g;
}

// A cloth seat with its headrest, for models that ship with an empty cab (hips at the origin).
let seatGeo = null;
const seatMat = new THREE.MeshStandardMaterial({ color: 0x2b2a2c, roughness: 0.95 });
function seatGeometry() {
  if (seatGeo) return seatGeo;
  const slab = (w, h, d, y, z, tilt) => new RoundedBoxGeometry(w, h, d, 2, 0.05).rotateX(tilt).translate(0, y, z);
  return (seatGeo = mergeGeometries([slab(0.48, 0.14, 0.5, -0.16, 0.06, 0), slab(0.46, 0.62, 0.12, 0.2, -0.22, -0.16), slab(0.26, 0.16, 0.09, 0.6, -0.3, -0.16)]));
}

// Number plates: the old grey ones (ABC-1234) and the Mercosul pattern (ABC1D23) with its blue band.
const plateMats = new Map();
function plateMaterial(text, moto = false) {
  if (plateMats.has(text)) return plateMats.get(text);
  const c = document.createElement('canvas'), g = c.getContext('2d'), old = text.includes('-');
  c.width = moto ? 256 : 384; c.height = moto ? 221 : 125;
  g.fillStyle = '#191a1c'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = old ? '#b4b6b6' : '#eef0f0'; g.fillRect(4, 4, c.width - 8, c.height - 8);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = old ? '#26282a' : '#163a8c';
  if (!old) g.fillRect(4, 4, 376, 27);
  if (!old) g.fillStyle = '#ffffff';
  g.font = 'bold 20px Arial, sans-serif'; g.fillText(old ? 'BR - BURACOS' : 'BRASIL', c.width / 2, old ? 21 : 18);
  g.fillStyle = '#101113'; g.font = '92px "Bebas Neue", Impact, sans-serif';
  // motorcycles carry a square plate: letters over numbers
  if (moto) text.split('-').forEach((t, i) => g.fillText(t.split('').join('\u200a'), 128, 78 + i * 88, 220));
  else g.fillText(text.split('').join('\u200a'), 192, 80, 350);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.5, metalness: 0.1 });
  plateMats.set(text, m);
  return m;
}

let shadowTex;
// Soft dark ellipse under the car: grounds it even where shadow maps are off or too coarse.
function contactShadow(w, l) {
  if (!shadowTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.6, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.25, l * 1.15).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.renderOrder = 1;
  return m;
}

// Lamp glow for imported models: a radial gradient card drawn additively; brightness above 1
// spills into bloom.
// material names of lamp glass in the downloaded models
const LAMP_MAT = /headlight|head_light|brakelight|rear_light|taillight|farol|lanterna|refletor|vermelh|^lens|^lights?$/i;
const GLOW_GEO = new THREE.PlaneGeometry(0.5, 0.3);
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(140,140,140,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); // black rim: no quad corners
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}
// Headlamps drawn for a model that only has the glass over them: reflector bowl, fluted lens and an
// amber indicator in the outer corner, laid flat over each lamp as seen from the front.
let headlampMat;
function paintHeadlamps(mesh, toBody) {
  if (!headlampMat) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 192;
    const x = c.getContext('2d');
    let g = x.createLinearGradient(0, 0, 0, 192);
    g.addColorStop(0, '#5d666e'); g.addColorStop(0.45, '#aeb7bd'); g.addColorStop(1, '#3c4349');
    x.fillStyle = g; x.fillRect(0, 0, 256, 192);
    g = x.createRadialGradient(104, 112, 4, 104, 112, 74);
    g.addColorStop(0, '#fffdf2'); g.addColorStop(0.14, '#fff6d8'); g.addColorStop(0.2, '#6e777d'); g.addColorStop(0.55, '#e8eef1'); g.addColorStop(0.85, '#8d979e'); g.addColorStop(1, '#30363b');
    x.fillStyle = g; x.beginPath(); x.arc(104, 112, 74, 0, 7); x.fill();
    for (let i = 0; i < 256; i += 9) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.13)' : 'rgba(0,0,0,0.12)'; x.fillRect(i, 0, 3, 192); }
    x.fillStyle = '#e2700a'; x.fillRect(188, 0, 68, 192); x.fillStyle = '#22272b'; x.fillRect(184, 0, 5, 192);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    headlampMat = new THREE.MeshPhysicalMaterial({ name: 'lens_head', map, roughness: 0.3, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.2, side: THREE.DoubleSide });
  }
  const g = (mesh.geometry = mesh.geometry.clone()), pos = g.attributes.position, m = mesh.matrixWorld.clone().premultiply(toBody), at = [], lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m), p = [Math.abs(v.x), v.y]; // 0 at the grille, 1 at the wing
    at.push(p); for (const k of [0, 1]) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flatMap(p => p.map((v, k) => (v - lo[k]) / (hi[k] - lo[k]))), 2));
  mesh.material = headlampMat;
}

function glow(lamp, k) {
  if (lamp.userData.broken || !lamp.material.isMeshBasicMaterial) { lamp.visible = false; return; }
  lamp.visible = k > 0;
  lamp.material.opacity = Math.min(1, k);
  lamp.scale.setScalar((lamp.userData.size ||= lamp.scale.x) * (0.8 + Math.min(k, 2.5) * 0.25));
}

export class CarModel {
  constructor(def, { driver = true, rand = Math.random } = {}) {
    this.def = def;
    this.rand = rand;
    this.d = vehicleDims(def);
    this.root = new THREE.Group();
    this.body = new THREE.Group(); // tilts for moto lean, shakes on hits
    this.root.add(this.body);
    this.deformables = [];
    this.lights = { front: [], rear: [] };
    this.bumpers = {};
    this.wheels = [];
    this.paint = paint(def.color);
    if (def.kind === 'moto') this.buildMoto(rand);
    else this.buildCar(driver, rand);
    this.buildWheels();
    this.dentBudget = 0;
    const hp = -this.d.hgt / 2 + (this.d.radius + 0.22 - (0.07 + def.clearance * 0.026));
    this.shadow = contactShadow(def.kind === 'moto' ? 0.7 : this.d.wid, this.d.len);
    this.shadow.position.y = hp - 0.22 - this.d.radius + 0.03;
    this.root.add(this.shadow);
  }

  buildCar(driver, rand) {
    const { def, d } = this;
    const W = d.wid, L = d.len, hb = -d.hgt / 2 + 0.05; // body bottom (chassis space)
    const lowH = def.shape === 'van' ? 0.6 : 0.52;
    const p = this.paint;
    const add = (m, x, y, z, deform = true) => { m.position.set(x, y, z); this.body.add(m); if (deform) this.deformables.push(m); return m; };
    let cabin, cabinZ = 0, cabinLen, cabinH;
    switch (def.shape) {
      case 'uno':
        add(shapedBox(W, lowH, L, { front: 0.25, rear: 0.02, segs: [6, 3, 12] }, p), 0, hb + lowH / 2, 0);
        cabinLen = L * 0.58; cabinH = 0.58; cabinZ = -L * 0.12;
        cabin = add(shapedBox(W * 0.94, cabinH, cabinLen, { top: 0.92, front: 0.42, rear: 0.04 }, cabinMaterials(def.color, { pillars: 2 })), 0, hb + lowH + cabinH / 2, cabinZ, false);
        add(shapedBox(W * 0.86, 0.06, cabinLen * 0.72, {}, p), 0, hb + lowH + cabinH + 0.02, cabinZ - 0.15);
        {
          const rack = ladderRack(L * 0.85);
          rack.position.set(0, hb + lowH + cabinH + 0.17, cabinZ + 0.1);
          rack.rotation.z = 0.05;
          rack.userData.keepWithGLB = true; // the ladder is the joke: it stays on an imported Uno too
          this.body.add(rack);
          for (const x of [-0.55, 0.55]) for (const z of [-0.6, 0.6]) add(box(0.05, 0.12, 0.05, 0x333333), x, hb + lowH + cabinH + 0.08, cabinZ + z, false);
          const bar = box(W * 0.9, 0.04, 0.05, 0x333333);
          for (const z of [-0.6, 0.6]) add(bar.clone(), 0, hb + lowH + cabinH + 0.13, cabinZ + z, false);
        }
        break;
      case 'beetle': {
        add(shapedBox(W * 0.9, 0.5, L * 0.98, { front: 0.5, rear: 0.5, round: 0.65, segs: [8, 5, 12] }, p), 0, hb + 0.35, 0);
        cabinLen = L * 0.52; cabinH = 0.6; cabinZ = -0.1;
        cabin = add(shapedBox(W * 0.84, cabinH, cabinLen, { top: 0.75, front: 0.45, rear: 0.55, round: 0.55, segs: [6, 4, 8] }, cabinMaterials(def.color, { pillars: 2 })), 0, hb + 0.55 + cabinH / 2, cabinZ, false);
        add(shapedBox(W * 0.66, 0.12, cabinLen * 0.55, { round: 0.6, segs: [4, 2, 6] }, p), 0, hb + 0.55 + cabinH - 0.02, cabinZ - 0.05);
        for (const s of [-1, 1]) for (const z of [L * 0.32, -L * 0.3]) {
          const f = add(shapedBox(0.36, 0.42, 1.0, { round: 0.7, segs: [3, 3, 6] }, p), s * (W / 2 - 0.12), hb + 0.38, z);
          f.scale.set(1, 1, 1);
        }
        break;
      }
      case 'van': {
        const p2 = paint(def.color2 ?? 0x2b9b8e);
        add(shapedBox(W, 0.62, L, { segs: [6, 3, 12] }, p2), 0, hb + 0.31, 0);
        const upH = 1.0;
        add(shapedBox(W, upH, L, { top: 0.93, front: 0.12, rear: 0.05, round: 0.15, segs: [6, 4, 12] }, p), 0, hb + 0.62 + upH / 2, 0);
        cabin = add(box(W * 1.005, 0.5, L * 0.78, 0x1c2733), 0, hb + 0.62 + upH * 0.6, -0.1, false);
        cabin.material = glass();
        add(box(W * 0.98, 0.45, 0.02, 0x1c2733), 0, hb + 0.62 + upH * 0.6, L / 2 - 0.05, false).material = glass();
        // the famous V on the nose
        for (const s of [-1, 1]) { const v = add(box(0.12, 0.7, 0.03, def.color2 ?? 0x2b9b8e), s * 0.22, hb + 0.75, L / 2 + 0.01, false); v.rotation.z = s * 0.45; }
        cabinLen = L * 0.5; cabinH = upH; cabinZ = L * 0.2;
        break;
      }
      case 'pickup': {
        add(shapedBox(W, 0.62, L, { front: 0.15, segs: [6, 3, 14] }, p), 0, hb + 0.31 + 0.1, 0);
        cabinLen = L * 0.36; cabinH = 0.66; cabinZ = L * 0.06;
        cabin = add(shapedBox(W * 0.95, cabinH, cabinLen, { top: 0.9, front: 0.35, rear: 0.05 }, cabinMaterials(def.color, { pillars: 1 })), 0, hb + 0.72 + cabinH / 2, cabinZ, false);
        add(shapedBox(W * 0.88, 0.06, cabinLen * 0.7, {}, p), 0, hb + 0.72 + cabinH + 0.02, cabinZ - 0.05);
        // bed walls
        for (const s of [-1, 1]) add(box(0.08, 0.38, L * 0.4, def.color), s * (W / 2 - 0.04), hb + 0.9, -L * 0.29);
        add(box(W, 0.38, 0.08, def.color), 0, hb + 0.9, -L / 2 + 0.04);
        add(box(W * 0.9, 0.08, 0.08, 0x222222), 0, hb + 1.2, -L * 0.1, false); // roll bar
        break;
      }
      case 'sedan':
      case 'hatch':
      default: {
        const lowered = def.lowered;
        add(shapedBox(W, lowH, L, { front: 0.32, rear: def.shape === 'sedan' ? 0.15 : 0.08, segs: [6, 3, 12] }, p), 0, hb + lowH / 2, 0);
        cabinLen = L * (def.shape === 'sedan' ? 0.5 : 0.56); cabinH = 0.56; cabinZ = def.shape === 'sedan' ? -0.05 : -L * 0.1;
        cabin = add(shapedBox(W * 0.92, cabinH, cabinLen, { top: 0.84, front: 0.5, rear: def.shape === 'sedan' ? 0.4 : 0.22 }, cabinMaterials(def.color, { pillars: 2, tint: lowered ? 0x020202 : undefined })), 0, hb + lowH + cabinH / 2, cabinZ, false);
        add(shapedBox(W * 0.74, 0.06, cabinLen * 0.5, {}, p), 0, hb + lowH + cabinH + 0.02, cabinZ - 0.05);
        if (lowered) {
          // aro 17, insulfilm and a spoiler: the full kit
          add(box(W * 0.9, 0.05, 0.3, 0x111111), 0, hb + lowH + 0.25, -L / 2 + 0.1, false);
          for (const s of [-1, 1]) add(box(0.05, 0.22, 0.05, 0x111111), s * 0.5, hb + lowH + 0.12, -L / 2 + 0.15, false);
        }
      }
    }
    this.cabinTop = hb + (def.shape === 'van' ? 1.62 : 0.52 + (cabinH || 0.56));
    // lights
    const fl = def.shape === 'van' ? hb + 0.75 : hb + 0.38;
    for (const s of [-1, 1]) {
      const h = add(box(0.3, 0.13, 0.04, 0xfff6d5, { emissive: 0xfff2c0, emissiveIntensity: 0.6 }), s * (W / 2 - 0.25), fl, L / 2 + 0.01, false);
      h.material = new THREE.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xfff2c0, emissiveIntensity: 0.6 });
      this.lights.front.push(h);
      const t = add(box(0.25, 0.12, 0.04, 0xcc1010), s * (W / 2 - 0.2), hb + 0.42, -L / 2 - 0.01, false);
      t.material = new THREE.MeshStandardMaterial({ color: 0xaa1010, emissive: 0xff1010, emissiveIntensity: 0.3 });
      this.lights.rear.push(t);
    }
    // bumpers hinge on one side so they can hang off
    for (const [key, z] of [['front', L / 2 + 0.04], ['rear', -L / 2 - 0.04]]) {
      const pivot = new THREE.Group();
      pivot.position.set(-W / 2 + 0.05, hb + 0.14, z);
      const b = box(W, 0.16, 0.1, def.shape === 'beetle' ? 0xd8d8d8 : 0x2a2a2a);
      if (def.shape === 'beetle') b.material = chrome();
      b.position.x = W / 2 - 0.05;
      pivot.add(b);
      this.body.add(pivot);
      this.bumpers[key] = pivot;
    }
    // plate (no logos, just the plate)
    const plate = add(box(0.42, 0.13, 0.02, 0xf4f4f4), 0, hb + 0.3, -L / 2 - 0.03, false);
    plate.castShadow = false;
    // mirrors
    for (const s of [-1, 1]) add(box(0.12, 0.08, 0.06, 0x222222), s * (W / 2 + 0.05), hb + (def.shape === 'van' ? 1.0 : 0.72), (cabinZ || 0) + (cabinLen || 2) * 0.3, false);
    if (driver) {
      const c = createCharacter('driver', rand);
      c.play('idle');
      c.root.scale.setScalar(0.82);
      c.root.position.set(def.shape === 'van' ? 0.4 : 0.35, hb + 0.05 - 0.92 * 0.82 + 0.6, (cabinZ || 0) + (def.shape === 'van' ? 1.0 : 0.05));
      // sitting pose
      c.update(0); c.play('sit'); c.update(0.01);
      c.root.position.y = hb + 0.62;
      this.body.add(c.root);
      this.driver = c;
    }
    this.cockpit = new THREE.Vector3(def.shape === 'van' ? 0.4 : 0.35, hb + (def.shape === 'van' ? 1.35 : 1.0), (cabinZ || 0) + (def.shape === 'van' ? 1.0 : 0.05));
    this.hood = new THREE.Vector3(0, hb + 0.95, L * 0.22);
  }

  buildMoto(rand) {
    const { def, d } = this;
    const p = this.paint;
    const hb = -d.hgt / 2;
    const add = (m, x, y, z, deform = false) => { m.position.set(x, y, z); this.body.add(m); if (deform) this.deformables.push(m); return m; };
    if (def.shape === 'scooter') {
      add(shapedBox(0.36, 0.5, 1.2, { front: 0.2, round: 0.5, segs: [3, 3, 6] }, p), 0, hb + 0.55, -0.1, true);
      add(box(0.3, 0.9, 0.18, def.color), 0, hb + 0.75, 0.52).rotation.x = -0.25;
      add(box(0.32, 0.1, 0.55, 0x222222), 0, hb + 0.86, -0.25);
      add(box(0.5, 0.05, 0.25, 0x8a6d3b), 0, hb + 0.95, -0.75); // rack (for the bread)
    } else {
      add(shapedBox(0.36, 0.28, 0.6, { top: 0.7, round: 0.4, segs: [3, 3, 5] }, p), 0, hb + 0.92, 0.18, true);
      add(box(0.3, 0.1, 0.7, 0x1a1a1a), 0, hb + 0.92, -0.38);
      add(box(0.2, 0.35, 0.5, 0x555555, { metalness: 0.6 }), 0, hb + 0.55, 0.05);
      add(cyl(0.05, 0.05, 0.8, 0xaaaaaa, 6, { metalness: 0.8, roughness: 0.3 }), 0.15, hb + 0.45, -0.45).rotation.x = Math.PI / 2;
      if (def.sport) add(shapedBox(0.4, 0.45, 0.35, { top: 0.6, front: 0.15, round: 0.3, segs: [3, 3, 3] }, p), 0, hb + 1.05, 0.55, true);
      // courier box for the CG
      if (def.id === 'cg160') add(box(0.45, 0.42, 0.42, 0xd62828), 0, hb + 1.18, -0.72);
    }
    const fork = add(box(0.06, 0.7, 0.06, 0x777777), 0, hb + 0.72, 0.62);
    fork.rotation.x = -0.35;
    add(box(0.65, 0.04, 0.04, 0x222222), 0, hb + 1.08, 0.5);
    for (const [key, z] of [['front', d.len / 2 - 0.2]]) {
      const h = add(sphere(0.09, 0xfff6d5, 8), 0, hb + 0.98, z);
      h.material = new THREE.MeshStandardMaterial({ color: 0xfff6d5, emissive: 0xfff2c0, emissiveIntensity: 0.8 });
      this.lights[key].push(h);
    }
    const t = add(box(0.16, 0.08, 0.04, 0xaa1010), 0, hb + 0.8, -d.len / 2 + 0.05);
    t.material = new THREE.MeshStandardMaterial({ color: 0xaa1010, emissive: 0xff1010, emissiveIntensity: 0.3 });
    this.lights.rear.push(t);
    const c = createCharacter('rider', rand, { wear: def.id === 'fazer' ? 'biker' : 'courier', helmet: { cg160: 0xb3261e, fazer: 0x2458b8, biz: 0xe9e6de }[def.id] });
    if (c.arms) {
      c.play('sit');
      c.update(0.01);
      c.arms.forEach(a => { a.sh.rotation.x = -1.1; a.el.rotation.x = -0.3; });
    } else { c.play('drive'); c.update(0.01); }
    c.root.position.set(0, hb + 0.42, -0.15);
    c.root.scale.setScalar(0.9);
    const pelvis = c.body?.getObjectByName('pelvis');
    if (pelvis) {
      // skinned rider: put the pelvis of the driving pose on the seat
      c.root.updateMatrixWorld(true);
      const py = c.root.worldToLocal(pelvis.getWorldPosition(new THREE.Vector3())).y * 0.9;
      c.root.position.y = hb + 0.72 - py;
    }
    if (!c.body) { const h = helmetMesh(def.id === 'cg160' ? 0xb3261e : 0x15171b); h.position.y = 0.08; c.head.add(h); }
    this.body.add(c.root);
    this.driver = c;
    this.cockpit = new THREE.Vector3(0, hb + 1.55, -0.05);
    this.hood = new THREE.Vector3(0, hb + 1.25, 0.55);
    this.cabinTop = hb + 1.7;
  }

  buildWheels() {
    const { d } = this;
    // filled by Vehicle each frame from the physics wheel state
    for (let i = 0; i < 4; i++) {
      const isMoto = this.def.kind === 'moto';
      const w = wheel(d.radius, d.wheelW);
      if (isMoto && (i === 1 || i === 3)) w.visible = false;
      if (isMoto) w.userData.moto = true;
      this.root.add(w);
      this.wheels.push(w);
    }
  }

  // Replace procedural body with a GLB (wheels stay procedural unless the GLB names its own).
  useGLB(scene) {
    const hide = /badge|logo|emblem|brand|marca|plate_logo/i;
    scene.traverse(o => {
      if (hide.test(o.name)) o.visible = false;
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      // transmissive glass makes three.js render the whole scene a second time every frame:
      // plain alpha-blended glass reads the same at driving distance
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, 0.35); m.depthWrite = false; }
      }
    });
    // own materials per car (two cars of one model wear differently), remembered for setWear
    this.wearMats = [];
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      // glass: tinted, glossy, reflecting the sky (the models' glass is often flat black)
      const m = o.material;
      // a material flagged blended but fully opaque (a whole scooter, say) is a solid cut-out
      if (m.transparent && m.opacity >= 0.95 && !/glass|vidro|window|windshield|janela/i.test(m.name)) { m.transparent = false; m.alphaTest = 0.5; m.depthWrite = true; }
      if (m.transparent || m.opacity < 1 || /glass|vidro|window|windshield|janela/i.test(m.name)) {
        m.transparent = true; m.depthWrite = false;
        // coloured lamp glass keeps the colour the pipeline gave it
        if (/^lens/i.test(m.name)) { m.roughness = 0.08; m.envMapIntensity = 1.3; return; }
        // light enough to see who is driving, dark enough to read as a window from outside
        m.opacity = THREE.MathUtils.clamp(m.opacity, 0.32, 0.46);
        m.roughness = 0.04; m.metalness = 0.25; m.envMapIntensity = 1.6;
        if (m.color) m.color.multiplyScalar(0.55).lerp(new THREE.Color(0x1a242a), 0.4);
        return;
      }
      // exports often flag paint, rubber and plastic fully metallic with no map to say where: they
      // then mirror the sky in white blotches. Only smooth parts (chrome, mirrors) stay metal.
      if (m.metalness > 0.9 && !m.metalnessMap && m.roughness > 0.15) m.metalness = 0.25;
      if (o.material.color) this.wearMats.push({ m: o.material, color: o.material.color.clone(), rough: o.material.roughness ?? 0.5 });
    });
    // "tint" repaints the body. Material names in downloads are unreliable (and merged by the
    // pipeline), so the manifest gives the body's original base colour ("paint", linear RGB) and the
    // closest material is the shell; its base texture goes, the tint is the new paint.
    const { tint, paint } = scene.userData;
    if (tint && paint) {
      // every panel in that colour: doors and hatches often carry their own copy of the paint
      // (the pipeline's `palette` materials hold everything that is not paint: tyres, trim, lamps)
      const dist = mat => { const c = mat.name === 'palette' ? null : mat.color; return c ? (c.r - paint[0]) ** 2 + (c.g - paint[1]) ** 2 + (c.b - paint[2]) ** 2 : Infinity; };
      let bestD = Infinity;
      scene.traverse(o => { if (o.isMesh) bestD = Math.min(bestD, dist(o.material)); });
      const painted = new Map();
      scene.traverse(o => {
        if (!o.isMesh || dist(o.material) > bestD + 0.01) return;
        const best = o.material;
        if (!painted.has(best)) {
          const m = best.clone();
          m.color.set(tint); m.map = null; m.vertexColors = false; // a wrap baked in vertex colours goes too
          m.metalness = Math.max(m.metalness, 0.35); m.roughness = Math.min(m.roughness, 0.35);
          painted.set(best, m);
          const w = this.wearMats.find(x => x.m === best);
          if (w) { w.m = m; w.color = m.color.clone(); w.rough = m.roughness; }
        }
        o.material = painted.get(best);
      });
    }
    const bb = new THREE.Box3().setFromObject(scene);
    const size = bb.getSize(new THREE.Vector3());
    const s = this.d.len / Math.max(size.z, size.x);
    scene.rotation.y = (size.x > size.z ? Math.PI / 2 : 0) + THREE.MathUtils.degToRad(scene.userData.yaw || 0);
    scene.scale.setScalar(s);
    const bb2 = new THREE.Box3().setFromObject(scene);
    const c = bb2.getCenter(new THREE.Vector3());
    // tyres on the ground: at rest the chassis bottom (−hgt/2) floats `clearance` above it
    const ground = -this.d.hgt / 2 - groundClearance(this.def);
    const h = bb2.max.y - bb2.min.y;
    scene.position.sub(c);
    scene.position.y += ground + h / 2;
    scene.position.z += scene.userData.shift || 0;
    // a model without wheels rides on ours: lift it so the tyres show under the arches
    if (scene.userData.wheels === false) scene.position.y += this.d.radius * 0.25;
    // hide the whole procedural body, car drivers included (models differ in seat height); the Uno's
    // ladder and the lamps stay, the lamps only at night, as a glow over the model's own housings
    this.glb = true;
    const lamps = new Set([...this.lights.front, ...this.lights.rear]);
    const rider = this.def.kind === 'moto' ? this.driver?.root : null; // a motorcycle keeps its rider
    if (rider) rider.userData.rider = true;
    for (const o of this.body.children) if (!o.userData.keepWithGLB && !lamps.has(o) && o !== rider) o.visible = false;
    for (const l of lamps) l.visible = false;
    this.body.add(scene);
    const rack = this.body.children.find(o => o.userData.keepWithGLB);
    if (rack) this.mountRack(rack, scene);
    this.fitLamps(scene, ground, h);
    if (this.def.stand) this.foldStand(scene, this.def.stand);
    if (rider) this.fitRider(scene, this.def.grip);
    this.setupDents(scene);
    this.fitCameras(scene);
    if (this.def.plate) this.fitPlates(scene, ground);
    // imported cars bring their own wheels, named or not (the pipeline merges unnamed parts per
    // material), so the procedural ones would show as a second, offset set
    if (scene.userData.wheels !== false) this.wheels.forEach(w => (w.visible = false));
  }

  // The imported bikes are parked on their stands: drop those triangles (between the wheels, under
  // the frame), the bike is ridden.
  foldStand(scene, [z0, z1, y]) {
    this.root.updateMatrixWorld(true);
    const toBody = this.body.matrixWorld.clone().invert(), v = new THREE.Vector3();
    scene.traverse(o => {
      if (!o.isMesh || !o.geometry.index) return;
      const pos = o.geometry.attributes.position, m = o.matrixWorld.clone().premultiply(toBody), low = new Uint8Array(pos.count); // 1 below the line, 2 well below it
      let any = false;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m); if (v.y < y && v.z > z0 && v.z < z1) { low[i] = v.y < y - 0.1 ? 2 : 1; any = true; } }
      if (!any) return;
      const idx = o.geometry.index, keep = [];
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2); if (!(low[a] && low[b] && low[c]) && low[a] < 2 && low[b] < 2 && low[c] < 2) keep.push(a, b, c); }
      if (keep.length < idx.count) { o.geometry = o.geometry.clone(); o.geometry.setIndex(keep); }
    });
  }

  // Put the skinned rider on the bike: the pelvis on the seat surface (a ray straight down finds
  // it), the torso leaned forward until the bars are in reach, then each arm bent onto its grip
  // (two-bone IK, elbows out and down). The pose is static, so this runs once.
  fitRider(scene, grip) {
    const c = this.driver;
    const bone = n => c?.body?.getObjectByName(n);
    if (!bone('pelvis') || !grip) return;
    const V = THREE.Vector3, Q = THREE.Quaternion;
    const upd = () => this.root.updateMatrixWorld(true);
    const toBody = () => this.body.matrixWorld.clone().invert();
    const at = b => b.getWorldPosition(new V()).applyMatrix4(toBody());
    // turn a bone by a rotation given in body space
    const turn = (b, q) => {
      const bodyQ = this.body.getWorldQuaternion(new Q()), parentQ = b.parent.getWorldQuaternion(new Q());
      const world = bodyQ.clone().multiply(q).multiply(bodyQ.clone().invert());
      b.quaternion.premultiply(parentQ.clone().invert().multiply(world).multiply(parentQ));
      upd();
    };
    upd();
    // seat: the model's surface under the pelvis (the hip joint sits ~11 cm above it)
    const p = at(bone('pelvis'));
    const ray = new THREE.Raycaster(this.body.localToWorld(new V(p.x, p.y + 1, p.z)), new V(0, -1, 0));
    const hit = ray.intersectObject(scene, true).find(h => h.object.visible);
    if (hit) { c.root.position.y += hit.point.applyMatrix4(toBody()).y + 0.11 - p.y; upd(); }
    const arms = [['upperarm_r', 'lowerarm_r', 'hand_r', -1], ['upperarm_l', 'lowerarm_l', 'hand_l', 1]].map(([u, l, h, s]) => ({ u: bone(u), l: bone(l), h: bone(h), s }));
    if (arms.some(a => !a.u || !a.l || !a.h)) return;
    // the rig's left side is +x in body space: a grip per side
    const target = a => new V(grip[0] * a.s * Math.sign(at(arms[1].h).x - at(arms[0].h).x || 1), grip[1], grip[2]);
    const reach = a => at(a.u).distanceTo(at(a.l)) + at(a.l).distanceTo(at(a.h));
    const spine = bone('spine_01');
    for (let i = 0; spine && i < 10 && arms.some(a => at(a.u).distanceTo(target(a)) > reach(a) * 0.96); i++) turn(spine, new Q().setFromAxisAngle(new V(1, 0, 0), 0.07));
    for (const a of arms) {
      const T = target(a);
      const S = at(a.u), E = at(a.l), W = at(a.h);
      const l1 = S.distanceTo(E), l2 = E.distanceTo(W), d = Math.min(S.distanceTo(T), (l1 + l2) * 0.999);
      // elbow: open or close it to the angle that spans the shoulder-grip distance
      const es = S.clone().sub(E).normalize(), ew = W.clone().sub(E).normalize();
      let n = es.clone().cross(ew);
      if (n.lengthSq() < 1e-6) n.set(a.s, 0, 0); else n.normalize();
      const want = Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
      turn(a.l, new Q().setFromUnitVectors(ew, es.clone().applyAxisAngle(n, want)));
      // shoulder: swing the arm so the hand lands on the grip
      const S2 = at(a.u), W2 = at(a.h);
      turn(a.u, new Q().setFromUnitVectors(W2.clone().sub(S2).normalize(), T.clone().sub(S2).normalize()));
      // and roll it about the shoulder-grip line so the elbow points out and down
      const axis = T.clone().sub(S2).normalize(), E2 = at(a.l).sub(S2);
      const pole = new V(Math.sign(T.x) || a.s, -1, 0).projectOnPlane(axis).normalize(), cur = E2.projectOnPlane(axis).normalize();
      if (pole.lengthSq() > 0 && cur.lengthSq() > 0) {
        const ang = Math.atan2(cur.clone().cross(pole).dot(axis), cur.dot(pole));
        turn(a.u, new Q().setFromAxisAngle(axis, ang));
      }
    }
    // eyes on the road: undo the torso's lean at the neck and the head
    const ahead = at(bone('Head')).sub(at(bone('neck_01')));
    const lean = Math.atan2(ahead.z, ahead.y) - 0.12;
    for (const [n, k] of [['neck_01', 0.55], ['Head', 0.45]]) turn(bone(n), new Q().setFromAxisAngle(new V(1, 0, 0), -lean * k));
    // feet on the pegs, knees out against the tank, soles level
    const foot = this.def.foot;
    if (foot) for (const [e, s] of [['_l', 1], ['_r', -1]]) {
      const leg = { u: bone('thigh' + e), l: bone('calf' + e), h: bone('foot' + e), side: s }, ball = bone('ball' + e);
      if (!leg.u || !leg.l || !leg.h || !ball) continue;
      const goal = c.root.worldToLocal(this.body.localToWorld(new V(foot[0] * s, foot[1], foot[2])));
      c.reach(leg, goal, [s * 0.35, 0.5, 1]);
      upd();
      turn(leg.h, new Q().setFromUnitVectors(at(ball).sub(at(leg.h)).normalize(), new V(s * 0.12, -0.5, 1).normalize()));
    }
  }

  // Sit the Uno's ladder on an imported model: rays straight down find the roof under each of the
  // two roof bars (the bounding box top is not the roof: mirrors, antennas, odd export nodes),
  // and short feet join the bars to it.
  mountRack(rack, scene) {
    this.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
    const toBody = this.body.matrixWorld.clone().invert();
    const roofAt = (x, z) => {
      ray.set(this.body.localToWorld(new THREE.Vector3(x, 5, z)), down);
      const hit = ray.intersectObject(scene, true).find(h => h.object.visible);
      return hit ? hit.point.applyMatrix4(toBody).y : null;
    };
    const bars = [-0.6, 0.6].map(dz => {
      const z = rack.position.z + dz;
      const ys = [-0.45, 0, 0.45].map(x => roofAt(x, z)).filter(y => y !== null);
      return { z, y: ys.length ? Math.max(...ys) : null };
    }).filter(b => b.y !== null);
    if (!bars.length) return;
    const top = Math.max(...bars.map(b => b.y)) + 0.1;
    const dark = { roughness: 0.5, metalness: 0.3 };
    for (const b of bars) {
      const bar = box(this.d.wid * 0.82, 0.04, 0.05, 0x222222, dark);
      bar.position.set(0, top - 0.03, b.z);
      bar.userData.keepWithGLB = true;
      this.body.add(bar);
      for (const x of [-0.42, 0.42]) {
        const h = Math.max(0.03, top - 0.03 - b.y);
        const foot = box(0.05, h, 0.06, 0x222222, dark);
        foot.position.set(x, b.y + h / 2, b.z);
        foot.userData.keepWithGLB = true;
        this.body.add(foot);
      }
    }
    rack.rotation.z = 0;
    rack.position.y = top + 0.02;
  }

  // Night lamp glows on an imported model: rays from in front of / behind the car, at the height
  // and spread where a car's lamps sit, find the body surface, and each glow becomes a thin pad
  // flush on it (the beams and wet-road streaks follow, they read the lamp positions).
  fitLamps(scene, ground, h) {
    this.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), toBody = this.body.matrixWorld.clone().invert();
    const { wid: W, len: L } = this.d;
    scene.traverse(o => { if (o.isMesh && o.material.name === 'lens_head') paintHeadlamps(o, toBody); });
    // lamp glass the model names (headlight_glass, Refletor, Lights...): its vertices in body space
    const glass = [];
    scene.traverse(o => {
      if (!o.isMesh || !LAMP_MAT.test(o.material.name)) return;
      const pos = o.geometry.attributes.position, m = o.matrixWorld.clone().premultiply(toBody), v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) glass.push(v.fromBufferAttribute(pos, i).applyMatrix4(m).clone());
    });
    // centre of the lamp glass on one corner: the vertices of that quadrant nearest the bumper
    const fromGlass = (sx, front, centred) => {
      const q = glass.filter(v => (front ? v.z > 0 : v.z < 0) && (centred || Math.sign(v.x) === sx));
      if (q.length < 6) return null;
      const end = front ? Math.max(...q.map(v => v.z)) : Math.min(...q.map(v => v.z));
      const face = q.filter(v => Math.abs(v.z - end) < L * 0.08);
      return face.reduce((a, v) => a.add(v), new THREE.Vector3()).divideScalar(face.length).setZ(end);
    };
    const fit = (lamp, front) => {
      const sx = Math.sign(lamp.position.x) || 1, dirZ = front ? -1 : 1;
      const at = this.def.lamps?.[front ? 'front' : 'rear'];
      let p = at ? null : fromGlass(sx, front, lamp.position.x === 0);
      if (!p) {
        const x = at ? at[0] * (lamp.position.x === 0 ? 1 : sx) : sx * W * 0.34, y = at ? at[1] : h * (front ? 0.42 : 0.52);
        const origin = this.body.localToWorld(new THREE.Vector3(x, ground + y, front ? L : -L));
        ray.set(origin, new THREE.Vector3(0, 0, dirZ).transformDirection(this.body.matrixWorld));
        const hit = ray.intersectObject(scene, true).find(o => o.object.visible);
        if (!hit) { lamp.userData.broken = true; lamp.visible = false; return; }
        p = hit.point.applyMatrix4(toBody);
      }
      // a soft additive glow card a few cm off the surface, not a box: slightly off the lamp it
      // still reads as glare instead of a red sticker
      lamp.geometry = GLOW_GEO;
      lamp.material = new THREE.MeshBasicMaterial({ map: glowTexture(), color: front ? 0xfff1c8 : 0xff2a14, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      lamp.position.set(p.x, p.y, p.z - dirZ * 0.03);
      lamp.rotation.set(0, front ? 0 : Math.PI, 0);
      lamp.scale.setScalar((front ? 1 : 0.85) * (this.def.kind === 'moto' ? 0.5 : 1)); // a bike's lamp is small
      lamp.castShadow = false;
    };
    for (const l of this.lights.front) fit(l, true);
    for (const l of this.lights.rear) fit(l, false);
  }

  // Number plates, front and back: a grid of rays at the given height feels the bodywork, the plate
  // leans with it and rests on its highest point, so no bumper pokes through.
  fitPlates(scene, ground) {
    const [text, ...heights] = this.def.plate, ray = new THREE.Raycaster(), geos = [], moto = this.def.kind === 'moto';
    this.root.updateMatrixWorld(true);
    const toBody = this.body.matrixWorld.clone().invert(), W = moto ? 0.22 : 0.4, H = moto ? 0.19 : 0.13;
    heights.forEach((at, i) => {
      const [h, x0 = 0] = [at].flat();
      const dir = i ? -1 : 1, y0 = ground + h, rows = [];
      for (const dy of [-0.46, -0.15, 0.15, 0.46].map(k => k * H)) for (const x of [-0.45, -0.22, 0.02, 0.22, 0.45].map(k => k * W)) {
        ray.set(this.body.localToWorld(new THREE.Vector3(x0 + x, y0 + dy, -dir * this.d.len)), new THREE.Vector3(0, 0, dir).transformDirection(this.body.matrixWorld));
        const hit = ray.intersectObject(scene, true).find(o => o.object.visible && !o.object.material.transparent);
        if (hit) rows.push([dy, hit.point.applyMatrix4(toBody).z * dir]);
      }
      if (rows.length < 8) return;
      // holes (grilles) do not count: only what is within 4 cm of the outermost point
      const out = Math.min(...rows.map(r => r[1])), near = rows.filter(r => r[1] < out + 0.04);
      const my = near.reduce((n, r) => n + r[0], 0) / near.length, mz = near.reduce((n, r) => n + r[1], 0) / near.length;
      const vy = near.reduce((n, r) => n + (r[0] - my) ** 2, 0);
      const slope = vy > 0.004 ? THREE.MathUtils.clamp(near.reduce((n, r) => n + (r[0] - my) * (r[1] - mz), 0) / vy, -0.5, 0.5) : 0;
      const z = Math.min(...near.map(r => r[1] - slope * r[0])) - 0.008;
      const g = new THREE.PlaneGeometry(W, H);
      if (dir > 0) g.rotateY(Math.PI);
      geos.push(g.rotateX(Math.atan(slope) * dir).translate(x0, y0, z * dir));
    });
    if (!geos.length) return;
    this.plates = new THREE.Mesh(mergeGeometries(geos), plateMaterial(text, moto));
    this.body.add(this.plates);
  }

  // Sit someone in an imported car: hips at the model's front seat, the head (hat included) just
  // under the roof a ray finds above it. `library` is the scene from loadDrivers().
  seatDriver(library, name = 'player') {
    const { seat, seats } = this.def;
    const src = library?.getObjectByName(name), headSrc = library?.getObjectByName(name + '_head');
    if (!this.glb || !seat || !src || !headSrc) return;
    this.root.updateMatrixWorld(true);
    const [x, z, low = 0] = seat, ray = new THREE.Raycaster(this.body.localToWorld(new THREE.Vector3(x, 5, z)), new THREE.Vector3(0, -1, 0));
    const model = this.body.children.find(o => o.userData.wheels !== undefined);
    const roof = ray.intersectObject(model, true).find(h => h.object.visible);
    if (!roof) return;
    const top = roof.point.applyMatrix4(this.body.matrixWorld.clone().invert()).y - 0.08 - low;
    const who = new THREE.Group(), body = src.clone(), head = new THREE.Group(), face = headSrc.clone(), at = new THREE.Vector3(...headSrc.userData.at);
    head.position.copy(at); face.position.sub(at); head.add(face); // turns about the neck
    who.add(body, head);
    const tall = new THREE.Box3().setFromObject(who).max.y, k = THREE.MathUtils.clamp((top + this.d.hgt / 2 - 0.05) / tall, 0.86, 0.96);
    who.scale.setScalar(k);
    who.position.set(x, top - tall * k, z);
    if (seats) {
      const cab = [0, -2 * x / k].map(sx => seatGeometry().clone().translate(sx, 0, 0));
      // rear bench with its backrest, and the shelf behind it
      if (seats === 'all') cab.push(...[[1.06, 0.16, 0.46, -0.14, -0.72, 0], [1.06, 0.5, 0.12, 0.12, -0.98, -0.2], [1.0, 0.04, 0.34, 0.3, -1.2, 0]]
        .map(([w, h, d, y, zz, tilt]) => new RoundedBoxGeometry(w, h, d, 2, Math.min(0.05, h * 0.4)).rotateX(tilt).translate(-x / k, y, zz)));
      who.add(new THREE.Mesh(mergeGeometries(cab), seatMat));
    }
    who.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    this.body.add(who);
    this.driver = { root: who, head };
  }

  // Imported models show wear as damage rises: paint dulls, dirt and dust settle, gloss goes.
  setWear(k) {
    if (!this.wearMats?.length) return;
    k = Math.min(1, Math.max(0, k));
    if (this.dentU) {
      this.dentU.uWear.value = k;
      // a car this beaten has been hit somewhere: corners and doors first, wherever the real hits were not
      const want = Math.min(8, Math.floor(k * 10));
      while (this.dents.length < want) {
        const n = this.dents.length, { len, wid } = this.d, corner = n % 4;
        const p = n < 4 ? new THREE.Vector3((corner % 2 ? -1 : 1) * wid * 0.42, 0.05, (corner < 2 ? 1 : -1) * len * 0.44)
          : new THREE.Vector3((n % 2 ? -1 : 1) * wid * 0.5, 0.1, (this.rand() - 0.5) * len * 0.6);
        this.addDent(p, 0.55 + this.rand() * 0.4, true);
      }
    }
    if (this.def.kind !== 'moto') {
      // a tired spring: the car leans on one corner; and the front plate hangs by one screw
      this.body.rotation.z = -0.055 * THREE.MathUtils.smoothstep(k, 0.35, 0.9);
      this.body.rotation.x = 0.022 * THREE.MathUtils.smoothstep(k, 0.35, 0.9);
      if (k > 0.4) this.dropPlate();
    }
    const dirt = new THREE.Color(0.32, 0.27, 0.21);
    for (const w of this.wearMats) {
      w.m.color.copy(w.color).multiplyScalar(1 - 0.3 * k).lerp(dirt, 0.28 * k);
      w.m.roughness = w.rough + (0.92 - w.rough) * k * 0.8;
    }
  }

  // --- damage visuals ---
  dent(localPoint, strength) {
    if (this.glb) { this.addDent(localPoint, Math.min(1, 0.35 + strength / 2.5)); return; }
    const r = 0.45 + strength * 0.4;
    const tmp = new THREE.Vector3();
    for (const m of this.deformables) {
      const p = m.geometry.attributes.position;
      const lp = localPoint.clone().sub(m.position);
      let changed = false;
      for (let i = 0; i < p.count; i++) {
        tmp.fromBufferAttribute(p, i);
        const dist = tmp.distanceTo(lp);
        if (dist < r) {
          const k = (1 - dist / r) ** 2 * strength * 0.12;
          // push toward the mesh center, with some noise so dents look crumpled
          const dir = tmp.clone().multiplyScalar(-1).normalize();
          tmp.addScaledVector(dir, k * (0.7 + Math.random() * 0.6));
          p.setXYZ(i, tmp.x, tmp.y, tmp.z);
          changed = true;
        }
      }
      if (changed) { p.needsUpdate = true; smoothNormals(m.geometry); }
    }
  }

  // Hood camera on an imported model: just above its real bonnet, behind the windshield base, so
  // the bonnet fills the bottom of the frame (rays find the bonnet and the roof).
  fitCameras(scene) {
    this.root.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), toBody = this.body.matrixWorld.clone().invert();
    const surfaceAt = z => {
      ray.set(this.body.localToWorld(new THREE.Vector3(0, 6, z)), down);
      const hit = ray.intersectObject(scene, true).find(h => h.object.visible && !h.object.material.transparent);
      return hit ? hit.point.applyMatrix4(toBody).y : null;
    };
    const L = this.d.len;
    const bonnet = surfaceAt(L * 0.36), roof = surfaceAt(-L * 0.05);
    if (bonnet === null) return;
    this.hood = new THREE.Vector3(0, bonnet + 0.38, L * 0.18);
    if (roof !== null) this.cockpit = new THREE.Vector3(0.35, roof - 0.32, -L * 0.02);
  }

  // Dents for imported models, in their shader: up to eight impacts (body space, metres, and a
  // strength) push the panels around them inward, crumple their shading and strip the paint to
  // primer, scratches and rust. Real hits replace the filler dents setWear adds for the damage level.
  // Is this mesh the lamps themselves (most of it lies around them)? Only that part shatters: a
  // broken lamp must not spill over the paint next to it.
  isLampPart(o, objToBody) {
    const lamps = [...this.lights.front, ...this.lights.rear].map(l => l.position), p = o.geometry.attributes.position, v = new THREE.Vector3(), step = Math.max(1, p.count >> 9);
    let near = 0, all = 0;
    for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(objToBody); all++; if (lamps.some(l => Math.abs(l.x - v.x) < 0.3 && Math.abs(l.y - v.y) < 0.24 && Math.abs(l.z - v.z) < 0.45)) near++; }
    return near > all * 0.6;
  }

  setupDents(scene) {
    this.dents = [];
    const U = (this.dentU = { uDents: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uWear: { value: 0 }, uNose: { value: this.d.len / 2 }, uSmashed: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 0, 0)) } });
    this.crackGlass(scene);
    this.root.updateMatrixWorld(true);
    const toBody = this.body.matrixWorld.clone().invert();
    scene.traverse(o => {
      if (!o.isMesh || o.material.transparent || o.material.isMeshBasicMaterial || !o.material.isMeshStandardMaterial) return;
      const m = o.material;
      const objToBody = toBody.clone().multiply(o.matrixWorld);
      const u = { ...U, uLampGlass: { value: this.isLampPart(o, objToBody) ? 1 : 0 }, uObjToBody: { value: objToBody }, uBodyToObj: { value: objToBody.clone().invert() } };
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', `#include <common>
            uniform vec4 uDents[8]; uniform mat4 uObjToBody, uBodyToObj; uniform float uWear, uNose;
            varying vec3 vBp; varying float vDent;
            float dHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
            float dNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(mix(dHash(i), dHash(i + vec3(1,0,0)), f.x), mix(dHash(i + vec3(0,1,0)), dHash(i + vec3(1,1,0)), f.x), f.y),
                         mix(mix(dHash(i + vec3(0,0,1)), dHash(i + vec3(1,0,1)), f.x), mix(dHash(i + vec3(0,1,1)), dHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
            float gDent; vec3 gPush;`)
          .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
            {
              // Everything here depends on the position alone, never on the normal: panels split
              // their vertices at every crease, and copies pushed different ways tear holes.
              vec3 bp = (uObjToBody * vec4(position, 1.0)).xyz;
              vBp = bp; gDent = 0.0; gPush = vec3(0.0);
              float fold = 0.55 + 0.9 * dNoise(bp * 2.6);
              for (int i = 0; i < 8; i++) {
                vec4 d = uDents[i];
                if (d.w <= 0.0) continue;
                float f = 1.0 - smoothstep(0.0, 0.5 + d.w * 0.35, distance(bp, d.xyz));
                gDent += f * d.w;
                gPush += normalize(vec3(-d.x, -0.15, -d.z * 0.5)) * f * d.w;
              }
              gDent = min(gDent, 1.2);
              // the ends fold up, the doors less: somebody sits behind them
              gPush *= mix(0.1, 0.25, smoothstep(0.35, 0.65, abs(bp.z) / uNose)) * fold * smoothstep(-0.45, -0.1, bp.y) / max(1.0, length(gPush)); // wheels keep their place
              vec3 crumple = vec3(dNoise(bp * 5.0), dNoise(bp * 6.3 + 3.1), dNoise(bp * 5.7 + 7.7)) - 0.5;
              objectNormal = normalize(objectNormal + normalize(mat3(uBodyToObj) * (crumple + 1e-4)) * length(crumple) * gDent * mix(0.5, 2.1, smoothstep(0.1, 0.6, uWear)));
              vDent = gDent;
            }`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            transformed += mat3(uBodyToObj) * gPush;`);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', `#include <common>
            uniform float uWear, uNose; uniform vec4 uSmashed[4]; uniform float uLampGlass; varying vec3 vBp; varying float vDent;
            float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
            float fNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
              return mix(mix(fHash(i), fHash(i + vec2(1, 0)), f.x), mix(fHash(i + vec2(0, 1)), fHash(i + vec2(1, 1)), f.x), f.y); }
            float gScuff;`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            {
              vec2 q = vBp.xz * 6.0 + vBp.y * 3.0;
              float patchN = fNoise(q * 0.7) * 0.6 + fNoise(q * 2.3) * 0.4;
              // paint gone along the folds of the blow, down to primer and then rust: broken
              // streaks that follow the noise's ridges, not a disc around the impact
              float ridge = 1.0 - abs(fNoise(vBp.zy * vec2(3.0, 7.0) + vBp.x * 4.0) * 2.0 - 1.0);
              // chips with crisp edges: a few at the first knock, whole flakes on a wreck
              vec2 cq = vec2(vBp.z + vBp.x * 0.9, vBp.y * 1.4 + vBp.x * 0.35);
              float chips = fNoise(cq * 17.0) * 0.45 + fNoise(cq * 43.0) * 0.3 + ridge * 0.35, bare = smoothstep(0.25, 0.9, vDent) * mix(0.3, 1.0, smoothstep(0.05, 0.6, uWear));
              float lim = mix(1.05, 0.5, bare), soft = max(0.015, fwidth(chips));
              float strip = smoothstep(lim, lim + soft, chips) * step(0.02, bare);
              vec3 primer = mix(vec3(0.3, 0.3, 0.29), vec3(0.24, 0.11, 0.05), smoothstep(0.06, 0.2, chips - lim) * smoothstep(0.3, 0.6, uWear));
              float lum = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
              float painted = smoothstep(0.004, 0.02, lum); // rubber and black trim have no paint to lose
              diffuseColor.rgb *= 1.0 - mix(0.06, 0.35, smoothstep(0.1, 0.6, uWear)) * smoothstep(0.1, 0.9, vDent); // grime settles in the creases
              diffuseColor.rgb = mix(diffuseColor.rgb, primer, strip * 0.85 * painted);
              // a few long scratches running back along the flanks, as wide as a pixel allows
              float across = vBp.y * 11.0 + fNoise(vec2(vBp.z * 1.3, vBp.y * 2.0)) * 1.6;
              float line = abs(fract(across) - 0.5), w = max(0.03, fwidth(across));
              float scratch = (1.0 - smoothstep(0.0, w, line)) * (0.03 / w) * smoothstep(0.5, 0.7, fNoise(vec2(vBp.z * 1.7 + 4.0, floor(across) * 3.7))) * smoothstep(0.08, 0.3, vDent);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.59, 0.56), scratch * 0.6 * painted);
              // smashed lamps: a black hole with a jagged rim and a few bright shards left in it
              for (int i = 0; i < 4; i++) if (uLampGlass > 0.0 && uSmashed[i].w > 0.0 && abs(vBp.z - uSmashed[i].z) < 0.35) {
                vec2 s = (vBp.xy - uSmashed[i].xy) * vec2(0.8, 1.15); float a = atan(s.y, s.x);
                float rim = 0.1 + 0.014 * sin(a * 3.0 + 1.0) + 0.012 * sin(a * 8.0), hole = 1.0 - smoothstep(rim - 0.008, rim, length(s));
                float shard = step(0.86, fNoise(s * 60.0 + 3.0)) + step(rim * (0.76 + 0.2 * abs(sin(a * 4.5))), length(s));
                diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.01), vec3(0.34, 0.37, 0.39), min(1.0, shard)), hole);
              }
              // soot from the engine on the bonnet of a car that is nearly done
              float soot = smoothstep(0.5, 0.85, uWear) * smoothstep(uNose * 0.3, uNose * 0.75, vBp.z) * smoothstep(0.0, 0.3, vBp.y) * (0.35 + patchN);
              diffuseColor.rgb *= 1.0 - 0.8 * clamp(soot, 0.0, 1.0);
              // road grime up the sills with the wear, thinner on dark rubber
              float low = (1.0 - smoothstep(-0.35, 0.05, vBp.y)) * mix(0.3, 1.0, smoothstep(0.0, 0.15, lum));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.1), low * uWear * (0.4 + patchN * 0.4));
              gScuff = max(strip * painted, low * uWear);
            }`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, gScuff);');
      };
      m.customProgramCacheKey = () => 'dented' + (m.map ? 'm' : '') + (m.vertexColors ? 'v' : '');
    });
  }

  // Cracks across the windscreen, spreading from one blow as the wear goes up.
  crackGlass(scene) {
    const toBody = this.body.matrixWorld.clone().invert(), v = new THREE.Vector3(), { len, hgt } = this.d, panes = [];
    const blow = new THREE.Vector3(), tops = [];
    scene.traverse(o => {
      if (!o.isMesh || !o.material.transparent || /^lens/i.test(o.material.name) || !o.material.isMeshStandardMaterial) return;
      const at = toBody.clone().multiply(o.matrixWorld), p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(at); if (v.z > 0 && v.z < len * 0.36 && v.y > hgt * 0.3 && Math.abs(v.x) < this.d.wid * 0.32) tops.push(v.clone()); }
      panes.push([o.material, at]);
    });
    if (!tops.length || this.def.kind === 'moto') return;
    // the windscreen: the foremost points at mid height
    const y0 = Math.min(...tops.map(q => q.y)), y1 = Math.max(...tops.map(q => q.y));
    blow.set(-0.28, y0 + (y1 - y0) * 0.55, 0);
    const mid = tops.map(q => q.z).sort((a, b) => a - b); blow.z = mid[mid.length >> 1];
    for (const [m, at] of panes) {
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, { uWear: this.dentU.uWear, uAt: { value: at }, uBlow: { value: blow } });
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uAt; varying vec3 vGp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGp = (uAt * vec4(position, 1.0)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
          uniform float uWear; uniform vec3 uBlow; varying vec3 vGp;
          float gHash(float n) { return fract(sin(n * 91.7) * 43758.5453); }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            {
              vec2 q = vGp.xy - uBlow.xy; float r = length(q) + 1e-4, reach = smoothstep(0.3, 0.85, uWear) * 0.95;
              if (reach > 0.0 && vGp.z > 0.05) {
                float turn = atan(q.y, q.x) / 6.2832 * 13.0 + 0.22 * (gHash(floor(r * 11.0)) - 0.5), n = mod(floor(turn), 13.0), px = max(fwidth(q.x), fwidth(q.y)) * 0.8;
                float ray = abs(fract(turn) - 0.5 + 0.3 * (gHash(n) - 0.5)) * r * 6.2832 / 13.0;
                float line = (1.0 - smoothstep(0.0, 0.0015 + px, ray)) * step(r, reach * (0.45 + 0.75 * gHash(n + 5.0)));
                float ring = r * 9.0 + 0.5 * gHash(n + 9.0), web = (1.0 - smoothstep(0.0, 0.015 + px * 9.0, abs(fract(ring) - 0.5))) * step(r, reach * 0.42);
                float star = 1.0 - smoothstep(0.02, 0.07, r);
                float k = clamp(max(max(line, web * 0.8), star), 0.0, 1.0);
                diffuseColor = mix(diffuseColor, vec4(0.8, 0.85, 0.88, 0.85), k * 0.85);
              }
            }`);
      };
      m.customProgramCacheKey = () => 'cracked-glass' + (m.map ? 'm' : '') + (m.vertexColors ? 'v' : '');
    }
  }

  // The front plate turns about its left screw and hangs.
  dropPlate() {
    if (!this.plates || this.plates.userData.dropped) return;
    this.plates.userData.dropped = true;
    const p = this.plates.geometry.attributes.position, front = [];
    for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) front.push(i);
    if (!front.length) return;
    const left = Math.max(...front.map(i => p.getX(i))) - 0.03, top = Math.max(...front.map(i => p.getY(i))) - 0.02, a = 1.05;
    for (const i of front) { const x = p.getX(i) - left, y = p.getY(i) - top; p.setXYZ(i, left + x * Math.cos(a) - y * Math.sin(a), top + x * Math.sin(a) + y * Math.cos(a), p.getZ(i) + 0.03); }
    p.needsUpdate = true;
  }

  addDent(p, w, filler = false) {
    if (!this.dentU) return;
    const d = { p: p.clone(), w, filler };
    if (this.dents.length >= 8) {
      // a real hit takes the place of a filler dent, else of the weakest
      let i = this.dents.findIndex(x => x.filler);
      if (i < 0 || filler) { let min = Infinity; this.dents.forEach((x, j) => { if (x.w < min) { min = x.w; i = j; } }); }
      if (filler) return;
      this.dents[i] = d;
    } else this.dents.push(d);
    this.dents.forEach((x, i) => this.dentU.uDents.value[i].set(x.p.x, x.p.y, x.p.z, x.w));
  }

  breakLight(front, idx) {
    const l = (front ? this.lights.front : this.lights.rear)[idx];
    if (!l || l.userData.broken) return false;
    l.userData.broken = true;
    if (this.glb) { // an imported lamp goes dark, and the shader smashes the glass where it sat
      l.visible = false;
      const free = this.dentU?.uSmashed.value.find(v => !v.w);
      if (free && l.userData.size !== 0) free.set(l.position.x, l.position.y, l.position.z, 1);
      return true;
    }
    l.material.emissiveIntensity = 0;
    l.material.color.set(0x333333);
    l.scale.set(0.8, 0.6, 1);
    return true;
  }

  hangBumper(key) {
    const b = this.bumpers[key];
    if (!b || b.userData.hanging) return false;
    b.userData.hanging = true;
    b.userData.swing = 0;
    return true;
  }

  // HDR intensities: at night the lamps are far brighter than anything they light, so bloom
  // picks them up the way a camera sensor would
  setHeadlights(on) {
    if (this.night === on) return;
    this.night = on;
    for (const l of this.lights.front) {
      if (!l.userData.broken) l.material.emissiveIntensity = on ? 9 : 0.6;
      if (this.glb) glow(l, on ? 1.6 : 0);
    }
    const b = !!this.brake;
    this.brake = undefined;
    this.setBrakeLights(b);
  }

  setBrakeLights(on) {
    if (on === this.brake) return;
    this.brake = on;
    for (const l of this.lights.rear) {
      if (!l.userData.broken) l.material.emissiveIntensity = on ? (this.night ? 16 : 5) : this.night ? 4 : 0.3;
      if (this.glb) glow(l, on ? (this.night ? 2.4 : 1.2) : this.night ? 0.9 : 0);
    }
  }

  update(dt, t) {
    for (const b of Object.values(this.bumpers)) {
      if (b.userData.hanging) {
        b.userData.swing += dt;
        b.rotation.z = -0.45 - Math.sin(t * 9) * 0.06;
        b.rotation.y = 0.15;
      }
    }
    if (this.driver && this.def.kind !== 'moto') this.driver.head.rotation.y = Math.sin(t * 0.7) * 0.2;
  }
}
