// What people wear on their heads and carry: smooth, vertex-coloured meshes, one draw call each.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const kitMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
const plasticMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide });
const C = new THREE.Color();
const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };

// one part: a geometry in one colour, moved into place
function part(geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s)));
  C.set(color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([C.r, C.g, C.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const solid = (key, parts, mat = kitMat) => { const m = new THREE.Mesh(once(key, () => mergeGeometries(parts())), mat); m.castShadow = true; return m; };
const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cylG = (a, b, h, n = 16, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
const lathe = (pts, n = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
const tube = (pts, r, n = 16) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, 6);

// a cap's peak: a curved tongue forward of the crown
function peak(w, len, droop, z0) {
  const g = new THREE.PlaneGeometry(1, 1, 12, 5), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i) * 2, t = P.getY(i) + 0.5; // x -1..1 across, t 0 at the crown .. 1 at the edge
    const edge = Math.sqrt(Math.max(0, 1 - x * x * 0.92));
    P.setXYZ(i, x * w * (1 - 0.12 * t), -droop * x * x - 0.018 * t, z0 * Math.sqrt(1 - x * x * 0.75) + t * len * edge);
  }
  g.computeVertexNormals();
  return g;
}

// Hats, on the head holder (metres, 8 cm above the head bone). The skull there is 17 cm wide and
// 21 cm deep with its top 9 cm up; hair adds about a centimetre.
export function hatMesh(kind, color = 0xe63946) {
  const dome = (w, h, d, top = 1) => new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2 * top).scale(w, h, d);
  if (kind === 'cap' || kind === 'police') {
    const c = kind === 'police' ? 0x1c2740 : color;
    return solid(kind + c, () => {
      const dark = new THREE.Color(c).multiplyScalar(0.7).getHex(), list = [
        part(dome(0.099, 0.098, 0.117), c, { p: [0, 0.018, 0.004] }), part(cylG(1, 1, 0.022, 28, true), c, { p: [0, 0.009, 0.004], s: [0.099, 1, 0.117] }),
        part(peak(0.082, 0.075, 0.022, 0.112), kind === 'police' ? 0x11161f : dark, { p: [0, 0.012, 0.004] }), part(new THREE.SphereGeometry(0.009, 8, 6), dark, { p: [0, 0.116, 0.004] })];
      // the badge: a small gold shield standing on the front panel
      if (kind === 'police') list.push(part(new THREE.CircleGeometry(0.019, 6), 0xd9b63a, { p: [0, 0.056, 0.1155], r: [-0.32, 0, 0], s: [1, 1.15, 1] }));
      else list.push(part(new THREE.CircleGeometry(0.02, 16), 0xf3efe4, { p: [0, 0.056, 0.1155], r: [-0.32, 0, 0], s: [1.5, 0.8, 1] }));
      return list;
    });
  }
  if (kind === 'hardhat') return solid('hardhat', () => [
    part(dome(0.112, 0.112, 0.133), 0xf2c21c, { p: [0, 0.02, 0.002] }), part(lathe([[0.108, 0.02], [0.124, 0.014], [0.126, 0.01], [0.108, 0.012]]), 0xe8b512, { s: [1, 1, 1.16] }),
    part(peak(0.09, 0.045, 0.01, 0.128), 0xe8b512, { p: [0, 0.014, 0.002] }),
    ...[-0.026, 0, 0.026].map(x => part(new THREE.TorusGeometry(0.115, 0.0065, 6, 20, Math.PI), 0xffd23a, { p: [x, 0.02, 0.002], r: [0, Math.PI / 2, 0], s: [1.14, 0.98, 1] }))], plasticMat);
  // straw: a pinched crown and a brim that curls up at the sides
  return solid('straw', () => {
    const brim = new THREE.RingGeometry(0.095, 0.21, 40, 5).rotateX(-Math.PI / 2), P = brim.attributes.position;
    for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), k = (Math.hypot(x, z) - 0.095) / 0.115; P.setY(i, 0.028 + k * k * (0.05 * (x / 0.21) ** 2 - 0.022 * (z / 0.21) ** 2)); P.setZ(i, z * 1.12); }
    brim.computeVertexNormals();
    return [part(brim, 0xd8b76c), part(lathe([[0.1, 0.02], [0.099, 0.08], [0.09, 0.118], [0.06, 0.128], [0.0, 0.116]]), 0xd8b76c, { s: [1, 1, 1.16] }), part(cylG(1.012, 1.03, 0.026, 28, true), 0x5e2f1a, { p: [0, 0.044, 0], s: [0.1, 1, 0.116] })];
  });
}

// A full-face helmet: one deformed sphere (crown, chin bar) whose map paints shell, stripes, the
// rubber lip and the dark visor; the visor shines, the shell is lacquered.
export function helmetMesh(color = 0xb3261e) {
  const geo = once('helmet', () => {
    const g = new THREE.SphereGeometry(1, 56, 40), P = g.attributes.position, uv = g.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const front = Math.max(0, v.z), side = Math.abs(v.x);
      let x = v.x * 0.128, y = v.y * 0.142, z = v.z * 0.155;
      if (v.y < 0) { // below the brow: the chin bar juts forward, the neck opening is cut flat
        y = Math.max(y * 1.12, -0.128); x *= 1 - 0.16 * v.y * v.y; z += front * front * 0.03 * Math.min(1, -v.y * 2.2);
      }
      const el = Math.asin(v.y), az = Math.atan2(v.x, v.z);
      const inVisor = Math.abs(az) < 1.12 && el > -0.32 && el < 0.4;
      if (inVisor) { const e = Math.min((1.12 - Math.abs(az)) * 6, (el + 0.32) * 9, (0.4 - el) * 9, 1); x *= 1 - 0.035 * e; z *= 1 - 0.035 * e; }
      P.setXYZ(i, x, y, z - side * 0);
      uv.setXY(i, az / (Math.PI * 2) + 0.5, el / Math.PI + 0.5);
    }
    // the wrap seam sits at the back: the sphere's own first and last columns are at -x, so
    // triangles crossing the back get their u brought to one side
    const h = g.toNonIndexed(), u = h.attributes.uv, n = new THREE.Vector3();
    for (let i = 0; i < u.count; i += 3) { const a = [0, 1, 2].map(k => u.getX(i + k)); if (Math.max(...a) - Math.min(...a) > 0.5) for (let k = 0; k < 3; k++) if (a[k] < 0.5) u.setX(i + k, a[k] + 1); }
    g.computeVertexNormals();
    // normals from the shared surface
    const map = new Map(), H = h.attributes.position, key = i => `${H.getX(i).toFixed(4)},${H.getY(i).toFixed(4)},${H.getZ(i).toFixed(4)}`;
    h.computeVertexNormals();
    for (let i = 0; i < H.count; i++) { const k = key(i); if (!map.has(k)) map.set(k, new THREE.Vector3()); map.get(k).add(n.fromBufferAttribute(h.attributes.normal, i)); }
    for (let i = 0; i < H.count; i++) { n.copy(map.get(key(i))).normalize(); h.attributes.normal.setXYZ(i, n.x, n.y, n.z); }
    return h;
  });
  const mat = once('helmet' + color, () => {
    const make = (shell, draw) => { const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = shell; x.fillRect(0, 0, 512, 256); draw(x); const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; return t; };
    const X = az => (az / (Math.PI * 2) + 0.5) * 512, Y = el => (0.5 - el / Math.PI) * 256;
    const visor = (x, grow, fill) => { x.fillStyle = fill; x.beginPath(); x.roundRect(X(-1.12 - grow), Y(0.4 + grow), X(1.12 + grow) - X(-1.12 - grow), Y(-0.32 - grow) - Y(0.4 + grow), 14); x.fill(); };
    const c = new THREE.Color(color), light = c.getHSL({}).l > 0.6;
    const map = make('#' + c.getHexString(), x => {
      const stripe = light ? '#b3261e' : '#f1efe8';
      x.fillStyle = stripe; x.fillRect(X(-0.16), 0, X(0.16) - X(-0.16), Y(0.5)); x.fillRect(0, 0, X(-3.0), 128); x.fillRect(X(3.0), 0, 512, 128);
      for (const s of [-1, 1]) { x.beginPath(); x.moveTo(X(s * 1.3), Y(0.2)); x.lineTo(X(s * 2.7), Y(0.32)); x.lineTo(X(s * 2.7), Y(0.12)); x.lineTo(X(s * 1.3), Y(0.02)); x.fill(); }
      visor(x, 0.055, '#0b0b0c'); visor(x, 0, '#14181d');
      x.fillStyle = '#111'; for (const a of [-0.34, 0.08]) x.fillRect(X(a), Y(-0.55), 21, 7); // chin vents
      x.fillRect(0, Y(-0.98), 512, 60); // neck roll
      x.fillStyle = '#c9ccd0'; for (const a of [-1.24, 1.24]) { x.beginPath(); x.arc(X(a), Y(0.05), 5, 0, 7); x.fill(); } // hinges
    });
    map.colorSpace = THREE.SRGBColorSpace;
    const rough = make('rgb(0,70,0)', x => { visor(x, 0.055, 'rgb(0,200,0)'); visor(x, 0, 'rgb(0,18,0)'); x.fillStyle = 'rgb(0,220,0)'; x.fillRect(0, Y(-0.98), 512, 60); });
    return new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.set(0, 0.01, 0.012);
  m.castShadow = true;
  return m;
}

const labels = new Map();
function label(key, w, h, draw) {
  if (!labels.has(key)) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; labels.set(key, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, transparent: false })); }
  return labels.get(key);
}
const FONT = '"Bebas Neue", Impact, sans-serif';

// The styrofoam cooler on a shoulder strap, worn at the left hip: scuffed foam, a lid with a lip,
// hand-painted lettering and brown tape round the corners.
export function coolerBox() {
  const g = new THREE.Group();
  const w = 0.34, h = 0.26, d = 0.24;
  g.add(solid('cooler', () => [
    part(boxG(d, h, w), 0xeceae2), part(boxG(d + 0.02, 0.045, w + 0.02), 0xf7f5ee, { p: [0, h / 2 + 0.02, 0] }), part(boxG(d - 0.04, 0.012, w - 0.04), 0xdfddd4, { p: [0, h / 2 + 0.046, 0] }),
    ...[-1, 1].map(s => part(boxG(d + 0.005, h, 0.035), 0xa98455, { p: [0, 0, s * w * 0.36] })),
    // bottles sticking out through the lid
    ...[[-0.04, -0.08], [0.04, 0.0], [-0.03, 0.09]].flatMap(([x, z]) => [part(cylG(0.026, 0.03, 0.07, 10), 0x9fd0ea, { p: [x, h / 2 + 0.075, z] }), part(cylG(0.014, 0.014, 0.02, 8), 0x1f5fb8, { p: [x, h / 2 + 0.118, z] })]),
    // the strap: up across the chest, over the right shoulder and down the back
    part(tube([[-0.06, 0.12, 0.13], [-0.17, 0.27, 0.125], [-0.3, 0.44, 0.09], [-0.41, 0.56, 0.01], [-0.42, 0.575, -0.06], [-0.34, 0.48, -0.17], [-0.2, 0.3, -0.21], [-0.06, 0.12, -0.18]], 0.011, 32), 0x1f4f9c, { s: [1, 1, 1] }),
  ]));
  const face = new THREE.Mesh(once('coolerFace', () => mergeGeometries([new THREE.PlaneGeometry(w * 0.94, h * 0.9), new THREE.PlaneGeometry(d * 0.96, h * 0.8).rotateY(-Math.PI / 2).translate(-w / 2 - 0.0, 0, -d / 2)])), label('cooler', 256, 180, x => {
    x.fillStyle = '#eceae2'; x.fillRect(0, 0, 256, 180); x.textAlign = 'center';
    x.fillStyle = '#c8281f'; x.font = `bold 66px ${FONT}`; x.fillText('ÁGUA', 128, 66); x.fillStyle = '#1f5fb8'; x.fillText('GELADA', 128, 122);
    x.fillStyle = '#1a1a1a'; x.font = `bold 34px ${FONT}`; x.fillText('3 POR R$ 5', 128, 162);
    x.fillStyle = 'rgba(90,70,40,0.13)'; for (let i = 0; i < 60; i++) x.fillRect(Math.random() * 256, Math.random() * 180, 2 + Math.random() * 12, 2);
  }));
  face.position.x = d / 2 + 0.003; face.rotation.y = Math.PI / 2;
  g.add(face);
  return g;
}

export function waterBottle(color = 0xa9d8ef) {
  const beer = color !== 0xa9d8ef;
  return solid('bottle' + color, () => (beer
    ? [part(lathe([[0, 0], [0.034, 0.002], [0.036, 0.13], [0.03, 0.165], [0.014, 0.205], [0.013, 0.26], [0, 0.26]], 14), color), part(cylG(0.0368, 0.0368, 0.06, 14, true), 0xf1d9a0, { p: [0, 0.075, 0] })]
    : [part(lathe([[0, 0], [0.03, 0.002], [0.033, 0.02], [0.03, 0.05], [0.033, 0.08], [0.032, 0.15], [0.013, 0.185], [0.013, 0.195]], 14), color), part(cylG(0.0336, 0.0336, 0.045, 14, true), 0x2f7fd0, { p: [0, 0.105, 0] }), part(cylG(0.016, 0.016, 0.02, 10), 0x1f5fb8, { p: [0, 0.2, 0] })]), plasticMat);
}

// A clear sack of cassava biscuit packs held up by its knot.
export function biscuitBag() {
  return solid('biscuits', () => {
    const list = [part(cylG(0.012, 0.03, 0.08, 8), 0xe9edf0, { p: [0, 0.31, 0] })];
    for (let y = 0; y < 3; y++) for (let k = 0; k < 5; k++) {
      const a = k / 5 * 6.283 + y * 0.6, r = [0.1, 0.12, 0.075][y], red = (k + y) % 2;
      const at = { p: [Math.cos(a) * r, -0.02 + y * 0.115, Math.sin(a) * r], r: [0.12 * Math.sin(a), -a, 0.12] };
      const puff = new THREE.SphereGeometry(1, 10, 8).scale(0.038, 0.066, 0.062);
      list.push(part(puff, red ? 0xc93227 : 0x2d8a4a, at), part(new THREE.SphereGeometry(1, 10, 6).scale(0.0395, 0.028, 0.0635), 0xf5efdc, at));
    }
    return list;
  }, plasticMat);
}

// Phone chargers on a hand-lettered board.
export function chargerBoard() {
  const g = new THREE.Group();
  g.add(solid('chargers', () => {
    const list = [part(boxG(0.36, 0.44, 0.012), 0xb98d58, { p: [0, 0.3, 0] }), part(cylG(0.012, 0.012, 0.34, 8), 0x7a5a38, { p: [0, 0.0, 0] })];
    [0xf4f4f4, 0x222222, 0xe43f6f, 0x2f6fb5, 0xf4f4f4, 0xf2b134].forEach((c, i) => {
      const x = -0.15 + i * 0.06, k = 0.12 + (i % 3) * 0.025;
      list.push(part(tube([[x, 0.22, 0.014], [x + 0.02, 0.22 - k * 0.6, 0.02], [x, 0.22 - k, 0.02], [x - 0.018, 0.22 - k * 0.6, 0.02], [x, 0.21, 0.016]], 0.0035, 14), c), part(boxG(0.022, 0.034, 0.018), c, { p: [x, 0.235, 0.016] }));
    });
    return list;
  }));
  const face = new THREE.Mesh(once('chargerFace', () => mergeGeometries([new THREE.PlaneGeometry(0.34, 0.22).translate(0, 0, 0.008), new THREE.PlaneGeometry(0.34, 0.22).translate(0, 0, 0.008).rotateY(Math.PI)])), label('charger', 256, 166, x => {
    x.fillStyle = '#c49a64'; x.fillRect(0, 0, 256, 166); x.fillStyle = 'rgba(90,60,30,0.22)'; for (let y = 3; y < 166; y += 8) x.fillRect(0, y, 256, 2);
    x.textAlign = 'center'; x.fillStyle = '#161616'; x.font = `bold 52px ${FONT}`; x.fillText('CARREGADOR', 128, 62); x.fillStyle = '#c81d25'; x.font = `bold 84px ${FONT}`; x.fillText('R$ 10', 128, 142);
  }));
  face.position.set(0, 0.4, 0); // lettered on both sides: sellers walk both ways
  g.add(face);
  return g;
}

// The white plastic chair found outside every bar in the country.
export function plasticChair() {
  return solid('chair', () => {
    const w = 0.25, list = [part(boxG(0.48, 0.025, 0.46), 0xf1f1ec, { p: [0, 0.43, 0] })];
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) list.push(part(cylG(0.028, 0.02, 0.44, 8), 0xe9e9e4, { p: [x * w * 0.92, 0.215, z * 0.22], r: [-z * 0.1, 0, x * -0.08] }));
    for (let i = -2; i <= 2; i++) list.push(part(boxG(0.055, 0.42, 0.018), 0xf1f1ec, { p: [i * 0.085, 0.68, -0.25 - 0.0], r: [-0.16, 0, 0] }));
    list.push(part(boxG(0.5, 0.07, 0.022), 0xf1f1ec, { p: [0, 0.9, -0.285], r: [-0.16, 0, 0] }));
    for (const s of [-1, 1]) list.push(part(boxG(0.05, 0.022, 0.46), 0xf1f1ec, { p: [s * w, 0.65, -0.01] }), part(cylG(0.02, 0.02, 0.22, 8), 0xe9e9e4, { p: [s * w, 0.54, 0.2] }));
    return list;
  }, plasticMat);
}

// The flagger's pole, its foot on the ground when held at chest height, with the round sign on top.
export function stopPaddle() {
  const group = new THREE.Group();
  group.add(solid('pole', () => [part(cylG(0.016, 0.016, 2.0, 8), 0xe9e6de, { p: [0, -0.2, 0] }), ...[-0.9, -0.5, 0.3].map(y => part(cylG(0.0168, 0.0168, 0.16, 8), 0xd8541f, { p: [0, y, 0] }))]));
  const disc = new THREE.Mesh(once('disc', () => new THREE.CylinderGeometry(0.25, 0.25, 0.02, 28)), once('discMat', () => new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.55 })).clone());
  disc.rotation.x = Math.PI / 2; disc.position.y = 0.98; disc.castShadow = true;
  group.add(disc);
  return { group, disc };
}

export function trafficBaton() {
  const g = new THREE.Group();
  g.add(solid('grip', () => [part(cylG(0.018, 0.02, 0.14, 12), 0x141414), part(cylG(0.027, 0.02, 0.02, 12), 0x141414, { p: [0, 0.075, 0] })]));
  const t = new THREE.Mesh(once('baton', () => lathe([[0.024, 0.085], [0.025, 0.4], [0.018, 0.425], [0, 0.43]], 14)), once('batonMat', () => new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff4a00, emissiveIntensity: 1.1, roughness: 0.35 })));
  g.add(t);
  return g;
}
