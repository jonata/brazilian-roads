// The Cristo Redentor as it stands at night: pale soapstone lit by floodlights from below, its light
// and shade baked into the vertices (it is hundreds of metres away and takes no light from the
// scene). 38 m tall with its pedestal, arms open along x, facing -z, towards whoever drives up.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const WARM = new THREE.Color(0xfff0d0), COOL = new THREE.Color(0x8fa6cf);

// Brightness of a point: floods at the feet in front, falling off upwards, and hollows in the dark.
function light(n, y, hollow) {
  const k = Math.max(0, n.x * 0.25 + n.y * -0.35 - n.z * 0.9), sky = 0.5 + 0.5 * n.y;
  return (0.12 + 1.05 * k * (1.1 - 0.012 * y) + 0.1 * sky) * hollow * 0.72;
}

export function cristo() {
  const parts = [], n = new THREE.Vector3(), c = new THREE.Color();
  const add = (g, hollow = () => 1) => {
    g.computeVertexNormals();
    const p = g.attributes.position, N = g.attributes.normal, col = [];
    // every part is a closed lump: its normals point away from its middle
    g.computeBoundingBox(); const mid = g.boundingBox.getCenter(new THREE.Vector3()); let out = 0;
    for (let i = 0; i < p.count; i++) out += N.getX(i) * (p.getX(i) - mid.x) * 0.1 + N.getY(i) * (p.getY(i) - mid.y) * 0.1 + N.getZ(i) * (p.getZ(i) - mid.z);
    if (out < 0) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), k = light(n.fromBufferAttribute(N, i), y, hollow(p.getX(i), y, p.getZ(i)));
      c.copy(COOL).lerp(WARM, Math.min(1, k * 1.3)).multiplyScalar(k); col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.deleteAttribute('uv'); parts.push(g);
  };
  // a body along a line of sections [y or x, half width, half depth, folds], `n` corners round
  const shell = (sections, round, at) => {
    const pos = [], idx = [];
    sections.forEach((s, i) => { for (let j = 0; j <= round; j++) pos.push(...at(s, j / round * Math.PI * 2)); if (i) for (let j = 0; j < round; j++) { const a = (i - 1) * (round + 1) + j, b = a + round + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
    return g;
  };
  const fold = (a, y) => 0.5 + 0.5 * Math.cos(a * 11 + 0.5 * Math.sin(y * 0.3)); // deep straight pleats
  const robe = [[0, 4.3, 3.5, 1], [1.5, 4.1, 3.3, 1], [8, 3.6, 2.9, 1], [14, 3.3, 2.6, 0.9], [18, 3.1, 2.3, 0.6], [22, 3.3, 2.2, 0.35], [25, 3.6, 2.1, 0.2], [27, 3.2, 1.9, 0.1], [28.2, 1.9, 1.5, 0], [29, 1.1, 1.1, 0]];
  const fine = []; for (let i = 1; i < robe.length; i++) for (let k = 0; k < 3; k++) fine.push(robe[i - 1].map((v, j) => v + (robe[i][j] - v) * k / 3)); fine.push(robe.at(-1));
  add(shell(fine, 66, ([y, w, d, f], a) => { const r = 1 - 0.15 * f * (1 - fold(a, y)); return [Math.cos(a) * w * r, y, -Math.sin(a) * d * r]; }),
    (x, y, z) => { const a = Math.atan2(-z, x), f = Math.min(1, Math.max(0, (26 - y) / 12)); return (1 - 0.55 * f * (1 - fold(a, y))) * (y > 27.5 ? 0.6 : 1); });
  // the mantle crossing the chest from the left shoulder to the right hip
  const sash = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[2.6, 26.5, -1.5], [1.2, 23, -2.35], [-1, 19, -2.45], [-3, 15.5, -1.6]].map(p => new THREE.Vector3(...p))), 20, 0.5, 8); add(sash);
  // arms: wide sleeves that hang open below the wrists
  for (const s of [-1, 1]) {
    const arm = [[2, 2.2, 1.9, 0], [5, 1.75, 1.55, 0.6], [9, 1.65, 1.35, 1], [12, 1.9, 1.25, 1.5], [12.3, 1.2, 0.9, 1], [12.4, 0.62, 0.6, 0], [14, 0.55, 0.42, 0], [15, 0.7, 0.28, 0], [16.4, 0.5, 0.2, 0], [17, 0.06, 0.06, 0]];
    const long = []; for (let i = 1; i < arm.length; i++) for (let k = 0; k < 3; k++) long.push(arm[i - 1].map((v, j) => v + (arm[i][j] - v) * k / 3)); long.push(arm.at(-1));
    add(shell(long, 20, ([x, h, d, hang], a) => { const y = Math.sin(a) * h; return [s * x, 25.3 + y - (y < 0 ? hang * (-y / h) : 0) + 0.1 * Math.cos(x * 2.4) * hang, -Math.cos(a) * d * s]; }), (x, y) => (Math.abs(x) < 12.3 ? 0.78 + 0.22 * Math.cos(x * 4.2) : 1) * (Math.abs(x) < 3.6 ? 0.8 : 1));
  }
  // head bowed a little: hair to the shoulders, brow, nose, beard
  const head = new THREE.SphereGeometry(1, 30, 24), hp = head.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i), front = Math.max(0, -z), nose = Math.exp(-(x * x * 60 + (y + 0.05) ** 2 * 14)) * front * 0.24, beard = Math.exp(-(x * x * 5 + (y + 0.75) ** 2 * 10)) * front * 0.35;
    hp.setXYZ(i, x * 1.3, 31 + y * 1.95, z * 1.5 - nose * 1.5 - beard - 0.25);
  }
  add(head, (x, y, z) => { if (z > -0.55 || Math.abs(x) > 1.05 || y > 32.2) return 0.62 + 0.18 * Math.sin(y * 9); const e = Math.exp(-((Math.abs(x) - 0.48) ** 2 * 14 + (y - 31.25) ** 2 * 26)), m = Math.exp(-(x * x * 6 + (y - 29.95) ** 2 * 40)); return 1 - 0.75 * e - 0.45 * m; });
  add(new THREE.SphereGeometry(1, 20, 14).scale(1.75, 2.2, 1.25).translate(0, 30.3, 0.55), (x, y) => 0.5 + 0.2 * Math.sin(x * 8));
  for (const [w, h, y] of [[8.4, 6.6, -3.3], [9.4, 0.7, -0.35], [10.4, 1.4, -6.6]]) add(new THREE.BoxGeometry(w, h, w).toNonIndexed(), () => 0.7);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeGeometries(parts.map(p => (p.index ? p.toNonIndexed() : p))), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
  // the floodlights' glow in the damp air behind it
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgb(46,53,68)'); gr.addColorStop(0.35, 'rgb(17,20,28)'); gr.addColorStop(0.7, 'rgb(4,5,7)'); gr.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(74, 74), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }));
  halo.position.set(0, 20, 6); g.add(halo);
  return g;
}
