// Procedural canvas textures: tiny to download, consistent stylized look.
// Photo textures dropped in assets/textures/ (asphalt.jpg, dirt.jpg...) override these.
import * as THREE from 'three';

const cache = new Map();

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function speckle(ctx, w, h, n, colors, size = 2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    const s = Math.random() * size + 0.5;
    ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
}

function tex(c, repeat = true, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

// Road texture: u across the full road mesh (−7..7 m), v = 10 m per repeat.
export function roadTexture(opts = {}) {
  const key = 'road' + JSON.stringify(opts);
  if (cache.has(key)) return cache.get(key);
  const W = 512, H = 512;
  const [c, ctx] = canvas(W, H);
  const mpp = 14 / W; // meters per pixel across
  const x = m => (m + 7) / mpp;
  // shoulder dirt/grass edges
  ctx.fillStyle = '#7d6a4c';
  ctx.fillRect(0, 0, W, H);
  // asphalt
  const g = ctx.createLinearGradient(x(-6), 0, x(6), 0);
  g.addColorStop(0, '#3e3f42'); g.addColorStop(0.5, '#47484b'); g.addColorStop(1, '#3e3f42');
  ctx.fillStyle = g;
  ctx.fillRect(x(-6), 0, x(6) - x(-6), H);
  speckle(ctx, W, H, 9000, ['#2f3033', '#55565a', '#3a3b3e', '#5d5c58'], 2.2);
  // patches ("operação tapa-buraco")
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? '#2b2c2e' : '#505154';
    const px = x(-5 + Math.random() * 10), py = Math.random() * H;
    ctx.beginPath();
    ctx.ellipse(px, py, 10 + Math.random() * 30, 8 + Math.random() * 20, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  // cracks
  ctx.strokeStyle = 'rgba(20,20,20,0.7)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    let px = x(-5.5 + Math.random() * 11), py = Math.random() * H;
    ctx.beginPath(); ctx.moveTo(px, py);
    for (let k = 0; k < 6; k++) { px += (Math.random() - 0.5) * 30; py += (Math.random() - 0.3) * 24; ctx.lineTo(px, py); }
    ctx.stroke();
  }
  // markings: consistent lines and dashes, worn by fading paint (a smooth random walk of the paint
  // density along the road) rather than by missing pieces
  const worn = opts.worn ?? 0.35;
  const fade = () => { let a = 1; const out = []; for (let py = 0; py < H; py += 8) { a = Math.min(1, Math.max(0.25, a + (Math.random() - 0.5) * 0.35)); out.push(1 - worn + worn * a); } return out; };
  const paint = (cx, w, color, dash = null) => {
    const f = fade();
    for (let py = 0, i = 0; py < H; py += 8, i++) {
      if (dash && (py % dash[0]) >= dash[1]) continue;
      ctx.globalAlpha = f[i];
      ctx.fillStyle = color;
      ctx.fillRect(cx - w / 2, py, w, 8);
    }
    ctx.globalAlpha = 1;
  };
  for (const m of [-5.6, 5.6]) paint(x(m), 6, '#e8e6dc');
  paint(x(-0.12), 4, '#e8b923');
  paint(x(0.12), 4, '#e8b923', [128, 72]); // dashed: 1.4 m paint, 1.1 m gap
  // grime over the paint (tyres polish the asphalt, dust settles)
  speckle(ctx, W, H, 1400, ['rgba(40,40,40,0.5)', 'rgba(70,70,68,0.4)'], 2);
  // shoulder: gravel to grass
  speckle(ctx, x(-6), H, 2500, ['#6b5a3e', '#8e7b58', '#5a6b3a'], 3);
  ctx.save(); ctx.translate(x(6), 0);
  speckle(ctx, W - x(6), H, 2500, ['#6b5a3e', '#8e7b58', '#5a6b3a'], 3);
  ctx.restore();
  const t = tex(c);
  cache.set(key, t);
  return t;
}

export function groundTexture(hex = '#6ea84a', kind = 'grass') {
  const key = 'ground' + hex + kind;
  if (cache.has(key)) return cache.get(key);
  const [c, ctx] = canvas(256, 256);
  ctx.fillStyle = hex; ctx.fillRect(0, 0, 256, 256);
  const base = new THREE.Color(hex);
  const shades = [-0.08, -0.04, 0.04, 0.07].map(d => '#' + base.clone().offsetHSL(0, 0, d).getHexString());
  speckle(ctx, 256, 256, 6000, shades, kind === 'grass' ? 3 : 2);
  if (kind === 'grass') {
    ctx.strokeStyle = '#' + base.clone().offsetHSL(0.02, 0.05, 0.08).getHexString();
    for (let i = 0; i < 500; i++) {
      const px = Math.random() * 256, py = Math.random() * 256;
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + (Math.random() - 0.5) * 3, py - 4); ctx.stroke();
    }
  }
  const t = tex(c);
  cache.set(key, t);
  return t;
}

// Text panel for road signs and billboards.
export function signTexture(text, { bg = '#1f6b3a', fg = '#ffffff', border = '#ffffff', w = 512, h = 256, font = 'bold', icon = null } = {}) {
  const [c, ctx] = canvas(w, h);
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border; ctx.lineWidth = 10; ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const words = text.split(' ');
  // start big (readable at distance) and shrink only as far as the text needs to fit
  let size = Math.round(h * 0.42), lines;
  const maxW = w - 60 - (icon ? h * 0.6 : 0);
  do {
    ctx.font = `${font} ${size}px "Bebas Neue", Impact, "Arial Narrow", sans-serif`;
    lines = [];
    let line = '';
    for (const wd of words) {
      const test = line ? line + ' ' + wd : wd;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = wd; } else line = test;
    }
    lines.push(line);
    size -= 4;
  } while ((lines.length * size * 1.1 > h - 50 || lines.some(l => ctx.measureText(l).width > maxW)) && size > 16);
  const cx = icon ? w / 2 + h * 0.28 : w / 2;
  lines.forEach((l, i) => ctx.fillText(l, cx, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
  if (icon) {
    ctx.font = `${h * 0.5}px sans-serif`;
    ctx.fillText(icon, h * 0.42, h / 2 + 6);
  }
  return tex(c, false, 4);
}

// Warning diamond (yellow) with an emoji/pictogram.
export function warningTexture(icon, caption = '') {
  const key = 'warn' + icon + caption;
  if (cache.has(key)) return cache.get(key);
  const [c, ctx] = canvas(256, 256);
  ctx.translate(128, 128); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#111'; ctx.fillRect(-88, -88, 176, 176);
  ctx.fillStyle = '#f5c400'; ctx.fillRect(-80, -80, 160, 160);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '80px sans-serif'; ctx.fillText(icon, 128, caption ? 112 : 128);
  if (caption) { ctx.font = 'bold 26px Impact, sans-serif'; ctx.fillStyle = '#111'; ctx.fillText(caption, 128, 178); }
  const t = tex(c, false, 4);
  cache.set(key, t);
  return t;
}

export function smokeSprite() {
  if (cache.has('smoke')) return cache.get('smoke');
  const [c, ctx] = canvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  cache.set('smoke', t);
  return t;
}
