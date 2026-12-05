// Visual world for a route: road and terrain meshes, scenery, signs, start/finish arches.
import * as THREE from 'three';
import { sampleGrid, roadColumns, terrainColumns } from './groundPhysics.js';
import { roadTexture, signTexture } from '../gfx/textures.js';
import { scatter } from '../gfx/bake.js';
import { asphaltMaps, photoSet, wettable } from '../gfx/surfaces.js';
import * as P from './props.js';
import { naturalTree } from './trees.js';
import { ROAD_HALF, mulberry32 } from './terrain.js';

const BILLBOARDS = {
  pt: [
    'BORRACHARIA DO ZÉ 24h — A 200 m DE CADA BURACO',
    'ALINHAMENTO & BALANCEAMENTO: PROMOÇÃO 2 POR 1 BURACO',
    'MARTELINHO DE OURO — DESAMASSAMOS ATÉ SUA AUTOESTIMA',
    'VENDE-SE UNO COM ESCADA. NUNCA BATEU. NUNCA VAI BATER.',
    'AUTO PEÇAS AMORTECEDOR FELIZ — PARCELAMOS EM 48x',
    'GUINCHO DO TONHO: CHEGO ANTES DE VOCÊ CAIR',
    'PASTEL + CALDO DE CANA: O PIT STOP OFICIAL',
    'ACADEMIA DO BURACO — SEU CARRO FAZ ABDOMINAL',
  ],
  en: [
    "JOE'S TIRE SHOP 24h — 200 m FROM EVERY POTHOLE",
    'WHEEL ALIGNMENT: 2-FOR-1 POTHOLE SPECIAL',
    'GOLDEN HAMMER DENT REPAIR — WE FIX YOUR SELF-ESTEEM TOO',
    'FOR SALE: UNO WITH LADDER. NEVER CRASHED. NEVER WILL.',
    'HAPPY SHOCKS AUTO PARTS — 48 EASY INSTALLMENTS',
    "TONY'S TOW TRUCK: THERE BEFORE YOU FALL IN",
    'PASTEL + SUGARCANE JUICE: THE OFFICIAL PIT STOP',
    'POTHOLE GYM — YOUR CAR DOES CRUNCHES',
  ],
};

export function buildTrack(scene, terrain, route, quality, lang) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = mulberry32(route.length * 31 + 7);
  const theme = route.theme;

  // ---- road ----
  const asphalt = asphaltMaps();
  // scanned asphalt: relief and roughness tile every ~2 m, albedo grain is laid in world space
  const scan = photoSet('asphalt');
  const roadMat = wettable(new THREE.MeshStandardMaterial({ map: roadTexture(), vertexColors: true, roughness: 1, metalness: 0, normalMap: scan.normal, roughnessMap: scan.rough, normalScale: new THREE.Vector2(1, 1) }), { macro: 0.18, detail: quality.surfaceMaps ? scan : null });
  for (const t of [scan.normal, scan.rough]) t.repeat.set(6, 4.5);
  const cols = roadColumns(quality.roadStep);
  const dz = quality.roadDz;
  for (let z = terrain.start; z < terrain.end; z += 100) {
    const s = sampleGrid(terrain, z, Math.min(terrain.end, z + 100), dz, cols);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
    g.setIndex(new THREE.BufferAttribute(s.idx, 1));
    g.setAttribute('color', new THREE.BufferAttribute(roadColors(terrain, s, cols), 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, roadMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // ---- terrain ----
  // scanned ground tinted to the route's colour (color = ground / mean albedo of the scan)
  const ground = photoSet({ sertao: 'laterite', jungle: 'leaves' }[theme.roadside] || 'grass');
  // half hue shift, half brightness match, clamped: keeps the scan's own colour detail
  const g0 = new THREE.Color(theme.ground), a = ground.avg;
  const lum = c => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, k = lum(g0) / lum(a);
  const ch = (x, y) => THREE.MathUtils.clamp(0.5 * x / y + 0.5 * k, 0.45, 1.7);
  const tint = new THREE.Color(ch(g0.r, a.r), ch(g0.g, a.g), ch(g0.b, a.b));
  // Low quality keeps only the albedo: the extra lookups over the whole field cost weak GPUs most
  const maps = quality.surfaceMaps ? { normalMap: ground.normal, roughnessMap: ground.rough } : {};
  const terMat = wettable(new THREE.MeshStandardMaterial({ map: ground.map, ...maps, color: tint, roughness: 1 }), { puddles: false, macro: 0.55, gloss: 0.45 });
  const tcols = terrainColumns();
  for (let z = terrain.start - 100; z < terrain.end + 100; z += 200) {
    const s = sampleGrid(terrain, z, z + 200, 2.5, tcols, { skipInner: true, sink: 0.02 });
    for (let i = 0; i < s.uv.length / 2; i++) { s.uv[i * 2] = s.pos[i * 3] / 6; s.uv[i * 2 + 1] = s.pos[i * 3 + 2] / 6; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
    g.setIndex(new THREE.BufferAttribute(s.idx, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, terMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // ---- water: floods and fish potholes ----
  const waterMat = new THREE.MeshPhysicalMaterial({ color: 0x4a4632, roughness: 0.02, metalness: 0, ior: 1.33, reflectivity: 0.6, transparent: true, opacity: 0.9, normalMap: asphalt.normal, normalScale: new THREE.Vector2(0.15, 0.15) });
  for (const seg of terrain.segments.filter(s => s.type === 'flood')) {
    const len = seg.z1 - seg.z0;
    const zm = (seg.z0 + seg.z1) / 2;
    const w = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2 + 3, len - 10, 1, 8), waterMat);
    w.rotation.x = -Math.PI / 2;
    w.position.set(terrain.cx(zm), terrain.base(zm) - 0.08, zm);
    w.rotation.z = -terrain.heading(zm);
    group.add(w);
    seg.waterY = w.position.y;
  }
  for (const f of terrain.features.filter(f => f.water)) {
    const w = new THREE.Mesh(new THREE.CircleGeometry(f.r * 0.85, 16), waterMat);
    w.rotation.x = -Math.PI / 2;
    const x = terrain.cx(f.z) + f.u;
    w.position.set(x, terrain.heightLocal(f.u, f.z) + f.depth * 0.55, f.z);
    group.add(w);
  }

  // ---- scenery (instanced) ----
  const sideKinds = {
    farm: [['round', 0.5], ['palm', 0.15], ['house', 0.12], ['fence', 0.23]],
    town: [['house', 0.45], ['round', 0.3], ['palm', 0.15], ['pole', 0.1]],
    sertao: [['cactus', 0.4], ['dry', 0.35], ['house', 0.1], ['fence', 0.15]],
    jungle: [['jungle', 0.7], ['banana', 0.2], ['palm', 0.1]],
    carnival: [['house', 0.55], ['palm', 0.25], ['pole', 0.2]],
  }[theme.roadside] || [['round', 1]];
  const buckets = {};
  const spacing = quality.sceneryDensity;
  for (let z = terrain.start; z < terrain.end; z += spacing) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.25) continue;
      let r = rnd(), k = sideKinds[0][0];
      for (const [name, w] of sideKinds) { if ((r -= w) <= 0) { k = name; break; } }
      const u = side * (k === 'house' ? 14 + rnd() * 14 : k === 'fence' ? 9.5 : k === 'pole' ? 8 : 10 + rnd() * 30);
      const zz = z + rnd() * spacing;
      const x = terrain.cx(zz) + u;
      (buckets[k] ||= []).push({ x, y: terrain.height(x, zz) - 0.05, z: zz, rot: k === 'fence' ? terrain.heading(zz) : k === 'house' ? terrain.heading(zz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2) : rnd() * 6.28, scale: k === 'house' || k === 'fence' || k === 'pole' ? 1 : 0.8 + rnd() * 0.6 });
    }
  }
  const houseColors = [0xf2d16b, 0xf4a3a8, 0x9ed8e6, 0xb5e48c, 0xffffff, 0xf7b267];
  for (const [k, list] of Object.entries(buckets)) {
    if (k === 'house') {
      // a few color variants, each instanced
      houseColors.forEach((c, i) => scatter(group, P.house(c, i % 2 ? 0xb4532a : 0x8e3b1f), list.filter((_, j) => j % houseColors.length === i), { shadows: quality.shadows > 0 }));
    } else if (k === 'fence') scatter(group, P.fence(spacing * 0.9), list, { shadows: false });
    else if (k === 'pole') {
      const pole = new THREE.Group();
      const p = P.cyl(0.1, 0.13, 8, 0x9a9a9a, 6); p.position.y = 4; pole.add(p);
      const arm = P.box(0.1, 0.1, 1.5, 0x9a9a9a); arm.position.set(0, 7.8, 0.7); pole.add(arm);
      scatter(group, pole, list, { shadows: false });
    } else {
      // three shapes per species so the roadside doesn't look copy-pasted
      for (let v = 0; v < 3; v++) scatter(group, naturalTree(k, v), list.filter((_, j) => j % 3 === v), { shadows: quality.shadows > 1, smooth: true });
    }
  }

  // ---- route signs & billboards ----
  const signs = [];
  route.signs.forEach((s, i) => {
    const z = 40 + ((terrain.length - 80) * (i + 0.5)) / route.signs.length;
    const sign = P.signPost(s[lang] || s.pt, { bg: '#1f6b3a', w: 3.6, h: 1.6 });
    place(sign, terrain, z, -(ROAD_HALF + 1.6));
    group.add(sign);
    signs.push({ obj: sign, text: s });
  });
  const ads = BILLBOARDS[lang] || BILLBOARDS.pt;
  for (let i = 0; i < 4; i++) {
    const z = 90 + ((terrain.length - 120) * i) / 4 + rnd() * 40;
    const b = P.billboard(ads[(Math.floor(rnd() * ads.length) + i) % ads.length], i % 2 ? { bg: '#ffd23f', fg: '#1d3557' } : undefined);
    place(b, terrain, z, ROAD_HALF + 5);
    group.add(b);
  }
  // distance markers
  for (let z = 200; z < terrain.length; z += 200) {
    const m = P.signPost(`${route.road} — km ${Math.round(z / 10)}`, { bg: '#f2f2f2', fg: '#111', w: 1.6, h: 0.6, poleH: 1 });
    place(m, terrain, z, ROAD_HALF + 1.2);
    group.add(m);
  }

  // ---- start / finish arches ----
  group.add(arch(terrain, 0, lang === 'en' ? 'START' : 'LARGADA', '#1d3557'));
  const finishText = route.fogRoute ? (lang === 'en' ? 'WELCOME TO ACRE (?)' : 'BEM-VINDO AO ACRE (?)') : (lang === 'en' ? 'FINISH' : 'CHEGADA');
  group.add(arch(terrain, terrain.length, finishText, '#c1121f', true));

  if (route.id === 'varginha') {
    const u = P.ufo();
    u.position.set(terrain.cx(terrain.length * 0.55) - 30, terrain.base(terrain.length * 0.55) + 28, terrain.length * 0.55);
    group.add(u);
    group.userData.ufo = u;
  }
  if (route.id === 'itu') {
    // giant payphone (orelhão), the town's postcard
    const o = new THREE.Group();
    const shell = P.sphere(3, 0xf2c230, 12); shell.scale.set(1, 1.2, 0.8); shell.position.y = 7; o.add(shell);
    const post = P.cyl(0.4, 0.4, 5, 0x888888, 8); post.position.y = 2.5; o.add(post);
    place(o, terrain, terrain.length * 0.3, -18);
    group.add(o);
  }
  if (route.carnival) {
    const trio = P.trioEletrico();
    place(trio, terrain, terrain.length * 0.5, ROAD_HALF + 8);
    group.add(trio);
    // bunting
    for (let z = 20; z < terrain.length; z += 18) {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2 + 6, 0.5), new THREE.MeshBasicMaterial({ map: bunting(), transparent: true, side: THREE.DoubleSide, alphaTest: 0.4 }));
      c.position.set(terrain.cx(z), terrain.base(z) + 6, z);
      c.rotation.y = terrain.heading(z);
      group.add(c);
    }
  }
  return { group, signs };
}

function roadColors(terrain, s, cols) {
  const col = new Float32Array((s.pos.length / 3) * 3);
  for (let i = 0; i < s.pos.length / 3; i++) {
    const z = s.pos[i * 3 + 2];
    const u = cols[i % cols.length];
    let r = 1, g = 1, b = 1;
    const seg = terrain.segmentAt(z);
    if (seg && Math.abs(u) <= ROAD_HALF + 0.5) {
      const fade = Math.min(1, (z - seg.z0) / 8, (seg.z1 - z) / 8);
      const tint = seg.type === 'dirt' ? [1.6, 1.15, 0.75] : seg.type === 'mud' ? [0.75, 0.55, 0.35] : seg.type === 'flood' ? [0.7, 0.65, 0.5] : [1, 1, 1];
      r += (tint[0] - 1) * fade; g += (tint[1] - 1) * fade; b += (tint[2] - 1) * fade;
    }
    const f = terrain.featureAt(u, z, 0.25);
    if (f) {
      if (f.type === 'bump') {
        if (f.painted && Math.floor((u + 7) / 0.8) % 2 === 0) { r = 1.9; g = 1.6; b = 0.3; }
        else { r *= 0.95; g *= 0.95; b *= 0.95; }
      } else {
        const d = Math.hypot(u - f.u, z - f.z) / f.r;
        const k = 1 - Math.min(1, d);
        // dirt and gravel inside, a dark crumbly lip, lighter cracked asphalt around it
        if (d < 0.72) { r = 0.62; g = 0.5; b = 0.38; }
        else if (d < 0.95) { r = 0.32; g = 0.3; b = 0.28; }
        else { r *= 1.15; g *= 1.15; b *= 1.12; }
        if (f.water && d < 0.8) { r = 0.4; g = 0.45; b = 0.4; }
        if (f.painted) { r = 0.4 + k * 0.4; g = 1.1; b = 0.35; } // painted for the Copa
      }
    }
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }
  return col;
}

export function place(obj, terrain, z, u, yaw = 0) {
  const x = terrain.cx(z) + u;
  obj.position.set(x, terrain.height(x, z), z);
  obj.rotation.y = terrain.heading(z) + yaw;
  return obj;
}

function arch(terrain, z, text, color, checker = false) {
  const g = new THREE.Group();
  const w = ROAD_HALF * 2 + 3;
  for (const s of [-1, 1]) { const p = P.box(0.6, 6, 0.6, 0xeeeeee); p.position.set(s * w / 2, 3, 0); g.add(p); }
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.6), new THREE.MeshStandardMaterial({ map: signTexture(text, { bg: color, w: 1024, h: 160 }), side: THREE.DoubleSide }));
  banner.position.y = 6;
  g.add(banner);
  const back = banner.clone(); back.rotation.y = Math.PI; back.position.z = -0.01; g.add(back);
  if (checker) {
    const c = document.createElement('canvas'); c.width = 64; c.height = 8;
    const ctx = c.getContext('2d');
    for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) { ctx.fillStyle = (i + j) % 2 ? '#111' : '#fff'; ctx.fillRect(i, j, 1, 1); }
    const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_HALF * 2, 1), new THREE.MeshStandardMaterial({ map: t }));
    line.rotation.x = -Math.PI / 2; line.position.y = 0.1;
    g.add(line);
  }
  place(g, terrain, z, 0);
  g.position.y = terrain.base(z);
  return g;
}

let buntingTex;
function bunting() {
  if (buntingTex) return buntingTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const ctx = c.getContext('2d');
  const colors = ['#ff3d7f', '#ffd23f', '#3ddc97', '#4cc9f0', '#b5179e'];
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath(); ctx.moveTo(i * 16, 0); ctx.lineTo(i * 16 + 14, 0); ctx.lineTo(i * 16 + 7, 28); ctx.fill();
  }
  ctx.fillStyle = '#ddd'; ctx.fillRect(0, 0, 256, 2);
  buntingTex = new THREE.CanvasTexture(c);
  buntingTex.colorSpace = THREE.SRGBColorSpace;
  return buntingTex;
}
