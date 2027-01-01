// Avenida Brasil at night: unbroken building fronts with shops at street level, a sidewalk of
// black and white waves, footbridges, green road signs, and a skyline with the lights of the hills.
// Every building is made of 4 m x 3 m cells from one painted atlas (five kinds of wall, shops,
// neon), with a second atlas for what glows; a stretch of the avenue is a single mesh. The light
// of the street lamps on the walls is baked per vertex: only a handful of lamps can be real.
import * as THREE from 'three';
import { mulberry32, vnoise } from './terrain.js';
import { KERB, WALK, FACADE, avenueLamps, planAvenue } from './avenuePlan.js';

// ---- atlas ----
const CW = 256, CH = 192, AW = 2048, AH = 1536, SHOP = 960, STRIP = 1472;
const SHOPS = [
  ['PADARIA', '#b3261e', '#ffe9b0'], ['FARMÁCIA', '#0d7a3e', '#ffffff'], ['BAR DO ZÉ', '#c98a12', '#2a1503'], ['LAN HOUSE', '#2a3fa8', '#9ff3ff'],
  ['AÇOUGUE', '#a3141c', '#ffffff'], ['PASTELARIA', '#e0b400', '#8c1010'], ['1,99', '#d31f7a', '#fff34a'], ['BARBEARIA', '#1c2740', '#ff5a4a'],
];
const NEON = [['HOTEL', '#ff4a6e'], ['BAR', '#ffb52e'], ['24 H', '#54e07a'], ['PIZZA', '#ff7a3c'], ['XEROX', '#66c8ff'], ['CHAVES', '#ffe14a']];
let sheet = null;

function paintAtlas(quality) {
  if (sheet) return sheet;
  const k = quality.surfaceMaps ? 1 : 0.5, make = s => { const c = document.createElement('canvas'); c.width = AW * s; c.height = AH * s; const x = c.getContext('2d'); x.scale(s, s); return x; };
  const a = make(k), e = make(k * 0.5), r = mulberry32(909);
  e.fillStyle = '#000'; e.fillRect(0, 0, AW, AH);
  const both = (x, y, w, h, day, glow) => { a.fillStyle = day; a.fillRect(x, y, w, h); if (glow) { e.fillStyle = glow; e.fillRect(x, y, w, h); } };
  const grime = (x, y, w, h, n) => {
    for (let i = 0; i < n; i++) { a.fillStyle = `rgba(28,22,16,${0.04 + r() * 0.09})`; a.fillRect(x + r() * w * 0.96, y + r() * h * 0.3, 2 + r() * 9, h * (0.3 + r() * 0.6)); }
    for (let i = 0; i < n * 30; i++) { const v = r() < 0.5 ? 0 : 255; a.fillStyle = `rgba(${v},${v},${v},0.05)`; a.fillRect(x + r() * w, y + r() * h, 2, 2); }
  };
  // the angular tags of the city's walls
  const pixo = (x, y, w, h) => {
    a.strokeStyle = 'rgba(12,12,16,0.85)'; a.lineWidth = 4;
    for (let i = 0, n = 4 + Math.floor(r() * 4); i < n; i++) {
      let px = x + 14 + (i / n) * (w - 34), py = y + h * (0.35 + r() * 0.4);
      a.beginPath(); a.moveTo(px, py);
      for (let j = 0; j < 4; j++) { px += (r() - 0.35) * 18; py = y + h * (0.25 + r() * 0.6); a.lineTo(px, py); }
      a.stroke();
    }
  };
  const WARM = ['#ffc77a', '#ffd9a0', '#ffb45e'], COOL = ['#cfe6ff', '#b9f0e6'];
  const window_ = (x, y, w, h, lit, bars = false) => {
    both(x - 5, y - 5, w + 10, h + 10, '#8d8a84');
    const glow = lit ? (r() < 0.7 ? WARM[Math.floor(r() * 3)] : r() < 0.6 ? COOL[Math.floor(r() * 2)] : '#7f9cff') : null;
    both(x, y, w, h, glow || ['#1c232c', '#232b33', '#171c22'][Math.floor(r() * 3)], glow);
    if (lit) { // curtain, somebody at the window, the ceiling lamp
      if (r() < 0.6) { const cw = w * (0.2 + r() * 0.3); a.fillStyle = 'rgba(120,70,40,0.55)'; e.fillStyle = 'rgba(40,20,10,0.6)'; for (const c of [a, e]) c.fillRect(r() < 0.5 ? x : x + w - cw, y, cw, h); }
      if (r() < 0.22) for (const c of [a, e]) { c.fillStyle = '#140d0a'; c.beginPath(); c.arc(x + w * 0.5, y + h * 0.52, h * 0.13, 0, 7); c.fill(); c.fillRect(x + w * 0.5 - h * 0.2, y + h * 0.65, h * 0.4, h * 0.35); }
    } else { a.fillStyle = 'rgba(150,175,200,0.16)'; a.beginPath(); a.moveTo(x, y + h); a.lineTo(x + w * 0.6, y); a.lineTo(x + w * 0.85, y); a.lineTo(x + w * 0.25, y + h); a.fill(); }
    for (const c of [a, e]) { c.fillStyle = c === a ? '#74736e' : '#000'; c.fillRect(x + w / 2 - 2, y, 4, h); if (bars) for (let b = x + 8; b < x + w; b += 12) c.fillRect(b, y, 2, h); }
    a.fillStyle = 'rgba(0,0,0,0.35)'; a.fillRect(x, y, w, 6);
    a.fillStyle = '#b5b0a6'; a.fillRect(x - 8, y + h + 5, w + 16, 6);
  };
  const ac = (x, y) => { both(x, y, 44, 30, '#cfccc2'); a.fillStyle = '#5b5b58'; a.fillRect(x + 4, y + 5, 26, 20); a.fillStyle = 'rgba(40,30,20,0.35)'; a.fillRect(x + 12, y + 30, 5, 50); };

  for (let s = 0; s < 5; s++) for (let v = 0; v < 8; v++) {
    const x = v * CW, y = s * CH, lit = () => r() < 0.42, blind = v > 5; // 6: a tagged wall, 7: a clean one
    a.save(); a.beginPath(); a.rect(x, y, CW, CH); a.clip();
    if (s === 0) { // small glazed tiles
      both(x, y, CW, CH, '#c9bda4');
      for (let i = 0; i < 32; i++) for (let j = 0; j < 24; j++) { const t = 178 + r() * 40; a.fillStyle = `rgb(${t},${t * 0.94},${t * 0.8})`; a.fillRect(x + i * 8, y + j * 8, 7, 7); }
      if (!blind) { window_(x + 26, y + 48, 84, 84, lit()); window_(x + 150, y + 48, 84, 84, lit()); if (v % 3 === 0) ac(x + 46, y + 146); if (v % 4 === 1) ac(x + 172, y + 146); }
    } else if (s === 1) { // office block, ribbon windows
      both(x, y, CW, CH, '#9a9b98');
      if (!blind) { const on = lit(); for (let i = 0; i < 4; i++) window_(x + 8 + i * 62, y + 56, 54, 92, on ? r() < 0.8 : r() < 0.12); }
      a.fillStyle = 'rgba(255,255,255,0.14)'; a.fillRect(x, y + 20, CW, 5);
    } else if (s === 2) { // bare brick of a house still growing
      both(x, y, CW, CH, '#8f8478');
      for (let j = 0; j < 12; j++) for (let i = -1; i < 7; i++) { const t = r(); a.fillStyle = `rgb(${150 + t * 45},${78 + t * 26},${48 + t * 16})`; a.fillRect(x + i * 40 + (j % 2) * 20, y + 16 + j * 15, 37, 12); }
      both(x, y, CW, 15, '#8a867e'); both(x, y, 14, CH, '#8a867e');
      if (!blind) { window_(x + 40, y + 62, 62, 70, lit(), v % 2 === 0); if (v % 2) window_(x + 158, y + 62, 62, 70, lit()); else { both(x + 156, y + 48, 62, CH - 48, '#4a5f78'); } if (v % 3 === 1) { a.strokeStyle = '#ddd'; a.beginPath(); a.moveTo(x + 20, y + 146); a.lineTo(x + 240, y + 150); a.stroke(); for (let i = 0; i < 6; i++) { a.fillStyle = ['#d33', '#fff', '#2a6', '#36c', '#fc3', '#e6a'][i]; a.fillRect(x + 30 + i * 34, y + 147, 22, 26 + r() * 12); } } }
    } else if (s === 3) { // painted plaster with balcony doors
      both(x, y, CW, CH, '#d8d0c2');
      if (!blind) { window_(x + 82, y + 38, 92, 146, lit()); for (const c of [a, e]) { c.fillStyle = c === a ? '#26282a' : '#000'; c.fillRect(x + 50, y + 118, 156, 5); for (let i = 0; i <= 156; i += 12) c.fillRect(x + 50 + i, y + 118, 3, 74); } }
    } else { // concrete frame and grilles
      both(x, y, CW, CH, '#a8b4ad'); both(x, y, 18, CH, '#7f8984'); both(x, y, CW, 20, '#7f8984');
      if (!blind) { window_(x + 40, y + 50, 78, 80, lit(), true); window_(x + 148, y + 50, 78, 80, lit(), v % 2 > 0); if (v % 3 === 2) ac(x + 60, y + 144); }
    }
    grime(x, y, CW, CH, 9);
    if (v === 6) pixo(x, y, CW, CH);
    a.restore();
  }

  // street level: eight shops open late, eight closed fronts
  for (let v = 0; v < 8; v++) {
    const [name, bg, fg] = SHOPS[v], x = v * CW, y = SHOP;
    both(x, y, CW, 256, '#6f6a62');
    both(x + 6, y + 10, CW - 12, 52, bg, bg);
    for (const c of [a, e]) { c.fillStyle = fg; c.font = '900 34px "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name, x + CW / 2, y + 38, CW - 28); }
    const inside = ['#ffdf9e', '#e9f6ff', '#ffc268', '#8fa8ff', '#ffe9e4', '#ffd98a', '#fff6d8', '#fff0d0'][v];
    both(x + 12, y + 74, CW - 24, 182, inside, inside);
    // shelves, counter and customers against the light
    for (const c of [a, e]) {
      for (let j = 0; j < 3; j++) { c.fillStyle = 'rgba(60,35,20,0.7)'; c.fillRect(x + 16, y + 112 + j * 34, CW - 32, 4); for (let i = 0; i < 22; i++) { c.fillStyle = `hsla(${r() * 360},70%,${28 + r() * 25}%,0.85)`; c.fillRect(x + 18 + i * 10, y + 112 + j * 34 - 8 - r() * 14, 7, 20 * r() + 6); } }
      c.fillStyle = '#4a3020'; c.fillRect(x + 12, y + 212, CW * 0.55, 44);
      for (let i = 0; i < 2; i++) { const px = x + 60 + i * 110 + r() * 26; c.fillStyle = '#120c0a'; c.beginPath(); c.arc(px, y + 142, 13, 0, 7); c.fill(); c.fillRect(px - 19, y + 156, 38, 100); }
      c.fillStyle = c === a ? '#3b3a38' : '#000'; c.fillRect(x + 6, y + 66, CW - 12, 9); c.fillRect(x + 4, y + 66, 9, 190); c.fillRect(x + CW - 13, y + 66, 9, 190);
    }
    const y2 = SHOP + 256; // rolling shutters, a wall, a garage, a church hall
    both(x, y2, CW, 256, ['#8c8577', '#77716a', '#93806b', '#6d7672'][v % 4]);
    if (v === 5) {
      both(x + 8, y2 + 14, CW - 16, 46, '#e9e6dc', '#4a4a44'); for (const c of [a, e]) { c.fillStyle = '#23318c'; c.font = '900 24px Arial, sans-serif'; c.fillText('IGREJA DO ASFALTO', x + CW / 2, y2 + 38, CW - 30); }
    } else if (v % 3 !== 2) {
      a.fillStyle = ['#b9b3a4', '#39536e', '#a34a32', '#d1c8ae'][(v * 3) % 4]; a.fillRect(x + 8, y2 + 14, CW - 16, 46);
      a.fillStyle = 'rgba(20,20,20,0.8)'; a.font = '700 24px Arial, sans-serif'; a.fillText(['ALUGA-SE', 'BORRACHARIA', '', 'PASSA-SE O PONTO', 'MÓVEIS USADOS', '', 'ELETRÔNICA'][v] || '', x + CW / 2, y2 + 38, CW - 30);
    }
    const metal = ['#7c8286', '#4f6b58', '#8a5a40', '#5d6b86'][Math.floor(r() * 4)];
    both(x + 14, y2 + 72, CW - 28, 184, metal);
    for (let j = y2 + 72; j < y2 + 256; j += 9) { a.fillStyle = 'rgba(0,0,0,0.3)'; a.fillRect(x + 14, j, CW - 28, 2); a.fillStyle = 'rgba(255,255,255,0.12)'; a.fillRect(x + 14, j + 3, CW - 28, 2); }
    pixo(x + 10, y2 + 80, CW - 20, 160);
    grime(x, y, CW, 60, 5); grime(x, y2, CW, 256, 12);
  }
  // plain white for coloured parts, then the neon boards
  both(0, STRIP, 128, 64, '#ffffff');
  NEON.forEach(([t, c0], i) => {
    const x = 128 + i * 192;
    both(x, STRIP, 192, 64, '#15161a');
    for (const c of [a, e]) { c.strokeStyle = c0; c.lineWidth = 4; c.strokeRect(x + 7, STRIP + 7, 178, 50); c.fillStyle = c0; c.font = '900 36px Arial, sans-serif'; c.fillText(t, x + 96, STRIP + 34, 160); }
  });
  const tex = c => { const t = new THREE.CanvasTexture(c.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  return (sheet = { map: tex(a), glow: tex(e) });
}

// [u0, v0, u1, v1] of an atlas rectangle, a hair inside its edges
const cell = (x, y, w, h) => [(x + 2) / AW, 1 - (y + h - 2) / AH, (x + w - 2) / AW, 1 - (y + 2) / AH];
const PLAIN = cell(40, STRIP + 20, 30, 20);
const wall = (style, v) => cell(v * CW, style * CH, CW, CH);
const shop = v => cell((v % 8) * CW, SHOP + (v > 7 ? 256 : 0), CW, 256);
const neon = i => cell(128 + i * 192, STRIP, 192, 64);

let material = null;
function cityMaterial(quality) {
  if (material) return material;
  const { map, glow } = paintAtlas(quality);
  material = new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0.85, vertexColors: true, roughness: 0.9 });
  // `wash`: lamp light on this point of the wall
  material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 wash; varying vec3 vWash;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWash = wash;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWash;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vWash;');
  };
  material.customProgramCacheKey = () => 'avenue';
  return material;
}

// ---- geometry collector ----
class Batch {
  constructor(lampAt) { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.wash = []; this.idx = []; this.lampAt = lampAt; }
  // four corners as seen from the front: bottom left, bottom right, top right, top left
  quad(p, uv, color, lit = 1) {
    const b = this.pos.length / 3, [p0, p1, , p3] = p;
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = p3[0] - p0[0], by = p3[1] - p0[1], bz = p3[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const t = [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]];
    p.forEach((q, i) => {
      this.pos.push(...q); this.nrm.push(nx, ny, nz); this.uv.push(...t[i]); this.col.push(color.r, color.g, color.b);
      this.wash.push(...this.lampAt(q, nx, ny, nz, lit));
    });
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  // an upright box from its floor plan (4 corners, counter-clockwise from above) and two heights
  // `lift`: how much higher each of the four corners stands, for a beam that slopes
  prism(c, y0, y1, color, uv = PLAIN, lift = [0, 0, 0, 0]) {
    const lo = i => [c[i][0], y0 + lift[i], c[i][1]], hi = i => [c[i][0], y1 + lift[i], c[i][1]];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad([lo(i), lo(j), hi(j), hi(i)], uv, color); }
    this.quad([hi(0), hi(1), hi(2), hi(3)], uv, color);
    this.quad([lo(3), lo(2), lo(1), lo(0)], uv, color);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    f('position', this.pos, 3); f('normal', this.nrm, 3); f('uv', this.uv, 2); f('color', this.col, 3); f('wash', this.wash, 3);
    g.setIndex(this.idx);
    return g;
  }
}

const TINTS = [[0xffffff, 0xe8d9b8, 0xcfd8dc, 0xd9b8a0], [0xffffff, 0xc9d3da, 0xd8cdbb], [0xffffff, 0xf0dccb], [0xf2c14e, 0x8fc6c0, 0xe79a86, 0xf3ead6, 0xa8bfe0, 0xc8d8a0], [0xffffff, 0xd9e6d2, 0xe6d3c0]];

export function buildAvenue(terrain, quality, night) {
  const plan = planAvenue(terrain), meshes = [], mat = cityMaterial(quality), fine = quality.shadows > 1;
  const SODIUM = [1.0, 0.56, 0.22], LED = [0.72, 0.85, 1.0];
  const lamps = avenueLamps(terrain).map(l => ({ x: terrain.xAt(l.side * 4.4, l.z), y: terrain.base(l.z) + 7.4, z: l.z, c: l.led ? LED : SODIUM }));
  const lampAt = (p, nx, ny, nz, lit) => {
    const out = [0.012, 0.014, 0.024]; // the glow of the city itself
    if (!night) return [0, 0, 0];
    for (let i = Math.max(0, Math.floor((p[2] - 20) / 26) - 2); i < lamps.length && lamps[i].z < p[2] + 60; i++) {
      const l = lamps[i], dx = l.x - p[0], dy = l.y - p[1], dz = l.z - p[2], d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1;
      const face = Math.max(0, (nx * dx + ny * dy + nz * dz) / d) * 0.75 + 0.25;
      const k = lit * face * (dy < 0 ? Math.exp(dy * 0.28) : 1) * 34 / (d2 + 55); // the hoods keep the light down
      for (let j = 0; j < 3; j++) out[j] += l.c[j] * k;
    }
    return out;
  };
  const SPAN = fine ? 150 : 300, batches = new Map(), c = new THREE.Color(), white = new THREE.Color(1, 1, 1);
  const batch = z => { const k = Math.floor(z / SPAN); if (!batches.has(k)) batches.set(k, new Batch(lampAt)); return batches.get(k); };
  const recent = { '-1': [], 1: [] }, roofs = [], pools = { pos: [], col: [], idx: [] };

  for (const b of [...plan.blocks, ...plan.back]) {
    const r = mulberry32(b.seed), B = batch((b.z0 + b.z1) / 2), s = b.side, lit = b.back ? 0.12 : 1;
    const P = (u, z) => [terrain.xAt(s * u, z), z];
    // left and right as seen from the road
    const zl = s > 0 ? b.z0 : b.z1, zr = s > 0 ? b.z1 : b.z0;
    const fl = P(b.u, zl), fr = P(b.u, zr), bl = P(b.u + b.depth, zl), br = P(b.u + b.depth, zr);
    const y0 = Math.max(terrain.heightLocal(s * FACADE, b.z0), terrain.heightLocal(s * FACADE, b.z1)) + 0.03;
    const shopH = 4, H = shopH + b.floors * 3, bays = Math.round((b.z1 - b.z0) / 4), tint = c.set(TINTS[b.style][Math.floor(r() * TINTS[b.style].length)]).clone();
    if (b.back) tint.multiplyScalar(0.8);
    const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    const out = [fr[1] - fl[1], fl[0] - fr[0]], ol = Math.hypot(...out); // towards the road
    const n = [out[0] / ol, out[1] / ol]; if (n[0] * s > 0) { n[0] *= -1; n[1] *= -1; }
    const off = (p, d) => [p[0] + n[0] * d, p[1] + n[1] * d];
    const face = (p, q, ya, yb, uv, col, k = lit) => B.quad([[p[0], ya, p[1]], [q[0], ya, q[1]], [q[0], yb, q[1]], [p[0], yb, p[1]]], uv, col, k);
    // a ledge or slab across the front: distance out, height, thickness
    const ledge = (t0, t1, d, y, h, col) => { const p = lerp(fl, fr, t0), q = lerp(fl, fr, t1); B.prism([off(p, d), off(q, d), q, p], y, y + h, col); };
    const grey = new THREE.Color(0x8b8780), pale = tint.clone().multiplyScalar(0.85);

    face(fl, fr, y0 - 1.2, y0, PLAIN, new THREE.Color(0x4a4743));
    for (let i = 0; i < bays; i++) {
      const p = lerp(fl, fr, i / bays), q = lerp(fl, fr, (i + 1) / bays);
      if (!b.back) {
        // never one of the last few shops of this side again
        const seen = recent[s]; let v;
        do v = r() < 0.5 ? Math.floor(r() * 8) : 8 + Math.floor(r() * 8); while (seen.includes(v));
        seen.push(v); if (seen.length > 5) seen.shift();
        face(p, q, y0, y0 + shopH, shop(v), white);
        const t0 = (i + 0.04) / bays, t1 = (i + 0.96) / bays;
        if (v < 8) {
          // light spilling out on the sidewalk
          const k = pools.pos.length / 3, tone = new THREE.Color(['#ffb765', '#a8c8ff', '#ffa94a', '#6f86ff', '#ffb0a0', '#ffc060', '#ffe0a0', '#ffc890'][v]).multiplyScalar(0.34);
          for (const [pt, d, on] of [[p, 0, 1], [q, 0, 1], [q, 3.6, 0], [p, 3.6, 0]]) { const o = off(pt, d); pools.pos.push(o[0], y0 + 0.03, o[1]); pools.col.push(tone.r * on, tone.g * on, tone.b * on); }
          pools.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
          if (r() < 0.45) { // canvas awning
            const a0 = lerp(fl, fr, t0), a1 = lerp(fl, fr, t1), col = new THREE.Color([0xa3241c, 0x1d6b46, 0xd9a21c, 0x24508c][Math.floor(r() * 4)]);
            const A = off(a0, 1.5), Z = off(a1, 1.5), hi = y0 + 2.98, lo = y0 + 2.5;
            B.quad([[A[0], lo, A[1]], [Z[0], lo, Z[1]], [a1[0], hi, a1[1]], [a0[0], hi, a0[1]]], PLAIN, col);
            B.quad([[a0[0], hi - 0.02, a0[1]], [a1[0], hi - 0.02, a1[1]], [Z[0], lo, Z[1]], [A[0], lo, A[1]]], PLAIN, col.clone().multiplyScalar(1.3));
            B.quad([[A[0], lo - 0.22, A[1]], [Z[0], lo - 0.22, Z[1]], [Z[0], lo, Z[1]], [A[0], lo, A[1]]], PLAIN, col);
          } else ledge(t0, t1, 0.18, y0 + 3.05, 0.86, new THREE.Color(0x3a3835)), face(off(lerp(fl, fr, t0), 0.19), off(lerp(fl, fr, t1), 0.19), y0 + 3.05, y0 + 3.91, cell((v % 8) * CW + 6, SHOP + 10, CW - 12, 52), white);
          if (r() < 0.3) { // neon board across the sidewalk, read by whoever drives up
            const o0 = off(p, 0.2), o1 = off(p, 2.0), i2 = neon(Math.floor(r() * 6)), ya = y0 + 4.2, yb = y0 + 4.8, left = o0[0] > o1[0] ? o0 : o1, right = left === o0 ? o1 : o0;
            B.quad([[left[0], ya, left[1] - 0.05], [right[0], ya, right[1] - 0.05], [right[0], yb, right[1] - 0.05], [left[0], yb, left[1] - 0.05]], i2, white);
            B.quad([[right[0], ya, right[1] + 0.05], [left[0], ya, left[1] + 0.05], [left[0], yb, left[1] + 0.05], [right[0], yb, right[1] + 0.05]], i2, white);
          }
        }
      } else face(p, q, y0, y0 + shopH, wall(b.style, 7), tint);
      for (let f = 0; f < b.floors; f++) {
        const ya = y0 + shopH + f * 3;
        face(p, q, ya, ya + 3, wall(b.style, r() < 0.05 ? 6 : Math.floor(r() * 6)), tint);
        if (!b.back && b.style === 3) ledge((i + 0.18) / bays, (i + 0.82) / bays, 0.75, ya - 0.06, 0.12, pale);
        else if (!b.back && r() < 0.16) ledge((i + 0.24) / bays, (i + 0.4) / bays, 0.42, ya + 0.35, 0.42, new THREE.Color(0xc9c6bc)); // air conditioner
      }
    }
    // storey bands, roof edge, side walls, roof
    if (!b.back) { ledge(0, 1, 0.22, y0 + shopH - 0.08, 0.16, grey); if (b.style !== 3 && fine) for (let f = 1; f < b.floors; f++) ledge(0, 1, 0.09, y0 + shopH + f * 3 - 0.06, 0.12, pale); }
    const top = y0 + H;
    ledge(0, 1, 0.25, top - 0.1, b.style === 2 ? 0.2 : 0.75, b.style === 2 ? grey : pale);
    for (const [p, q] of [[bl, fl], [fr, br]]) for (let f = 0; f * 3 < H; f++) for (let k = 0; k < 2; k++) {
      const u0 = lerp(p, q, k / 2), u1 = lerp(p, q, (k + 1) / 2);
      face(u0, u1, y0 + f * 3 - (f ? 0 : 1), Math.min(top, y0 + f * 3 + 3), wall(b.style, f > 1 && r() < 0.1 ? 1 : f === 1 && r() < 0.4 ? 6 : 7), tint, lit * 0.6);
    }
    B.quad([[fl[0], top, fl[1]], [fr[0], top, fr[1]], [br[0], top, br[1]], [bl[0], top, bl[1]]], PLAIN, new THREE.Color(0x4b4a48));
    // what grows on roofs: blue water tanks, a lift house, an unfinished floor waiting for money
    const at = (t, d) => { const p = lerp(fl, fr, t), q = lerp(bl, br, t); return lerp(p, q, d); };
    const boxAt = (t, d, w, h, col, y = top) => { const o = at(t, d); B.prism([[o[0] - w, o[1] + w], [o[0] + w, o[1] + w], [o[0] + w, o[1] - w], [o[0] - w, o[1] - w]], y, y + h, col); };
    if (b.floors < 5) for (let i = 0, k = 1 + Math.floor(r() * 2); i < k; i++) boxAt(0.2 + r() * 0.6, 0.12 + r() * 0.3, 0.65, 1.2, new THREE.Color(0x2566b4), top + 0.5);
    else boxAt(0.5, 0.4, 2, 2.6, pale);
    if (b.style === 2 && r() < 0.7) for (const t of [0.06, 0.5, 0.94]) boxAt(t, 0.04, 0.13, 1.6, grey);
    if (!b.back && b.floors === 2 && bays >= 3) roofs.push({ side: s, z: (b.z0 + b.z1) / 2, y: top });
  }

  // ---- footbridges ----
  const steel = new THREE.Color(0x2f6fa8), slab = new THREE.Color(0x8f8b84);
  for (const z of plan.bridges) {
    const B = batch(z), y = terrain.base(z) + 6.1, h = terrain.heading(z), fx = Math.sin(h), fz = Math.cos(h);
    const Q = (u, along) => { return [terrain.xAt(u, z) + fx * along, z + fz * along]; };
    const beam = (u0, u1, a0, a1, y0, y1, col) => B.prism([Q(u0, a1), Q(u1, a1), Q(u1, a0), Q(u0, a0)], y0, y1, col);
    beam(-FACADE, FACADE, -1.3, 1.3, y, y + 0.35, slab);
    for (const a of [-1.3, 1.22]) {
      beam(-FACADE, FACADE, a, a + 0.08, y + 1.4, y + 1.5, steel);
      beam(-FACADE, FACADE, a, a + 0.08, y + 0.35, y + 0.75, steel);
      for (let u = -FACADE + 0.4; u < FACADE; u += 1.3) beam(u, u + 0.07, a, a + 0.08, y + 0.35, y + 2.6, steel);
    }
    beam(-FACADE, FACADE, -1.45, 1.45, y + 2.6, y + 2.7, new THREE.Color(0x5d7f94));
    for (const s of [-1, 1]) {
      beam(s * 12.2 - 0.35, s * 12.2 + 0.35, -0.6, 0.6, y - 6.6, y, slab);
      // the stairs, coming down along the sidewalk
      // one solid flight: each step reaches down to the next, between two sloping steel sides
      for (let i = 0; i < 12; i++) { const a0 = 1.3 + i * 0.62, top = y - (i + 1) * 0.5 + 0.4; beam(s * 12.2 - 0.8, s * 12.2 + 0.8, a0, a0 + 0.68, top - 0.62, top, slab); }
      const A0 = 1.3, A1 = 1.3 + 12 * 0.62, fall = -6;
      for (const e of [-0.86, 0.8]) {
        const u = s * 12.2 + e, slope = (y0, y1) => B.prism([Q(u, A1), Q(u + 0.06, A1), Q(u + 0.06, A0), Q(u, A0)], y + y0, y + y1, steel, PLAIN, [fall, fall, 0, 0]);
        slope(-0.3, 0.45); slope(1.18, 1.28); slope(0.8, 0.85);
        for (let i = 0; i <= 12; i += 2) { const a = Math.min(A0 + i * 0.62, A1 - 0.07), at = y + fall * (a - A0) / (A1 - A0); beam(u, u + 0.06, a, a + 0.07, at + 0.35, at + 1.2, steel); }
      }
      beam(s * 12.2 - 0.3, s * 12.2 + 0.3, 5.2, 5.6, y - 6.6, y - 3.4, slab);
    }
  }
  for (const B of batches.values()) { const m = new THREE.Mesh(B.geometry(), mat); m.receiveShadow = true; meshes.push(m); }

  meshes.push(...sidewalks(terrain, lampAt, quality));
  // the pools of the lamps on the asphalt, where no real light reaches
  const across = [-7, -4.4, -2, 0, 2, 4.4, 7];
  for (let z = terrain.start - 38, i = 0; z < terrain.end + 48; z += 2, i++) across.forEach((u, j) => {
    const x = terrain.xAt(u, z), y = terrain.base(z) + 0.06 * (1 - (u / 7) ** 2), l = lampAt([x, y, z], 0, 1, 0, 1), p = pools.pos.length / 3;
    pools.pos.push(x, y + 0.035, z); pools.col.push(l[0] * 0.13, l[1] * 0.13, l[2] * 0.13);
    if (i && j) pools.idx.push(p - 8, p - 1, p - 7, p - 7, p - 1, p);
  });
  if (pools.pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pools.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(pools.col, 3)); g.setIndex(pools.idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.renderOrder = 2;
    if (night) meshes.push(m);
  }
  return { meshes, roofs, plan };
}

// ---- sidewalk ----
// Portuguese paving: the black and white waves of the city's promenades, laid by hand, worn, with
// stones missing where somebody dug for a pipe.
function wavePaving() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), r = mulberry32(55);
  x.fillStyle = '#4d4943'; x.fillRect(0, 0, S, S);
  const n = 64, q = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const w = (i / n + 0.16 * Math.sin((j / n) * Math.PI * 2)) * 2, dark = w - Math.floor(w) < 0.5, gone = vnoise(i * 0.13 + 3, j * 0.13) > 0.72;
    if (gone && r() < 0.8) continue;
    const t = (dark ? 58 : 142) + r() * (dark ? 26 : 34);
    x.fillStyle = `rgb(${t},${t * 0.97},${t * 0.91})`;
    x.fillRect(i * q + 0.6 + r(), j * q + 0.6 + r(), q - 1.8, q - 1.8);
  }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(35,28,20,${0.05 + r() * 0.12})`; x.beginPath(); x.arc(r() * S, r() * S, 6 + r() * 34, 0, 7); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

function sidewalks(terrain, lampAt, quality) {
  const pave = new THREE.MeshStandardMaterial({ map: wavePaving(), vertexColors: true, roughness: 0.82 });
  pave.onBeforeCompile = material.onBeforeCompile;
  pave.customProgramCacheKey = () => 'avenue-paving';
  const rows = [[KERB, -0.12, 0.42], [KERB + 0.01, 0.17, 1.15], [KERB + 0.17, 0.18, 1.15], [KERB + 0.18, 0.17, 1], [9, 0.18, 1], [WALK + 0.6, 0.18, 0.95], [FACADE + 0.4, 0.18, 0.7], [44, 0.14, 0.25]];
  const out = [], dz = quality.shadows > 1 ? 2 : 4, nR = rows.length;
  for (const s of [-1, 1]) for (let from = terrain.start - 40; from < terrain.end + 50; from += 300) {
    const to = Math.min(from + 300, terrain.end + 50), n = Math.round((to - from) / dz), pos = [], uv = [], col = [], wash = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const z = from + ((to - from) * i) / n, L = terrain.arc(z);
      rows.forEach(([u, h, tone], j) => {
        const x = terrain.xAt(s * u, z), y = j < 1 ? terrain.heightLocal(s * KERB, z) + h : terrain.base(z) + h;
        pos.push(x, y, z); uv.push(u / 2.3, L / 2.3); col.push(tone, tone, tone); wash.push(...lampAt([x, y, z], 0, 1, 0, 1));
        if (i < n && j < nR - 1) { const p = i * nR + j, q = p + nR; idx.push(...(s > 0 ? [p, q, p + 1, p + 1, q, q + 1] : [p, p + 1, q, p + 1, q + 1, q])); }
      });
    }
    const g = new THREE.BufferGeometry(), f = (k, a, m) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, m));
    f('position', pos, 3); f('uv', uv, 2); f('color', col, 3); f('wash', wash, 3);
    g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, pave); m.receiveShadow = true; out.push(m);
  }
  return out;
}

// ---- horizon ----
// Hills covered in houses up to where the rock gets too steep, and blocks of the centre in front:
// silhouettes with their windows as points of light. They travel with the player like the sky.
export function cityHorizon(theme, far, night) {
  const g = new THREE.Group(), R = (far + 80) * 0.86, k = far / 520, r = mulberry32(77);
  const sky = new THREE.Color(theme.fog), dots = { pos: [], col: [], idx: [] }, c = new THREE.Color();
  const dot = (a, y, rad, size, hex, bright) => {
    const b = dots.pos.length / 3, w = size / rad;
    c.set(hex).multiplyScalar(bright);
    for (const [da, dy] of [[-w, -size], [w, -size], [w, size], [-w, size]]) { dots.pos.push(Math.cos(a + da) * rad, y + dy, Math.sin(a + da) * rad); dots.col.push(c.r, c.g, c.b); }
    dots.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const ring = (rad, N, height, color, order) => {
    const pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      pos.push(x, -30, z, x, height(a, i), z);
      if (i < N) { const p = i * 2; idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; m.renderOrder = order; g.add(m);
  };
  const hill = a => k * (30 + 34 * Math.max(0, vnoise(Math.cos(a) * 2.6 + 4, Math.sin(a) * 2.6)) + 22 * vnoise(Math.cos(a) * 5 + 9, Math.sin(a) * 5) + 3 * vnoise(Math.cos(a) * 22, Math.sin(a) * 22));
  ring(R, 260, hill, sky.clone().multiplyScalar(0.55), -4);
  for (let i = 0; i < 2600; i++) {
    const a = r() * 6.283, dense = vnoise(Math.cos(a) * 6 + 2, Math.sin(a) * 6 + 7);
    if (dense < -0.15) continue;
    const y = hill(a) * r() ** 1.3 * (0.5 + 0.35 * dense);
    dot(a, y + 2, R * 0.995, k * (0.28 + r() * 0.3), r() < 0.8 ? 0xffb765 : 0xdfeaff, 0.35 + r() * 0.75);
  }
  const N = 210, H = Array.from({ length: N + 1 }, (_, i) => k * (8 + 26 * r() * r() * (0.6 + 0.6 * Math.max(0, vnoise(i * 0.09, 3)))));
  const pos = [], idx = [], R2 = R * 0.9;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * 6.2832, a1 = ((i + 0.93) / N) * 6.2832, b = pos.length / 3;
    for (const [a, y] of [[a0, -30], [a1, -30], [a1, H[i]], [a0, H[i]]]) pos.push(Math.cos(a) * R2, y, Math.sin(a) * R2);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    for (let y = 3 * k; y < H[i] - k; y += 2.3 * k) for (let j = 0; j < 5; j++) if (r() < 0.3) dot(a0 + (a1 - a0) * (0.14 + j * 0.18), y, R2 * 0.995, k * 0.42, r() < 0.65 ? 0xffc983 : 0xd4e6ff, 0.3 + r() * 0.6);
    if (H[i] > 24 * k) dot((a0 + a1) / 2, H[i] + k, R2 * 0.99, k * 0.5, 0xff2a1a, 1.3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: sky.clone().multiplyScalar(0.38), side: THREE.DoubleSide, fog: false })); m.frustumCulled = false; m.renderOrder = -3; g.add(m);
  if (night) {
    const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.Float32BufferAttribute(dots.pos, 3)); d.setAttribute('color', new THREE.Float32BufferAttribute(dots.col, 3)); d.setIndex(dots.idx);
    const l = new THREE.Mesh(d, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })); l.frustumCulled = false; l.renderOrder = -2; g.add(l);
  }
  return g;
}
