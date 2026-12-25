// The clothes people wear: which garments tailor.js cuts for each outfit, and what is printed on
// them. Geometry is cut once per body and cut list, textures are drawn once per outfit.
import * as THREE from 'three';
import { weld, cutGarment, visibleSkin, merge, ROWS, SPAN } from './tailor.js';

// --- cuts (heights and lengths as fractions of body height) ---
const TEE = { hem: 0.495, sleeve: 0.215, neck: 0.856, slope: 0.35, ease: 0.009, flare: 0.014, cuff: 0.007, sleeveFit: 1.14, bunch: 0.0015 };
const TANK = { ...TEE, sleeve: undefined, strap: 0.92, neck: 0.846, slope: 0.5, cuff: 0, sleeveFit: 1 };
const SHIRT = { ...TEE, collar: 0.013, neck: 0.858, slope: 0.45 };
const UNIFORM = { ...SHIRT, hem: 0.545, tuck: true, ease: 0.006, flare: 0 };
const LONG = { ...SHIRT, sleeve: 0.395, sleeveFit: 1.18, bunch: 0.0025 };
const JACKET = { hem: 0.5, sleeve: 0.398, neck: 0.86, slope: 0.4, ease: 0.012, flare: 0.001, cuff: 0.002, sleeveFit: 1.22, collar: 0.017, bunch: 0.003, relax: 14 };
const VEST = { row: 'vest', hem: 0.56, strap: 0.84, neck: 0.838, slope: 0.32, ease: 0.019, flare: 0, cuff: 0, relax: 16 };
// under a shirt worn loose the waistband stops out of sight, below the hem's overlap
const TROUSERS = { kind: 'trousers', waist: 0.555, hem: 0.035, ease: 0.007, belt: 0.002, minR: 0.047, flare: 0.004, bunch: 0.0025 };
const SHORTS = { kind: 'trousers', waist: 0.555, hem: 0.3, ease: 0.008, flare: 0.014, bunch: 0.001 };
const SHOES = { kind: 'shoes', top: 0.066, ease: 0.006, relax: 14 };
const GLOVES = { kind: 'gloves', ease: 0.003, relax: 1 };
const BOOTS = { ...SHOES, top: 0.12, ease: 0.008 };

// --- drawing helpers: x is u (0..1, front 0.25, back 0.75), h is height on the body ---
const W = 512, HT = 1024;
const yOf = (row, h) => { const [a, b] = ROWS[row], [s, e] = SPAN[row]; return HT * (b + (a - b) * (h - s) / (e - s)); };
class Cloth {
  constructor() {
    this.canvas = document.createElement('canvas'); this.canvas.width = W; this.canvas.height = HT;
    this.g = this.canvas.getContext('2d');
  }
  fill(row, color) { const [a, b] = ROWS[row]; this.g.fillStyle = color; this.g.fillRect(0, a * HT, W, (b - a) * HT); return this; }
  // a band around the garment between two heights (or sleeve distances)
  band(row, h0, h1, color, u0 = 0, u1 = 1) { const [a, b] = ROWS[row], y0 = Math.max(a * HT, yOf(row, Math.max(h0, h1))), y1 = Math.min(b * HT, yOf(row, Math.min(h0, h1))); this.g.fillStyle = color; this.g.fillRect(u0 * W, y0, (u1 - u0) * W, y1 - y0); return this; }
  collar(color, row = 'torso') { return this.band(row, 0.885, 0.9, color); }
  text(row, s, u, h, size, color, font = '"Bebas Neue", Impact, sans-serif', wide = 1) {
    const g = this.g; g.save(); g.translate(u * W, yOf(row, h)); g.scale(wide, 1); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${size}px ${font}`; g.fillText(s, 0, 0); g.restore(); return this;
  }
  line(row, pts, color, width = 1.5) { const g = this.g; g.strokeStyle = color; g.lineWidth = width; g.beginPath(); pts.forEach(([u, h], i) => g[i ? 'lineTo' : 'moveTo'](u * W, yOf(row, h))); g.stroke(); return this; }
  // buttons down the front, a placket line either side
  buttons(color = 'rgba(255,255,255,0.75)', to = 0.5) {
    this.line('torso', [[0.265, 0.86], [0.265, to]], 'rgba(0,0,0,0.35)').line('torso', [[0.235, 0.86], [0.235, to]], 'rgba(0,0,0,0.2)');
    for (let h = 0.83; h > to; h -= 0.045) { this.g.fillStyle = color; this.g.beginPath(); this.g.arc(0.25 * W, yOf('torso', h), 2.2, 0, 7); this.g.fill(); }
    return this;
  }
  pocket(row, u, h, w = 0.075, d = 0.055, color = 'rgba(0,0,0,0.35)') { const g = this.g, y = yOf(row, h), y1 = yOf(row, h - d); g.strokeStyle = color; g.lineWidth = 1.5; g.strokeRect((u - w / 2) * W, y, w * W, y1 - y); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect((u - w / 2) * W, y, w * W, (y1 - y) * 0.3); return this; }
  // reflective tape: silver between two thin dark edges
  tape(row, h, width = 0.018, u0 = 0, u1 = 1) { return this.band(row, h - width * 0.8, h + width * 0.8, '#e6e23a', u0, u1).band(row, h - width / 2, h + width / 2, '#d9dde0', u0, u1); }
  denim(color, wash = 'rgba(190,210,235,') {
    this.fill('legs', color);
    const g = this.g, [a, b] = ROWS.legs;
    for (let i = 0; i < 1400; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'; g.fillRect(Math.random() * W, a * HT + Math.random() * (b - a) * HT, 1, 3 + Math.random() * 9); }
    for (const h of [0.44, 0.33]) { const gr = g.createRadialGradient(0.25 * W, yOf('legs', h), 2, 0.25 * W, yOf('legs', h), 60); gr.addColorStop(0, wash + '0.28)'); gr.addColorStop(1, wash + '0)'); g.fillStyle = gr; g.fillRect(0, a * HT, W, (b - a) * HT); }
    return this.seams('rgba(214,160,84,0.6)');
  }
  // side seams, fly, pockets and a belt line
  seams(color = 'rgba(0,0,0,0.3)', belt = null) {
    this.line('legs', [[0.5, 0.57], [0.5, 0.03]], color).line('legs', [[0.36, 0.555], [0.48, 0.505]], color).line('legs', [[0, 0.55], [0, 0.5]], color);
    this.pocket('legs', 0.76, 0.525, 0.16, 0.055, color);
    if (belt) this.band('legs', 0.548, 0.6, belt);
    return this;
  }
  belt(color = '#1a1512', buckle = '#b9a36a') { this.band('legs', 0.55, 0.6, color); this.band('legs', 0.553, 0.57, buckle, 0, 0.05); return this; }
  shoes(color, sole = '#d8d4ca', lace = null) { this.fill('shoes', color); this.band('shoes', 0, 0.011, sole); if (lace) this.band('shoes', 0.028, 0.05, lace, 0.5, 0.68); return this; }
  flowers(row, colors, n = 46) {
    const g = this.g, [a, b] = ROWS[row];
    for (let i = 0; i < n; i++) {
      const x = Math.random() * W, y = a * HT + 8 + Math.random() * ((b - a) * HT - 16), r = 7 + Math.random() * 8;
      g.fillStyle = colors[i % colors.length];
      for (const dx of [-W, 0, W]) for (let k = 0; k < 5; k++) { const t = k / 5 * 6.283 + i; g.beginPath(); g.ellipse(x + dx + Math.cos(t) * r * 0.6, y + Math.sin(t) * r * 0.6, r * 0.55, r * 0.3, t, 0, 7); g.fill(); }
    }
    return this;
  }
}

const tee = (color, trim = color) => new Cloth().fill('torso', color).fill('sleeves', color).collar(trim).band('torso', 0.845, 0.9, trim).band('sleeves', 0.207, 0.42, trim);
const plain = (c, color) => c.fill('legs', color).seams();

// Team, party and shop shirts: invented prints, nobody's real brand.
export const OUTFITS = {
  police: {
    cut: [{ ...UNIFORM, loose: 0.4 }, VEST, { ...TROUSERS, waist: 0.572, bunch: 0.004, loose: 0.9, minR: 0.052 }, BOOTS],
    draw: () => tee('#25324d').collar('#1c2740').buttons('#c9b05a', 0.55)
      .text('sleeves', '★', 0.5, 0.15, 26, '#d9b63a')
      .fill('vest', '#15181d').band('vest', 0.735, 0.79, '#0d0f13', 0.12, 0.38).text('vest', 'POLÍCIA', 0.25, 0.762, 34, '#f2c531').text('vest', 'POLÍCIA', 0.75, 0.75, 46, '#f2c531', undefined, 1.15)
      .pocket('vest', 0.19, 0.69, 0.075, 0.07, '#33383f').pocket('vest', 0.285, 0.69, 0.055, 0.07, '#33383f').pocket('vest', 0.35, 0.69, 0.045, 0.07, '#33383f').band('vest', 0.655, 0.662, '#33383f', 0.4, 0.6)
      .fill('legs', '#1b253b').seams('rgba(255,255,255,0.1)').pocket('legs', 0.5, 0.4, 0.2, 0.08, 'rgba(255,255,255,0.12)').belt('#0c0c0d', '#8d8f92').shoes('#141414', '#0b0b0b', '#2a2a2a'),
  },
  worker: {
    cut: [{ ...LONG, hem: 0.545, tuck: true, flare: 0, loose: 0.3 }, { ...VEST, hem: 0.52, ease: 0.017 }, { ...TROUSERS, waist: 0.572, bunch: 0.004, minR: 0.052 }, BOOTS],
    draw: () => tee('#e8641b').collar('#c9530f').fill('sleeves', '#e8641b').tape('sleeves', 0.2).tape('sleeves', 0.32)
      .fill('vest', '#c6e52c').tape('vest', 0.6).tape('vest', 0.665).tape('vest', 0.7, 0.9, 0.14, 0.175).tape('vest', 0.7, 0.9, 0.325, 0.36).tape('vest', 0.7, 0.9, 0.64, 0.675).tape('vest', 0.7, 0.9, 0.825, 0.86)
      .line('vest', [[0.25, 0.85], [0.25, 0.5]], '#3a4210', 3).text('vest', 'OBRAS', 0.75, 0.755, 36, '#30380c', undefined, 1.2)
      .fill('legs', '#33475f').seams('rgba(0,0,0,0.35)').tape('legs', 0.2).shoes('#3a2a1c', '#15110d', '#6a5136'),
  },
  courier: {
    cut: [{ ...JACKET, loose: 0.6 }, { ...VEST, hem: 0.53, ease: 0.024 }, { ...TROUSERS, minR: 0.045 }, BOOTS, GLOVES],
    draw: () => new Cloth().fill('torso', '#191b1f').fill('sleeves', '#191b1f').collar('#101114').band('sleeves', 0.385, 0.42, '#0c0d0f').band('sleeves', 0.2, 0.235, '#b3261e').band('sleeves', 0.24, 0.246, '#d9dde0')
      .band('torso', 0.46, 0.512, '#0e0f12').fill('vest', '#e3e72b').tape('vest', 0.61).tape('vest', 0.7, 0.9, 0.15, 0.185).tape('vest', 0.7, 0.9, 0.315, 0.35).tape('vest', 0.675)
      .text('vest', 'MOTOBOY', 0.75, 0.755, 34, '#1c1d10', undefined, 1.35).line('vest', [[0.25, 0.85], [0.25, 0.5]], '#2c2d14', 3)
      .denim('#2c3d5c').belt().shoes('#1b1b1c', '#0d0d0d', '#333'),
  },
  biker: {
    cut: [JACKET, { ...TROUSERS, minR: 0.045 }, BOOTS, GLOVES],
    draw: () => new Cloth().fill('torso', '#17191d').fill('sleeves', '#17191d').collar('#0f1012')
      .band('torso', 0.735, 0.762, '#2458b8').band('torso', 0.728, 0.732, '#d9dde0').band('torso', 0.766, 0.77, '#d9dde0').band('sleeves', 0.17, 0.2, '#2458b8').band('sleeves', 0.203, 0.207, '#d9dde0').band('sleeves', 0.385, 0.42, '#0c0d0f')
      .line('torso', [[0.25, 0.9], [0.25, 0.46]], '#8d9298', 2.5).pocket('torso', 0.17, 0.59, 0.07, 0.05, '#3b3f46').pocket('torso', 0.33, 0.59, 0.07, 0.05, '#3b3f46').band('torso', 0.46, 0.515, '#0e0f12').text('torso', 'ESTRADA', 0.75, 0.68, 30, '#d9dde0', undefined, 1.5)
      .denim('#22262e', 'rgba(150,160,175,').belt().shoes('#1b1b1c', '#0d0d0d', '#333'),
  },
  camisa10: {
    cut: [TEE, SHORTS, SHOES],
    draw: () => tee('#f4c918', '#127a3e').text('torso', '10', 0.75, 0.7, 84, '#127a3e').text('torso', '10', 0.25, 0.7, 34, '#127a3e').text('torso', 'BRASA', 0.75, 0.795, 24, '#127a3e')
      .fill('legs', '#1c46a0').seams('rgba(255,255,255,0.25)').band('legs', 0.29, 0.6, '#f2f2f2', 0.485, 0.515).shoes('#ececec', '#cfcac0', '#c33'),
  },
  regata: {
    cut: [TANK, SHORTS, SHOES],
    draw: () => new Cloth().fill('torso', '#e9e6dd').fill('sleeves', '#e9e6dd').collar('#d8d4c8').text('torso', 'GELADINHA', 0.25, 0.71, 30, '#c0392b').text('torso', 'A Nº 1 DA PRAIA', 0.25, 0.675, 13, '#1f5fb8')
      .fill('legs', '#16697a').flowers('legs', ['#f2b134', '#ef6f6c', '#f7f0de']).shoes('#2e4a7a', '#e2ded4', '#fff'),
  },
  polo: {
    cut: [SHIRT, { ...TROUSERS, minR: 0.045 }, SHOES],
    draw: () => { const c = tee('#b5352f').collar('#e9e4d8'); for (let h = 0.5; h < 0.83; h += 0.05) c.band('torso', h, h + 0.022, '#efe9dc'); for (let x = 0.1; x < 0.2; x += 0.05) c.band('sleeves', x, x + 0.022, '#efe9dc'); return c.line('torso', [[0.25, 0.86], [0.25, 0.79]], '#6b1c18', 2).denim('#3c5478').shoes('#4b3423', '#d8c9ae', '#2c1e14'); },
  },
  floral: {
    cut: [SHIRT, SHORTS, SHOES],
    draw: () => tee('#1f8a83').collar('#176b66').flowers('torso', ['#f7d154', '#f5f1e6', '#e8574c'], 60).flowers('sleeves', ['#f7d154', '#f5f1e6', '#e8574c'], 40).buttons('#f5f1e6').fill('legs', '#c8b48c').seams().shoes('#7a5230', '#cdb890', '#5a3a20'),
  },
  boteco: {
    cut: [{ ...SHIRT, hem: 0.475 }, { ...TROUSERS, minR: 0.047 }, SHOES],
    draw: () => { const c = tee('#c9d3d9').collar('#b9c4cb'); for (let u = 0.01; u < 1; u += 0.04) c.band('torso', 0.46, 0.885, 'rgba(60,90,130,0.55)', u, u + 0.008).band('sleeves', 0.06, 0.42, 'rgba(60,90,130,0.55)', u, u + 0.008); return c.buttons('#fff').pocket('torso', 0.34, 0.74).fill('legs', '#6d5a41').seams().belt('#2a1b12').shoes('#33241a', '#1c140e'); },
  },
  abada: {
    cut: [TANK, SHORTS, SHOES],
    draw: () => new Cloth().fill('torso', '#d81e78').fill('sleeves', '#d81e78').band('torso', 0.46, 0.6, '#ff8a1f').band('torso', 0.595, 0.615, '#ffe14a').collar('#ffe14a').text('torso', 'BLOCO', 0.25, 0.73, 40, '#fff').text('torso', 'DO BURACO', 0.25, 0.68, 24, '#ffe14a').text('torso', 'BLOCO DO BURACO', 0.75, 0.72, 30, '#fff')
      .fill('legs', '#2a2f7c').seams('rgba(255,255,255,0.2)').shoes('#f2f2f2', '#dcd8cf', '#22b8c9'),
  },
  camiseta: {
    cut: [TEE, SHORTS, SHOES],
    draw: () => tee('#2d6e9e').text('torso', 'ESTIVE NO', 0.25, 0.745, 20, '#fff').text('torso', 'BURACO', 0.25, 0.705, 38, '#ffd84a').text('torso', 'E LEMBREI DE VOCÊ', 0.25, 0.67, 12, '#fff').fill('legs', '#4b5638').seams().shoes('#d94f2b', '#efeae0', '#fff'),
  },
  verao: {
    cut: [TANK, { ...SHORTS, hem: 0.4, flare: 0.02 }, SHOES],
    draw: () => new Cloth().fill('torso', '#f2e6c9').fill('sleeves', '#f2e6c9').flowers('torso', ['#e8574c', '#e98f2d', '#3f8f5b'], 70).collar('#e8574c').denim('#5b7fa8').shoes('#f0ece2', '#d8d4ca', '#e8574c'),
  },
};
export const ROLE_OUTFITS = {
  police: ['police'], worker: ['worker'], seller: ['regata', 'camisa10', 'polo', 'camiseta'], drunk: ['boteco', 'floral', 'regata'],
  performer: ['abada', 'floral', 'camisa10'], reveler: ['abada', 'camisa10', 'verao'], picnic: ['camiseta', 'verao', 'floral', 'camisa10'], rider: ['courier', 'biker'], driver: ['polo', 'camiseta'],
};

// --- folds: one relief for every garment (same layout), as a normal map and as painted shading ---
let folds = null;
function foldMaps() {
  if (folds) return folds;
  const w = 256, h = 512, H = new Float32Array(w * h);
  const rnd = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y, per) => { const x0 = Math.floor(x), y0 = Math.floor(y), a = x - x0, b = y - y0, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), p = i => ((i % per) + per) % per; return (rnd(p(x0), y0) * (1 - u) + rnd(p(x0 + 1), y0) * u) * (1 - v) + (rnd(p(x0), y0 + 1) * (1 - u) + rnd(p(x0 + 1), y0 + 1) * u) * v; };
  const ridge = n => 1 - Math.abs(2 * n - 1); // creases
  for (let y = 0; y < h; y++) {
    const v = y / h, [row, [a, b]] = Object.entries(ROWS).find(([, [s, e]]) => v >= s && v < e) || ['shoes', ROWS.shoes];
    const [s0, s1] = SPAN[row], pos = s1 + (s0 - s1) * (v - a) / (b - a);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const warp = noise(u * 4, v * 26, 4) - 0.5;
      const along = ridge(noise(u * 12 + warp * 1.5, v * 22, 12)), across = ridge(noise(u * 4 + warp, v * 95 + Math.sin(u * 6.283 * 2) * 1.6, 4));
      let f = 0;
      if (row === 'torso' || row === 'vest') { const low = Math.max(0, 1 - Math.abs(pos - 0.56) / 0.08); f = along * 0.45 + across * (0.25 + 0.6 * low); if (row === 'vest') f *= 0.45; }
      else if (row === 'legs') { const knee = Math.max(0, 1 - Math.abs(pos - 0.29) / 0.07), ank = Math.max(0, 1 - pos / 0.14), hip = Math.max(0, 1 - Math.abs(pos - 0.5) / 0.05); f = along * 0.4 + across * (0.15 + 0.8 * Math.max(knee, ank, hip * 0.6)); }
      else if (row === 'sleeves') { const el = Math.max(0, 1 - Math.abs(pos - 0.26) / 0.07); f = along * 0.2 + across * (0.45 + 0.6 * el); }
      H[y * w + x] = f;
    }
  }
  const nc = document.createElement('canvas'), sc = document.createElement('canvas'); nc.width = sc.width = w; nc.height = sc.height = h;
  const ng = nc.getContext('2d'), sg = sc.getContext('2d'), ni = ng.createImageData(w, h), si = sg.createImageData(w, h);
  const at = (x, y) => H[Math.min(h - 1, Math.max(0, y)) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1);
    ni.data[i] = 127.5 - dx / l * 127.5; ni.data[i + 1] = 127.5 + dy / l * 127.5; ni.data[i + 2] = 127.5 + 127.5 / l; ni.data[i + 3] = 255;
    const mean = (at(x + 5, y) + at(x - 5, y) + at(x, y + 5) + at(x, y - 5)) / 4;
    const s = Math.min(255, Math.max(120, 232 + (at(x, y) - mean) * 150));
    si.data[i] = si.data[i + 1] = si.data[i + 2] = s; si.data[i + 3] = 255;
  }
  ng.putImageData(ni, 0, 0); sg.putImageData(si, 0, 0);
  const normal = new THREE.CanvasTexture(nc); normal.wrapS = THREE.RepeatWrapping;
  return (folds = { normal, shade: sc });
}

const materials = new Map();
function clothMaterial(name, night) {
  const key = name + night;
  if (materials.has(key)) return materials.get(key);
  const c = OUTFITS[name].draw(), f = foldMaps();
  c.g.globalCompositeOperation = 'multiply'; c.g.drawImage(f.shade, 0, 0, W, HT); c.g.globalCompositeOperation = 'source-over';
  const map = new THREE.CanvasTexture(c.canvas); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map, normalMap: f.normal, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  if (night) { m.emissive.setScalar(night); m.emissiveMap = map; }
  materials.set(key, m);
  return m;
}

// The welded, measured version of a body mesh (once per model).
function bodyOf(mesh) {
  const g = mesh.geometry;
  if (g.userData.tailored) return g.userData.tailored;
  g.computeBoundingBox();
  const bb = g.boundingBox, H = bb.max.y - bb.min.y, n = g.attributes.position.count;
  const pos = new Float32Array(n * 3), P = g.attributes.position, S = g.attributes.skinIndex, Wt = g.attributes.skinWeight, si = [], sw = [];
  const toUnit = (x, y, z) => [x / H, (y - bb.min.y) / H, z / H];
  for (let i = 0; i < n; i++) { pos.set(toUnit(P.getX(i), P.getY(i), P.getZ(i)), i * 3); for (let j = 0; j < 4; j++) { si.push(S.getComponent(i, j)); sw.push(Wt.getComponent(i, j)); } }
  const bone = name => mesh.skeleton.bones.findIndex(b => b.name === name);
  const joint = name => { const i = bone(name); const m = mesh.skeleton.boneInverses[i].clone().invert().premultiply(mesh.bindMatrixInverse).elements; return toUnit(m[12], m[13], m[14]); };
  const sh = joint('upperarm_l'), el = joint('lowerarm_l'), wr = joint('hand_l'), hip = joint('thigh_l'), kn = joint('calf_l');
  const index = Array.from(g.index.array);
  const body = weld(pos, si, sw, index, { shoulderX: sh[0], armY: sh[1], armZ: sh[2], elbowX: el[0], wristX: wr[0], hipX: hip[0], kneeY: kn[1], pelvis: bone('pelvis'), thighs: [bone('thigh_l'), bone('thigh_r')] });
  return (g.userData.tailored = { body, index, H, y0: bb.min.y, sets: new Map(), cuts: new Map() });
}

// One garment on one body, as a geometry in the mesh's own units (cut once, shared by outfits).
function garment(t, g) {
  const key = JSON.stringify(g);
  if (!t.cuts.has(key)) t.cuts.set(key, cutGarment(t.body, g));
  return t.cuts.get(key);
}
function outfitOn(mesh, name) {
  const t = bodyOf(mesh), cut = OUTFITS[name].cut, key = JSON.stringify(cut);
  let set = t.sets.get(key);
  if (!set) {
    const m = merge(cut.map(g => garment(t, g))), geo = new THREE.BufferGeometry();
    const p = new Float32Array(m.position);
    for (let i = 0; i < p.length; i += 3) { p[i] *= t.H; p[i + 1] = p[i + 1] * t.H + t.y0; p[i + 2] *= t.H; }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m.normal), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(m.uv), 2));
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(m.skinIndex), 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(m.skinWeight), 4));
    geo.setIndex(m.index);
    const skin = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(mesh.geometry.attributes)) skin.setAttribute(k, a);
    skin.setIndex(visibleSkin(t.body, t.index, cut));
    skin.userData.tailored = t;
    t.sets.set(key, set = { geo, skin });
  }
  return set;
}

// Dress a skinned body: adds one mesh with every garment and drops the skin under it.
export function wear(mesh, name, night = 0) {
  const set = outfitOn(mesh, name);
  mesh.geometry = set.skin;
  const cloth = new THREE.SkinnedMesh(set.geo, clothMaterial(name, night));
  cloth.position.copy(mesh.position); cloth.quaternion.copy(mesh.quaternion); cloth.scale.copy(mesh.scale);
  cloth.bind(mesh.skeleton, mesh.bindMatrix);
  mesh.parent.add(cloth);
  return cloth;
}

// Prepare outfits ahead of a race (people appear while driving, when a pause would be felt).
// `rest` gives the page a frame between pieces of work, `upload` sends a texture to the GPU.
export async function prepare(meshes, names, night, rest, upload) {
  for (const name of names) {
    for (const mesh of meshes) { outfitOn(mesh, name); await rest(); }
    const m = clothMaterial(name, night);
    upload(m.map); upload(m.normalMap);
    await rest();
  }
}
