// Visual world for a route: road and terrain meshes, scenery, signs, start/finish arches.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleGrid, roadColumns, terrainColumns, roadPatch, ROAD_CHUNK } from './groundPhysics.js';
import { roadTexture, signTexture } from '../gfx/textures.js';
import { scatter, scatterGLB, bakedModel, consolidate, mergePlain } from '../gfx/bake.js';
import { asphaltMaps, photoSet, wettable, puddleMask, surfaceUniforms } from '../gfx/surfaces.js';
import { clearOfFish } from './layout.js';
import * as P from './props.js';
import { naturalTree, araucaria } from './trees.js';
import { FLORA, floraCard, clearIpes, clearBoards } from './flora.js';
import { houseKit, sobrado, streetKits } from './houses.js';
import { buildCountryside } from './countryside.js';
import { cropAt, groundTone, FENCE } from './farmland.js';
import crowd1 from './img/crowd1.webp';
import crowd2 from './img/crowd2.webp';
import { ROAD_HALF, ROCK, mulberry32 } from './terrain.js';
import { rockWall, guardRail, chevrons, sinkIntoMist, valleyMist } from './serra.js';
import { forestWall, forestRoof, forestEdgePlants, clearedLand } from './amazon.js';
import { buildAvenue } from './avenue.js';
import { basilica } from './basilica.js';
import { WALK, FACADE } from './avenuePlan.js';
import { buildSertao } from './sertao.js';
import { soilTone } from './caatinga.js';
import { mound, moundTop } from './drape.js';
import { floodWater } from './flood.js';
import { cristo } from './cristo.js';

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

export function buildTrack(scene, terrain, route, quality, lang, props = {}, propsFar = null) {
  const group = new THREE.Group();
  scene.add(group);
  const rnd = mulberry32(route.length * 31 + 7);
  const theme = route.theme;

  // ---- road ----
  const asphalt = asphaltMaps();
  // scanned asphalt: relief and roughness tile every ~2 m, albedo grain is laid in world space
  const scan = photoSet('asphalt');
  const roadMat = wettable(new THREE.MeshStandardMaterial({ map: roadTexture({ bare: true }), vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.55, color: 0xf7efe4, normalMap: scan.normal, roughnessMap: scan.rough, normalScale: new THREE.Vector2(1, 1) }), { macro: 0.18, detail: quality.surfaceMaps ? scan : null, surf: photoSet('laterite').map, edge: route.avenue ? { tint: new THREE.Color(0.5, 0.5, 0.52) } : theme.roadside === 'dunes' ? { tint: sandTint(theme), drift: 1 } : {} });
  for (const t of [scan.normal, scan.rough]) t.repeat.set(6, 4.5);
  const cols = roadColumns(quality.roadStep);
  const dz = quality.roadDz;
  for (let z = terrain.start; z < terrain.end; z += ROAD_CHUNK) {
    const s = sampleGrid(terrain, z, Math.min(terrain.end, z + ROAD_CHUNK), dz, cols);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
    g.setIndex(new THREE.BufferAttribute(s.idx, 1));
    g.setAttribute('color', new THREE.BufferAttribute(roadColors(terrain, s, cols), 3));
    g.setAttribute('surf', new THREE.BufferAttribute(roadSurface(terrain, s, cols, route), 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, roadMat);
    m.receiveShadow = true;
    group.add(m);
  }

  // ---- terrain ----
  // scanned ground tinted to the route's colour (color = ground / mean albedo of the scan)
  const ground = photoSet({ sertao: 'laterite', dunes: 'laterite', jungle: 'leaves' }[theme.roadside] || 'grass');
  // half hue shift, half brightness match, clamped: keeps the scan's own colour detail
  const g0 = new THREE.Color(theme.ground), a = ground.avg;
  const lum = c => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722, k = lum(g0) / lum(a);
  const ch = (x, y) => THREE.MathUtils.clamp(0.5 * x / y + 0.5 * k, 0.45, 1.7);
  const sand = theme.roadside === 'dunes';
  // white sand from the laterite scan: its grey levels in the sand colour, brightness matched
  const tint = sand ? sandTint(theme) : new THREE.Color(ch(g0.r, a.r), ch(g0.g, a.g), ch(g0.b, a.b));
  // Low quality keeps only the albedo: the extra lookups over the whole field cost weak GPUs most
  const maps = quality.surfaceMaps ? { normalMap: ground.normal, roughnessMap: ground.rough } : {};
  // the shoulders erode to bare earth (red laterite) for a few metres, ragged, then grass takes over
  const terMat = wettable(new THREE.MeshStandardMaterial({ map: ground.map, ...maps, color: terrain.sertao ? new THREE.Color().setScalar(1 / lum(a)) : tint, roughness: 1, vertexColors: !!(terrain.farm || terrain.sertao) }), { puddles: false, macro: 0.55, gloss: 0.45, surf: photoSet('laterite').map, grey: sand, toned: !!terrain.sertao, ripples: sand, detile: !!(terrain.farm || terrain.sertao) && quality.surfaceMaps });
  if (sand) terMat.userData.sand = g0.clone().multiplyScalar(0.74);
  if (route.mountain) sinkIntoMist(terMat);
  const tcols = terrainColumns();
  for (let z = terrain.start - 100; z < terrain.end + 100; z += 200) {
    const s = sampleGrid(terrain, z, z + 200, 2.5, tcols, { skipInner: true, sink: 0.02 });
    for (let i = 0; i < s.uv.length / 2; i++) { s.uv[i * 2] = (s.pos[i * 3] + (route.mountain ? Math.sign(tcols[i % tcols.length]) * Math.abs(s.pos[i * 3 + 1] - terrain.base(s.pos[i * 3 + 2])) : 0)) / 6; s.uv[i * 2 + 1] = s.pos[i * 3 + 2] / 6; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
    const shoulder = new Float32Array((s.pos.length / 3) * 3), tone = (terrain.farm || terrain.sertao) && new Float32Array(s.pos.length);
    for (let i = 0; i < s.pos.length / 3; i++) {
      const t = Math.abs(tcols[i % tcols.length]) - ROAD_HALF, zz = s.pos[i * 3 + 2];
      const reach = 3 + 2.5 * (0.5 + 0.5 * Math.sin(zz * 0.09 + Math.sin(zz * 0.023) * 3));
      shoulder[i * 3] = Math.max(0, Math.min(1, (reach - t) / 2.5)) * 0.95;
      const uu = tcols[i % tcols.length];
      if (route.avenue) shoulder[i * 3] = 0;
      if (sand) shoulder[i * 3] *= 0.3; // white sand blows right up to the asphalt
      if (terrain.clearings && Math.abs(uu) > 11 && terrain.forestEdge(Math.sign(uu), zz) > 20) shoulder[i * 3] = 0.8; // cleared and burnt
      if (terrain.sertao) { tone.set(soilTone(terrain, uu, zz), i * 3); shoulder[i * 3] *= 0.6 * (1 - Math.min(1, terrain.creek(uu, zz) * 2)); }
      else if (tone) {
        const t = groundTone(terrain, uu, zz);
        tone.set(t.color, i * 3);
        shoulder[i * 3] = Math.max(shoulder[i * 3], t.bare, terrain.farm.gates.some(g => g.side === Math.sign(uu) && Math.abs(g.z - zz) < 2.2) && Math.abs(uu) < 58 ? 0.8 : 0); // and the track in through a gate
      }
      if (terrain.padAt(uu, zz, 0.1) && !terrain.padAt(uu, zz, 0.1).pan) shoulder[i * 3] = Math.max(shoulder[i * 3], sand ? 0.3 : 0.72); // beaten-earth yard
    }
    g.setAttribute('surf', new THREE.BufferAttribute(shoulder, 3));
    if (tone) g.setAttribute('color', new THREE.BufferAttribute(tone, 3));
    if (route.mountain) g.setAttribute('mist', new THREE.BufferAttribute(valleyMist(terrain, s.pos, tcols), 1));
    g.setIndex(new THREE.BufferAttribute(s.idx, 1));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, terMat);
    m.receiveShadow = true;
    group.add(m);
  }

  potholeDecals(group, terrain, dz, cols, z => route.surface === 'dirt' || ['dirt', 'mud'].includes(terrain.segmentAt(z)?.type));
  bumpDecals(group, terrain);
  wearDecals(group, terrain, quality);

  // ---- water ----
  for (const m of floodWater(terrain, asphalt.normal, sand)) group.add(m);
  // ---- scenery (instanced) ----
  // photo-card species (flora.js) where they fit the biome, imported or procedural models otherwise
  const sideKinds = {
    farm: [['mango', 0.22], ['cerrado', 0.1], ['ipe', 0.06], ['shrub', 0.14], ['palm', 0.06], ['', 0.15]],
    town: [['mango', 0.18], ['ipe', 0.08], ['shrub', 0.12], ['palm', 0.08], ['pole', 0.1]],
    sertao: [['', 1]], // all of it is sertao.js
    jungle: [['jungle', 0.12], ['palm', 0.1], ['', 0.78]], // the few modelled trees; the forest itself is amazon.js
    carnival: [['palm', 0.6], ['pole', 0.4]], // the sobrado rows below are the town
    dunes: [['palm', 0.3], ['shrub', 0.35], ['fence', 0.2]], // the dunes below are the view
    city: [['palm', 0.35], ['mango', 0.2], ['pole', 0.45]], // street trees and the tangle of wires
    serra: [['araucaria', 0.24], ['mango', 0.14], ['bamboo', 0.1], ['shrub', 0.4], ['cerrado', 0.08], ['ipe', 0.04]],
  }[theme.roadside] || [['mango', 1]];
  const dunes = route.landmark === 'dunes' ? planDunes(terrain, rnd) : [];
  const buckets = {}, sideTotal = sideKinds.reduce((t, [, w]) => t + w, 0);
  const spacing = quality.sceneryDensity * (route.mountain ? 0.5 : 1); // a leg covers twice its length in z
  for (let z = terrain.start; z < terrain.end; z += spacing) {
    for (const side of [-1, 1]) {
      if (rnd() < 0.25) continue;
      let r = rnd() * sideTotal, k = sideKinds[0][0];
      for (const [name, w] of sideKinds) { if ((r -= w) <= 0) { k = name; break; } }
      let u = side * (k === 'fence' ? 9.5 : k === 'pole' ? 8 : k === 'shrub' || k === 'xiquexique' ? ROAD_HALF + 2.5 + rnd() * 8 : k === 'amazon' || k === 'euca' ? 14 + rnd() * 30 : 10 + rnd() * 30);
      const zz = z + rnd() * spacing;
      if (route.avenue) u = side * (WALK + (k === 'pole' ? 0.6 : 1.1));
      if (route.forest) {
        if (!k) continue;
        u = side * (terrain.forestEdge(side, zz) + 0.5 + rnd() * 2);
      }
      if (!k || terrain.creek(u, zz) || terrain.padAt(u, zz, 1.5) || cropAt(terrain, u, zz)) continue;
      if (route.mountain) {
        // above the rock face, or down the slope past the guard rail
        const wall = terrain.cliff(u, zz) > 0.1, room = ROAD_HALF + (wall ? ROCK + 6.5 : k === 'shrub' ? 3.2 : 6);
        u = side * (room + (k === 'shrub' ? rnd() * 7 : rnd() * rnd() * 34));
      }
      const x = terrain.xAt(u, zz);
      const y = Math.max(terrain.height(x, zz) - 0.05, ...dunes.map(d => moundTop(d.geo, x, zz) - 0.1));
      (buckets[k] ||= []).push({ x, y, z: zz, rot: k === 'fence' ? terrain.heading(zz) : rnd() * 6.28, scale: k === 'fence' || k === 'pole' ? 1 : 0.8 + rnd() * 0.6 });
    }
  }
  buckets.house = terrain.houses.map(h => ({ x: terrain.xAt(h.u, h.z), y: h.y - 0.02, z: h.z, rot: terrain.heading(h.z) + (h.side > 0 ? -Math.PI / 2 : Math.PI / 2), scale: 1 }));
  const shadowsBig = quality.shadows > 0, shadowsSmall = quality.shadows > 1;
  // imported models replace the procedural ones where they exist
  // with a far set (simplified copies), chunks switch to it beyond the LOD distance
  const lods = (group.userData.lods = []);
  // below high, longer chunks: fewer draw calls for a little less culling
  const lod = name => ({ chunk: quality.shadows > 1 ? 150 : 450, ...(propsFar?.[name] ? { far: propsFar[name], lods } : {}) });
  const imported = {
    // photographed Brazilian fronts on one-storey kits (houses.js)
    house: list => {
      const kits = streetKits(theme.roadside), order = [...list].sort((a, b) => a.z - b.z); // no two alike in a row
      kits.forEach((kit, i) => scatterGLB(group, houseKit(kit), order.filter((_, j) => j % kits.length === i), { shadows: shadowsBig, grounded: false }));
    },
    palm: props.palm && (list => scatterGLB(group, props.palm, list, { height: 8.5, shadows: shadowsSmall, ...lod('palm') })),
    jungle: props.jungletree && (list => scatterGLB(group, props.jungletree, list, { height: 15, shadows: shadowsSmall, ...lod('jungletree') })),
    araucaria: list => { for (let v = 0; v < 3; v++) scatterGLB(group, araucaria(v, floraCard('shrub').children[0]), list.filter((_, j) => j % 3 === v), { shadows: shadowsSmall, grounded: false, chunk: quality.shadows > 1 ? 300 : 600 }); },
    banana: props.banana && (list => scatterGLB(group, props.banana, list, { height: 3.4, shadows: shadowsSmall, ...lod('banana') })),
  };
  for (const kind of Object.keys(FLORA)) {
    const low = kind === 'shrub' || kind === 'mata' || kind === 'xiquexique';
    imported[kind] = list => scatterGLB(group, floraCard(kind), list.map(t => ({ ...t, scale: t.scale * (low ? 1 : 0.85) })), { height: FLORA[kind].height, shadows: low ? false : shadowsSmall });
  }
  for (const [k, list] of Object.entries(buckets)) {
    if (imported[k]) imported[k](list);
    else if (k === 'fence') scatter(group, P.fence(spacing * 0.9), list, { shadows: false });
    else if (k === 'pole') {
      // tapered concrete post, a crossarm across the road with three insulators, and the wires
      // sagging from post to post along each side (all wires in one line mesh)
      const pole = new THREE.Group();
      const p = P.cyl(0.09, 0.16, 8.5, 0xa7a49c, 8); p.position.y = 4.25; pole.add(p);
      const arm = P.box(2.0, 0.1, 0.12, 0x7a756c); arm.position.set(0, 7.9, 0); pole.add(arm);
      for (const x of [-0.85, 0, 0.85]) { const ins = P.cyl(0.04, 0.05, 0.16, 0xcfd8dc, 6); ins.position.set(x, 8.03, 0); pole.add(ins); }
      const posts = list.map(t => ({ ...t, rot: terrain.heading(t.z) }));
      scatter(group, pole, posts, { shadows: false });
      const pts = [];
      for (const sideSign of [-1, 1]) {
        const row = posts.filter(t => Math.sign(t.x - terrain.cx(t.z)) === sideSign).sort((a, b) => a.z - b.z);
        for (let i = 1; i < row.length; i++) {
          const a = row[i - 1], b = row[i];
          if (b.z - a.z > 70) continue;
          for (const off of [-0.85, 0, 0.85]) {
            const pa = new THREE.Vector3(off, 8.1, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), a.rot).add(new THREE.Vector3(a.x, a.y, a.z));
            const pb = new THREE.Vector3(off, 8.1, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.rot).add(new THREE.Vector3(b.x, b.y, b.z));
            const sag = 0.25 + pa.distanceTo(pb) * 0.012;
            for (let k2 = 0; k2 < 8; k2++) {
              const t0 = k2 / 8, t1 = (k2 + 1) / 8;
              for (const t of [t0, t1]) { const q = pa.clone().lerp(pb, t); q.y -= sag * 4 * t * (1 - t); pts.push(q.x, q.y, q.z); }
            }
          }
        }
      }
      if (pts.length) {
        const wg = new THREE.BufferGeometry();
        wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        group.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1e1f22 })));
      }
    } else {
      // three shapes per species so the roadside doesn't look copy-pasted
      for (let v = 0; v < 3; v++) scatter(group, naturalTree(k, v), list.filter((_, j) => j % 3 === v), { shadows: quality.shadows > 1, smooth: true });
    }
  }

  // ---- grazing zebu cattle and roadside set pieces ----
  if (route.forest) {
    group.add(...forestWall(terrain, quality, theme.time === 'night'), ...forestRoof(terrain, quality), ...clearedLand(terrain, rnd));
    for (const [k, list] of Object.entries(forestEdgePlants(terrain, quality, rnd))) {
      if (k === 'banana') imported.banana?.(list);
      else scatterGLB(group, floraCard(k), list, { height: FLORA[k].height, shadows: false, chunk: 300 });
    }
    // cattle where the trees were, and the sign that never came down
    const herd = [];
    terrain.clearings.forEach((c, i) => {
      for (let n = 0; n < 6; n++) {
        const z = c.z + (rnd() - 0.5) * c.len * 0.8, u = c.side * (15 + rnd() * 18), x = terrain.xAt(u, z);
        herd.push({ x, y: terrain.height(x, z) - 0.05, z, rot: rnd() * 6.28, scale: 0.9 + rnd() * 0.25 });
      }
      const text = [
        { pt: 'RESERVA FLORESTAL: PROIBIDO DESMATAR', en: 'FOREST RESERVE: NO LOGGING' },
        { pt: 'VENDE-SE TERRENO SEM MATO', en: 'LAND FOR SALE, TREES ALREADY REMOVED' },
        { pt: 'REFLORESTAMENTO: EM BREVE', en: 'REFORESTATION: COMING SOON' },
      ][i];
      const s = P.signPost(text[lang] || text.pt, { bg: ['#1f6b3a', '#f4f1e8', '#ffd23f'][i], fg: i ? '#1c1c1c' : undefined, w: 3.4, h: 1.4 });
      place(s, terrain, c.z - c.len * 0.1, c.side * 12.5);
      group.add(s);
    });
    if (props.zebu) scatterGLB(group, props.zebu, herd, { height: 1.6, shadows: shadowsSmall, ...lod('zebu') });
  } else if (props.zebu && ['farm', 'town', 'sertao'].includes(theme.roadside)) {
    const herd = [];
    for (let z = 60; z < terrain.length; z += 45 + rnd() * 60) {
      const u = (rnd() < 0.5 ? -1 : 1) * (18 + rnd() * 28), x = terrain.xAt(u, z);
      if (cropAt(terrain, u, z - 5) || cropAt(terrain, u, z + 5) || terrain.padAt(u, z, 6) || [-6, 0, 6].some(d => terrain.creek(u, z + d))) continue;
      for (let n = 0, cnt = 1 + Math.floor(rnd() * 3); n < cnt; n++) {
        const zz = z + (rnd() - 0.5) * 8, xx = x + (rnd() - 0.5) * 8;
        herd.push({ x: xx, y: terrain.height(xx, zz) - 0.05, z: zz, rot: rnd() * 6.28, scale: 0.9 + rnd() * 0.25 });
      }
    }
    scatterGLB(group, props.zebu, herd, { height: 1.6, shadows: shadowsSmall, ...lod('zebu') });
  }
  if (terrain.sertao) buildSertao(group, terrain, quality, rnd, terMat, lang);
  if (terrain.farm) {
    buildCountryside(group, terrain, quality, rnd, terMat);
    const names = lang === 'en' ? ['HOPE FARM (FOR SALE)', 'RANCH: THE COW HAS RIGHT OF WAY', 'FARM OF THE THIRD POTHOLE'] : ['FAZENDA ESPERANÇA (VENDE-SE)', 'SÍTIO A VACA TEM PREFERÊNCIA', 'FAZENDA TERCEIRO BURACO'];
    terrain.farm.gates.forEach((gate, i) => { const o = farmGate(names[i % names.length]); place(o, terrain, gate.z, gate.side * FENCE, gate.side > 0 ? Math.PI / 2 : -Math.PI / 2); group.add(o); });
  }
  if (route.mountain) {
    group.add(...rockWall(terrain, quality), ...guardRail(terrain), ...chevrons(terrain));
    // bushes hang over the lip of the rock
    const lip = [];
    for (let z = terrain.start; z < terrain.end; z += 1.1 + rnd() * 1.6) for (const side of [-1, 1]) {
      const m = terrain.cliff(side, z);
      if (m < 0.25) continue;
      const u = side * (ROAD_HALF + ROCK + 5.2 + rnd() * 1.6), x = terrain.xAt(u, z);
      lip.push({ x, y: terrain.heightLocal(side * ROAD_HALF, z) + m * terrain.wallHeight(z) - 0.5, z, rot: rnd() * 6.28, scale: 0.7 + rnd() * 0.9 });
    }
    imported.shrub(lip);
    // Atlantic forest over every slope: cards only, no shadows, from the rail down and from the
    // crest of the rock back. Trees below the road are kept low enough to look over.
    const woods = { mango: [], cerrado: [], bamboo: [], shrub: [], ipe: [] };
    const step = quality.shadows > 1 ? 0.28 : quality.surfaceMaps ? 0.5 : 1.2;
    for (let z = terrain.start; z < terrain.end; z += step) for (const side of [-1, 1]) {
      const m = terrain.cliff(side, z), t = m > 0.1 ? ROCK + 7.5 + rnd() ** 1.4 * 42 : 5 + rnd() ** 1.4 * 52;
      if (Math.abs(m) < 0.5 && t < 16) continue; // the bends stay open to the view
      const u = side * (ROAD_HALF + t), x = terrain.xAt(u, z), r = rnd();
      const kind = t < 9 || r < 0.38 ? 'shrub' : r < 0.66 ? 'mango' : r < 0.88 ? 'cerrado' : r < 0.97 ? 'bamboo' : 'ipe';
      woods[kind].push({ x, y: terrain.height(x, z) - 0.25, z, rot: rnd() * 6.28, scale: kind === 'shrub' ? 1.2 + rnd() * 1.3 : 0.5 + rnd() * 0.4 });
    }
    for (const [k, list] of Object.entries(woods)) scatterGLB(group, floraCard(k), list, { height: FLORA[k].height, shadows: false, chunk: 300 });
  } else if (route.avenue) {
    const city = buildAvenue(terrain, quality, theme.time === 'night');
    group.add(...city.meshes);
    // advertising on the low roofs, and the road signs over the lanes
    const ads = BILLBOARDS[lang] || BILLBOARDS.pt;
    city.roofs.filter((_, i) => i % 5 === 2).slice(0, 7).forEach((r, i) => {
      const b = P.billboard(ads[i % ads.length], i % 2 ? { bg: '#ffd23f', fg: '#1d3557' } : undefined);
      place(b, terrain, r.z, r.side * (FACADE + 4.5), r.side * -0.25);
      b.position.y = r.y - 0.4;
      group.add(b);
    });
    const text = lang === 'en' ? ['↑ TRAFFIC JAM    ↗ REGRET', '↑ DOWNTOWN (TOMORROW)    ↖ POTHOLE'] : ['↑ ENGARRAFAMENTO    ↗ ARREPENDIMENTO', '↑ CENTRO (AMANHÃ)    ↖ BURACO'];
    city.plan.gantries.forEach((z, i) => {
      const g = new THREE.Group();
      for (const s of [-1, 1]) { const p = P.box(0.28, 7.6, 0.28, 0x8b9092); p.position.set(s * 7.9, 3.8, 0); g.add(p); }
      for (const y of [6.1, 7.4]) { const b = P.box(15.8, 0.16, 0.16, 0x8b9092); b.position.set(0, y, 0.12); g.add(b); }
      const board = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 1.7), new THREE.MeshStandardMaterial({ map: signTexture(text[i], { bg: '#0f5a34', w: 1024, h: 184 }), color: 0x6a6a6a, roughness: 0.8, emissive: 0xffffff, emissiveIntensity: 0.25 }));
      board.material.emissiveMap = board.material.map;
      board.position.set(0, 6.75, -0.02); board.rotation.y = Math.PI; g.add(board);
      const back = P.box(9.5, 1.7, 0.05, 0x6d7275); back.position.set(0, 6.75, 0.02); g.add(back);
      place(mergePlain(g), terrain, z, 0);
      group.add(g);
    });
  } else setPieces(group, terrain, rnd, props, theme, shadowsSmall);

  // ---- route signs & billboards ----
  const signs = [];
  route.signs.forEach((s, i) => {
    const z = 40 + ((terrain.length - 80) * (i + 0.5)) / route.signs.length;
    const sign = P.signPost(s[lang] || s.pt, { bg: '#1f6b3a', w: 3.6, h: 1.6 });
    place(sign, terrain, clearOfFish(terrain, z, -1), -(ROAD_HALF + 1.6));
    group.add(sign);
    signs.push({ obj: sign, text: s });
  });
  const ads = BILLBOARDS[lang] || BILLBOARDS.pt, boards = [];
  for (let i = 0; i < (route.mountain || route.avenue ? 0 : 4); i++) {
    let z = 90 + ((terrain.length - 120) * i) / 4 + rnd() * 40;
    while (terrain.farm?.gates.some(g => g.side > 0 && Math.abs(g.z - z) < 14)) z += 10; // not in front of a farm's gate
    while (terrain.creeks?.some(c => Math.abs(c.z - z) < c.reach + 3) || terrain.padAt(ROAD_HALF + 5, z, 3)) z += 6; // nor in a creek
    const b = P.billboard(ads[(Math.floor(rnd() * ads.length) + i) % ads.length], i % 2 ? { bg: '#ffd23f', fg: '#1d3557' } : undefined);
    place(b, terrain, z, ROAD_HALF + 5);
    group.add(b);
    boards.push(b.position);
  }
  // distance markers
  for (let z = 200; z < terrain.length; z += 200) {
    const m = P.signPost(`${route.road} — km ${Math.round(z / 10)}`, { bg: '#f2f2f2', fg: '#111', w: 1.6, h: 0.6, poleH: 1 });
    place(m, terrain, clearOfFish(terrain, z, 1), ROAD_HALF + 1.2);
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
  if (route.landmark) group.add(group.userData.landmark = landmark(route.landmark, terrain, rnd, route.theme.time === 'night', dunes, terMat));
  if (route.carnival) {
    // Salvador: unbroken rows of colourful sobrados along both sides, crowd barriers at the kerb
    const rows = {}, barriers = [];
    for (const side of [-1, 1]) {
      let z = terrain.start + 10 + (side > 0 ? 3 : 0);
      while (z < terrain.end - 10) {
        const floors = rnd() < 0.55 ? 3 : 2, v = Math.floor(rnd() * 4), u = side * (ROAD_HALF + 8.5);
        const x = terrain.xAt(u, z);
        (rows[v + '/' + floors] ||= []).push({ x, y: terrain.height(x, z) - 0.3, z, rot: terrain.heading(z) + (side > 0 ? -Math.PI / 2 : Math.PI / 2), scale: 1 });
        z += 7.05;
      }
      for (let bz = terrain.start + 5; bz < terrain.end - 5; bz += 2.6) {
        const bx = terrain.xAt(side * (ROAD_HALF + 1.4), bz);
        barriers.push({ x: bx, y: terrain.height(bx, bz), z: bz, rot: terrain.heading(bz), scale: 1 });
      }
    }
    for (const [k, list] of Object.entries(rows)) { const [v, fl] = k.split('/').map(Number); scatterGLB(group, sobrado(v, fl), list, { shadows: quality.shadows > 0, chunk: 300, grounded: false }); }
    const railing = bars => {
    const fence = new THREE.Group();
    const steel = { metalness: 0.6, roughness: 0.4 };
    for (const y of [0.15, 1.05]) { const r = P.box(0.05, 0.05, 2.4, 0xb8bcc0, steel); r.position.set(0, y, 0); fence.add(r); }
    for (let k = 0; k <= bars; k++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.9, bars > 5 ? 4 : 3, 1, true), P.mat(0xb8bcc0, steel)); b.position.set(0, 0.6, -1.2 + k * 2.4 / bars); fence.add(b); }
    if (bars > 5) for (const z of [-1.1, 1.1]) { const f = P.box(0.5, 0.04, 0.06, 0x8a8e92, steel); f.position.set(0, 0.02, z); fence.add(f); }
    return bakedModel(fence);
    };
    scatterGLB(group, railing(10), barriers, { shadows: false, grounded: false, chunk: 100, far: railing(5), lods: (group.userData.lods ||= []) });
    const trio = P.trioEletrico();
    place(trio, terrain, terrain.length * 0.5, ROAD_HALF + 8);
    group.add(trio);
    // bunting
    // every string of flags is one mesh
    const strings = [];
    for (let z = 20; z < terrain.length; z += 18) {
      const g = new THREE.PlaneGeometry(ROAD_HALF * 2 + 6, 0.5);
      g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(terrain.cx(z), terrain.base(z) + 6, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), terrain.heading(z)), new THREE.Vector3(1, 1, 1)));
      strings.push(g);
    }
    group.add(new THREE.Mesh(mergeGeometries(strings), new THREE.MeshBasicMaterial({ map: bunting(), transparent: true, side: THREE.DoubleSide, alphaTest: 0.4 })));
    // party light chains under the flags: emissive bulbs the night bloom turns into a glow
    const bulbs = [], colors = [0xffd23f, 0xff4fa3, 0x4fd0ff, 0x7cfc9a, 0xff7a1a];
    for (let z = 20; z < terrain.length; z += 18) for (let k = -10; k <= 10; k++) {
      const u = k * (ROAD_HALF + 3) / 10, x = terrain.xAt(u, z);
      bulbs.push({ p: new THREE.Vector3(x, terrain.base(z) + 5.55 - (1 - (k / 10) ** 2) * 0.6, z), c: colors[(k + 20 + Math.round(z)) % colors.length] });
    }
    const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), bulbs.length);
    const bm = new THREE.Matrix4(), bc = new THREE.Color();
    bulbs.forEach((b, i) => { bulbMesh.setMatrixAt(i, bm.makeTranslation(b.p.x, b.p.y, b.p.z)); bulbMesh.setColorAt(i, bc.set(b.c).multiplyScalar(3)); });
    group.add(bulbMesh);
    // revellers lining both sides of the street: photo cut-outs facing the road
    for (const [img, side] of [[crowd1, 1], [crowd2, -1], [crowd2, 1], [crowd1, -1]]) {
      const tex = new THREE.TextureLoader().load(img); tex.colorSpace = THREE.SRGBColorSpace;
      const card = new THREE.Group();
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(608 / 320, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, emissive: theme.time === 'night' ? 0x5a5a5a : 0x1c1c22, emissiveMap: tex })); // lit by the party at night
      card.add(plane);
      const spots = [];
      for (let z = 30 + (side > 0 ? 0 : 11) + (img === crowd2 ? 23 : 0); z < terrain.length - 20; z += 46) spots.push({ x: terrain.xAt(side * (ROAD_HALF + 2.2 + rnd() * 1.5), z), y: terrain.height(terrain.xAt(side * (ROAD_HALF + 2.5), z), z), z, rot: terrain.heading(z) + (side > 0 ? -Math.PI / 2 : Math.PI / 2), scale: 0.95 + rnd() * 0.15 });
      scatterGLB(group, card, spots, { height: 1.75, shadows: false });
    }
  }
  clearIpes(group);
  clearBoards(group, boards);
  consolidate(group, { chunk: quality.shadows > 1 ? 600 : 1200 });
  // on medium the sun's shadow pass draws only what moves (cars, people): scenery casting would
  // send the whole roadside through the scene a second time
  if (quality.shadows < 2) group.traverse(o => { o.castShadow = false; });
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
      const tint = seg.type === 'flood' ? [0.7, 0.65, 0.5] : [1, 1, 1]; // dirt and mud: roadSurface
      r += (tint[0] - 1) * fade; g += (tint[1] - 1) * fade; b += (tint[2] - 1) * fade;
    }
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
  }
  return col;
}

// Per-vertex unpaved amount (x dirt, y mud, z wheel-track) for the road shader: whole routes marked
// `surface: 'dirt'`, and the dirt/mud stretches, faded in over 8 m with a ragged edge.
function roadSurface(terrain, s, cols, route) {
  const out = new Float32Array((s.pos.length / 3) * 3);
  for (let i = 0; i < s.pos.length / 3; i++) {
    const z = s.pos[i * 3 + 2], u = cols[i % cols.length];
    let dirt = route.surface === 'dirt' ? 1 : 0, mud = 0;
    const seg = terrain.segmentAt(z);
    if (seg && (seg.type === 'dirt' || seg.type === 'mud')) {
      const edge = 8 + Math.sin(u * 1.7 + z * 0.3) * 3;
      const fade = Math.max(0, Math.min(1, (z - seg.z0) / edge, (seg.z1 - z) / edge));
      if (seg.type === 'dirt') dirt = Math.max(dirt, fade); else { mud = fade; dirt = Math.max(dirt, fade * 0.6); }
    }
    // compacted wheel tracks in both lanes (darker, smoother earth)
    let rut = 0;
    for (const lane of [-2.2, 2.2]) for (const side of [-0.85, 0.85]) rut = Math.max(rut, Math.exp(-((u - lane - side) ** 2) / 0.09));
    out[i * 3] = dirt; out[i * 3 + 1] = mud; out[i * 3 + 2] = rut;
  }
  return out;
}

// Set pieces on the horizon, one per route that has a postcard: the Basílica de Aparecida's
// dome and tower, the Cristo Redentor lit on its peak above a night-time Rio, or the white dunes
// and blue lagoons of the Lençóis on both sides of the road.
// The dunes are laid out before the palms and shrubs, which stand on them.
function planDunes(terrain, rnd) {
  const list = [];
  for (let z = terrain.start + 40; z < terrain.end; z += 45 + rnd() * 40) for (const side of [-1, 1]) {
    if (rnd() < 0.2) continue;
    const u = side * (38 + rnd() * 70);
    list.push({ side, z, u, geo: mound(terrain, u, z, { yaw: rnd() * 3, rx: 45 + rnd() * 60, rz: 24 + rnd() * 30, h: 6 + rnd() * 9 }) });
  }
  return list;
}

// White sand out of the red earth scan: what its grey levels are multiplied by. Kept below paper
// white, so that the sun on it leaves room for ripples and the lee sides of the dunes.
const sandTint = theme => { const a = photoSet('laterite').avg; return new THREE.Color(theme.ground).multiplyScalar(0.74 / (a.r * 0.2126 + a.g * 0.7152 + a.b * 0.0722)); };

function landmark(kind, terrain, rnd, night, plan, ground) {
  const g = new THREE.Group();
  const L = terrain.length;
  const flat = (color, opts = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...opts });
  if (kind === 'basilica') {
    g.add(basilica(terrain, rnd, ground));
  } else if (kind === 'cristo') {
    // far off, above the fog: the peak is fogged, the floodlit statue is not
    const z = L * 0.65, x = terrain.cx(z) - 420;
    // Corcovado: a steep granite hump, a silhouette on the sky (lumpy profile, not a cone)
    const prof = [[210, 0], [170, 40], [120, 95], [80, 145], [50, 182], [26, 205], [10, 214], [0, 216]].map(([r, y]) => new THREE.Vector2(r, y));
    const rg = new THREE.LatheGeometry(prof, 14), rp = rg.attributes.position;
    for (let i = 0; i < rp.count; i++) { const y = rp.getY(i), a = Math.atan2(rp.getZ(i), rp.getX(i)), w = 1 + 0.12 * Math.sin(a * 3 + y * 0.02) + 0.07 * Math.sin(a * 7); if (y < 210) { rp.setX(i, rp.getX(i) * w); rp.setZ(i, rp.getZ(i) * w * 0.75); } }
    rg.computeVertexNormals();
    const rock = new THREE.Mesh(rg, flat(0x1a2330, { fog: false }));
    g.add(rock);
    const statue = cristo(); statue.position.y = 218;
    statue.rotation.y = 0.15; // arms open across the road ahead
    statue.scale.setScalar(2);
    g.add(statue);
    g.position.set(x, terrain.base(z) - 40, z);
    // modelled for ~450 m away; the race keeps it at a share of the view distance, abeam and
    // ahead of the player (no parallax: it reads as far beyond the city)
    g.userData.follow = { dx: -0.3, dz: 1.05, size: 450, drop: 122 };
  } else if (kind === 'dunes') {
    // dune fields beyond the shoulders, lagoons of rain water caught between them
    const sand = wettable(flat(0xffffff, { color: new THREE.Color(ground.userData.sand), roughness: 1 }), { puddles: false, macro: 0.2, gloss: 0.6, ripples: true });
    const water = new THREE.MeshStandardMaterial({ color: 0x2f8fb8, roughness: 0.08, metalness: 0.2 });
    const dunes = [], pools = [];
    for (const d of plan) {
      dunes.push(d.geo);
      if (rnd() < 0.55) pools.push(mound(terrain, d.u + d.side * (22 + rnd() * 10), d.z + 25, { rx: 9 + rnd() * 12, rz: 6 + rnd() * 8, lift: 0.15 }));
    }
    for (const [list, m] of [[dunes, sand], [pools, water]]) {
      if (!list.length) continue;
      const o = new THREE.Mesh(mergeGeometries(list), m);
      o.receiveShadow = true;
      g.add(o);
    }
  }
  return g;
}

export function place(obj, terrain, z, u, yaw = 0) {
  const x = terrain.xAt(u, z);
  obj.position.set(x, terrain.height(x, z), z);
  obj.rotation.y = terrain.heading(z) + yaw;
  return obj;
}

// A farm's way in: two trunks, a beam with the name on a board, and the gate left open.
function farmGate(text) {
  const g = new THREE.Group(), add = (hex, w, h, d, x, y, z) => { const b = P.box(w, h, d, hex); b.position.set(x, y, z); g.add(b); return b; };
  for (const s of [-1, 1]) add(0x5d4632, 0.34, 4.6, 0.34, s * 2.6, 2.1, 0);
  add(0x5d4632, 6.4, 0.3, 0.3, 0, 4.4, 0);
  const leaf = new THREE.Group();
  for (let i = 0; i < 5; i++) { const b = P.box(2.3, 0.12, 0.05, 0xd8d0bf); b.position.set(1.15, 0.3 + i * 0.25, 0); leaf.add(b); }
  const brace = P.box(2.45, 0.1, 0.06, 0xd8d0bf); brace.position.set(1.15, 0.8, 0.02); brace.rotation.z = 0.42; leaf.add(brace);
  leaf.position.set(-2.4, 0, 0); leaf.rotation.y = 1.15; g.add(leaf);
  mergePlain(g);
  for (const s of [0, Math.PI]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.72), new THREE.MeshStandardMaterial({ map: signTexture(text, { bg: '#6b4a30', fg: '#f3e7c8', w: 768, h: 120 }), roughness: 0.9 }));
    board.rotation.y = s; board.position.set(0, 3.8, s ? -0.04 : 0.04); g.add(board);
  }
  return g;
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

// Clusters that make the roadside read as lived-in, every ~130-200 m on alternating sides: a
// borracharia (stacked tyres, drum, gas cylinder, crates and its hand-painted sign), a rusted
// pickup left to die, a utility box with crates. Each model is scattered once for all clusters.
function setPieces(group, terrain, rnd, props, theme, shadows) {
  const out = { tyre: [], tyreUp: [], barrel: [], gas: [], crate: [], wreck: [], box: [] };
  const at = (u, z, rot, scale = 1) => { const x = terrain.xAt(u, z); return { x, y: terrain.height(x, z) - 0.02, z, rot, scale }; };
  let side = rnd() < 0.5 ? -1 : 1;
  for (let z = 90; z < terrain.length - 40; z += 130 + rnd() * 70) {
    side = -side;
    const h = terrain.heading(z), face = h + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    const farm = !!terrain.farm; // everything stands on the road's side of the fence
    if (terrain.creeks?.some(c => Math.abs(c.z - z) < c.reach + 6)) continue;
    const u0 = side * (ROAD_HALF + (farm ? 3.2 + rnd() : 4 + rnd() * 2));
    const kind = theme.roadside === 'jungle' ? (rnd() < 0.5 ? 'wreck' : 'stand') : ['borracharia', 'wreck', 'stand', 'borracharia'][Math.floor(rnd() * 4)];
    if (kind === 'borracharia') {
      for (let st = 0; st < 3; st++) {
        const du = side * st * 0.9, dz = (rnd() - 0.5) * 0.4;
        const n = 3 + Math.floor(rnd() * 4);
        for (let k = 0; k < n; k++) { const p = at(u0 + du, z + dz + st * 0.3, rnd() * 6.28); p.y += k * 0.24; out.tyre.push(p); }
      }
      for (let k = 0; k < 3; k++) out.tyreUp.push(at(u0 + side * 2.6, z - 1.2 + k * 0.45, face + Math.PI / 2));
      out.barrel.push(at(u0 - side * 0.8, z + 1.6, rnd() * 6.28));
      out.gas.push(at(u0 + side * 1.8, z + 1.5, rnd() * 6.28));
      out.crate.push(at(u0 + side * 0.6, z - 2, face), at(u0 + side * 0.6, z - 2, face + 0.3));
      out.crate[out.crate.length - 1].y += 0.55;
      const sign = P.signPost('BORRACHARIA 24H', { bg: '#f4f1e8', fg: '#c1121f', w: 2.8, h: 0.9, poleH: 1.6 });
      place(sign, terrain, z + 3, u0 - side * 1.6);
      sign.rotation.y = face + Math.PI;
      group.add(sign);
    } else if (kind === 'wreck') {
      out.wreck.push(at(side * (ROAD_HALF + (terrain.clearings ? 5 + rnd() * 1.5 : farm ? 4.2 : 6 + rnd() * 4)), z, face + (rnd() - 0.5) * 0.8));
    } else {
      out.box.push(at(u0, z, face + Math.PI));
      out.crate.push(at(u0 + side * 1.2, z + 1.2, rnd() * 6.28), at(u0 + side * 1.2, z + 2.1, rnd() * 6.28));
      out.gas.push(at(u0 - side * 0.6, z - 1.3, rnd() * 6.28));
    }
  }
  scatterGLB(group, props.ph_old_tyre, out.tyre, { length: 0.75, pitch: Math.PI / 2, shadows });
  scatterGLB(group, props.ph_old_tyre, out.tyreUp, { length: 0.75, shadows });
  scatterGLB(group, props.ph_barrel_03, out.barrel, { height: 0.9, shadows });
  scatterGLB(group, props.ph_propane_tank, out.gas, { height: 0.75, shadows });
  scatterGLB(group, props.ph_wooden_crate_01, out.crate, { height: 0.55, shadows });
  scatterGLB(group, props.rustypickup, out.wreck, { length: 5.2, shadows });
  scatterGLB(group, props.ph_utility_box_01, out.box, { height: 1.6, shadows });
}

// Potholes as decals laid on the road mesh's own triangles, so that no part of the road covers
// them. The outline is a noise field, not a circle; inside it a short ray march finds the broken
// edge of the asphalt layer, so its thickness shows on the far side and hides on the near one. The
// floor is gravel and red earth, the rim is chipped, cracks run out into the lane and the wider
// holes hold muddy water. All potholes of the route are one merged mesh, one draw call.
const HOLE_REACH = 1.75; // the decal's half size, in hole radii
function potholeDecals(group, terrain, dz, cols, unpaved) {
  // the widest last: where holes run into each other its floor covers the edges of the others
  const holes = terrain.features.filter(f => f.type === 'pothole').sort((a, b) => a.r - b.r);
  if (!holes.length) return;
  const pos = [], uv = [], local = [], info = [], idx = [];
  for (const f of holes) {
    const base = pos.length / 3, sz = 1 / Math.sqrt(f.sz || 1), seed = (f.z * 0.137 + 7) % 1;
    // most of the wide ones have been collecting rain
    const water = f.water ? 1 : f.r > 0.8 && seed < 0.6 ? 0.55 : 0;
    const ru = HOLE_REACH * f.r, rz = ru * sz;
    const patch = roadPatch(terrain, dz, cols, f.u - ru, f.u + ru, f.z - rz, f.z + rz);
    for (let i = 0; i < patch.at.length; i += 2) {
      const u = patch.at[i], z = patch.at[i + 1], a = (u - f.u) / f.r, b = (z - f.z) / (f.r * sz), k = i / 2 * 3;
      pos.push(patch.pos[k], patch.pos[k + 1] + 0.012, patch.pos[k + 2]);
      uv.push(a * f.r / 1.3 + seed, b * f.r * sz / 1.3);
      // off the asphalt there is nothing to break
      local.push(a, b, Math.abs(u) + (unpaved(f.z) ? 100 : 0)); // +100: a hole in an earth road, no asphalt to show
      info.push(water + (f.painted ? 2 : 0), f.r, seed, terrain.heading(f.z));
    }
    for (const i of patch.idx) idx.push(base + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('local', new THREE.Float32BufferAttribute(local, 3));
  g.setAttribute('hole', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  const dirt = photoSet('laterite');
  const mat = new THREE.MeshStandardMaterial({ map: dirt.map, normalMap: dirt.normal, roughness: 0.95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -10 });
  const tNoise = puddleMask();
  mat.onBeforeCompile = sh => {
    sh.uniforms.tNoise = { value: tNoise };
    sh.uniforms.uWet = surfaceUniforms.uWet;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 hole; attribute vec3 local; varying vec4 vHole; varying vec3 vLocal; varying vec3 vHoleW;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvHole = hole; vLocal = local; vHoleW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tNoise; uniform float uWet; varying vec4 vHole; varying vec3 vLocal; varying vec3 vHoleW;
        float gFloor; float gWater;
        float holeWater() { return mod(vHole.x, 2.0); } // +2 marks a hole the neighbours painted
        const float EDGE = 0.80;
        float noiseAt(vec2 p) { return textureLod(tNoise, p, 0.0).r; }
        // distance from the middle with the coastline of a broken edge: bays, then teeth
        float outline(vec2 q) {
          vec2 s = vec2(vHole.z * 5.3, vHole.z * 2.7);
          return length(q) + (noiseAt(q * 0.13 + s) - 0.5) * 0.95 + (noiseAt(q * 0.5 + s) - 0.5) * 0.3;
        }
        vec2 rand2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
        // cracks between the plates of tired asphalt: thin where two cells meet
        float plates(vec2 p) {
          vec2 c = floor(p), f = fract(p); float a = 8.0, b = 8.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vec2(float(x), float(y)); float d = length(o + rand2(c + o + floor(vHole.z * 91.0)) - f);
            if (d < a) { b = a; a = d; } else b = min(b, d);
          }
          return b - a;
        }
        // pebbles: x = height of the dome here, y and z = random numbers of this stone
        vec3 stones(vec2 p) {
          vec2 c = floor(p); vec3 best = vec3(0.0);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = c + vec2(float(x), float(y)), r = rand2(o + 31.0), d = p - o - 0.2 - 0.6 * r, k = rand2(o + 77.0);
            d *= mat2(cos(k.x * 6.0), -sin(k.x * 6.0), sin(k.x * 6.0), cos(k.x * 6.0)); d.x *= 1.35;
            d += 0.09 * vec2(sin(d.y * 11.0 + k.x * 9.0), sin(d.x * 13.0 + k.y * 9.0)); // broken, not round
            float h = 1.0 - dot(d, d) / (0.04 + 0.16 * k.y * k.y); // lit from one side
            if (h > best.x) best = vec3(clamp(h + d.x * 0.5, 0.01, 1.0), r.x, k.x);
          }
          return best;
        }`)
      .replace('#include <map_fragment>', `
        float earth = step(50.0, vLocal.z);
        if (vLocal.z - earth * 100.0 > ${ROAD_HALF.toFixed(1)}) discard;
        vec2 q = vLocal.xy;
        float e = outline(q);
        vec3 dirtC = texture2D(map, vMapUv).rgb;
        float grain = texture2D(tNoise, vMapUv * 2.3).r, fine = texture2D(tNoise, vMapUv * 7.0).r;
        vec3 col; float a = 1.0;
        gFloor = 0.0; gWater = 0.0;
        if (e < EDGE) {
          // look into the hole: where does the view ray meet the asphalt's broken edge?
          vec3 v = normalize(vHoleW - cameraPosition);
          float ch = cos(vHole.w), shh = sin(vHole.w), thick = 0.05 + 0.05 * min(vHole.y, 1.6);
          vec2 stepQ = vec2(v.x * ch - v.z * shh, v.z) / (max(-v.y, 0.15) * vHole.y) * thick / 6.0;
          float hit = -1.0; vec2 p = q;
          for (int i = 1; i <= 6; i++) { p += stepQ; if (outline(p) > EDGE) { hit = float(i) / 6.0; break; } }
          if (hit > 0.0) {
            // the cut face: black binder on top, paler base course with stones under it
            col = mix(vec3(0.030, 0.029, 0.029), vec3(0.17, 0.135, 0.10), smoothstep(0.35, 0.75, hit + (fine - 0.5) * 0.6)) * (0.6 + fine * 0.8);
            col = mix(col, dirtC * vec3(0.55, 0.5, 0.45) * (0.6 + fine * 0.8), earth);
          } else {
            float f = outline(p);
            gFloor = 1.0;
            // packed earth: the photo's colour only, its own pattern would read as tiles
            vec3 soil = textureLod(map, vMapUv * 0.37, 4.0).rgb;
            vec2 m = p * vHole.y;
            col = mix(soil * vec3(0.95, 0.88, 0.76), vec3(dot(soil, vec3(0.33))) * vec3(1.0, 0.92, 0.8), 0.45 - earth * 0.3) * (0.45 + grain * 0.5 + fine * 0.55);
            // loose stones of the base course, big ones sparse, small ones gathered towards the edge
            float heap = smoothstep(0.55, 0.05, EDGE - f);
            for (int i = 0; i < 2; i++) {
              vec3 s = stones(m * (i == 0 ? 7.0 : 15.0) + float(i) * 9.0);
              float there = step(i == 0 ? 0.86 : 0.74, s.y + heap * 0.34);
              col = mix(col, mix(soil * 0.8, vec3(0.105, 0.097, 0.086), 0.45 + 0.5 * s.z) * (0.4 + 0.75 * s.x), there * smoothstep(0.0, 0.3, s.x) * (0.9 - earth * 0.5));
            }
            col *= mix(0.32, 1.0, smoothstep(0.0, 0.3, EDGE - f)) * (1.0 - 0.18 * smoothstep(0.25, 0.7, EDGE - f)); // shaded under the edge, hollow in the middle
            // standing water: its own shoreline, damp earth around it
            float shore = length(p - vec2(0.12, -0.08)) + (noiseAt(p * 0.22 + vHole.z * 9.0) - 0.5) * 1.1;
            float level = max(holeWater(), uWet * 0.7) * 0.85;
            col *= mix(1.0, 0.5, step(0.01, level) * (1.0 - smoothstep(level, level + 0.22, shore)));
            gWater = step(0.01, level) * (1.0 - smoothstep(level - 0.05, level, shore));
            col = mix(col, vec3(0.085, 0.052, 0.028), gWater * 0.85);
          }
          col *= 1.0 - uWet * 0.35 * (1.0 - gWater);
        } else {
          float out1 = e - EDGE;
          float line = plates(q * vHole.y * 2.6 + vHole.z * 40.0);
          float crack = (1.0 - smoothstep(0.02, 0.075, line)) * (1.0 - smoothstep(0.1, 0.62, out1 + (grain - 0.5) * 0.7));
          crack *= 1.0 - earth * 0.45;
          float chip = (1.0 - earth) * (1.0 - smoothstep(0.0, 0.09, out1)) * smoothstep(0.45, 0.6, fine);
          float dust = (1.0 - smoothstep(0.0, 0.55, out1)) * smoothstep(0.42, 0.68, grain) * 0.5 * (1.0 - uWet);
          col = mix(vec3(0.17, 0.12, 0.085), vec3(0.19, 0.18, 0.165) * (0.6 + fine * 0.7), chip);
          col = mix(col, vec3(0.012), crack);
          // the neighbours' warning: a ring of spray paint around the hole, worn by the tyres
          float ring = step(2.0, vHole.x) * (1.0 - earth) * smoothstep(0.18, 0.2, out1) * (1.0 - smoothstep(0.235, 0.265, out1)) * smoothstep(0.55, 0.8, fine * 0.6 + grain * 0.9);
          col = mix(col, vec3(0.78, 0.74, 0.62), ring * (1.0 - crack));
          a = max(max(crack * 0.9, ring * 0.92), max(chip * 0.8, dust)) * (1.0 - smoothstep(1.5, 1.72, max(abs(q.x), abs(q.y))));
          if (a < 0.02) discard;
        }
        diffuseColor = vec4(col, a);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.09, gWater);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(nonPerturbedNormal, normal, gFloor * 0.3 * (1.0 - gWater)));');
  };
  mat.customProgramCacheKey = () => 'pothole';
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  m.renderOrder = 1; // over the patches and cracks
  group.add(m);
}

// ---- surface wear: patches, cracks, tyre shreds, roadkill ----
// One canvas atlas, four cells: fresh tar patch, old grey patch, alligator cracking, a long tear.
// Drawn into an alpha mask so the asphalt shows through around them.
let wearAtlas = null;
function wearTexture() {
  if (wearAtlas) return wearAtlas;
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N * 2;
  const ctx = c.getContext('2d');
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ragged = (x0, y0, w, h, inset) => {
    ctx.beginPath();
    const pts = [];
    for (let i = 0; i < 36; i++) {
      const t = i / 36, side = Math.floor(t * 4), f = (t * 4) % 1;
      const j = () => (rnd() - 0.5) * inset;
      const p = [[x0 + f * w, y0], [x0 + w, y0 + f * h], [x0 + w - f * w, y0 + h], [x0, y0 + h - f * h]][side];
      pts.push([p[0] + j(), p[1] + j()]);
    }
    pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
    ctx.closePath();
  };
  // cell 0: fresh, glossy-black tar patch with a lighter sealed seam
  ragged(30, 30, N - 60, N - 60, 26); ctx.fillStyle = '#0d0d0e'; ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = '#2e2d2b'; ctx.stroke();
  for (let i = 0; i < 1600; i++) { ctx.fillStyle = `rgba(60,60,60,${rnd() * 0.5})`; ctx.fillRect(30 + rnd() * (N - 60), 30 + rnd() * (N - 60), 2, 2); }
  // cell 1: old grey patch, cracked at the joint
  ctx.save(); ctx.translate(N, 0);
  ragged(24, 24, N - 48, N - 48, 34); ctx.fillStyle = '#3c3b39'; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#141414'; ctx.stroke();
  for (let i = 0; i < 2500; i++) { const g = 40 + rnd() * 50; ctx.fillStyle = `rgba(${g},${g},${g - 4},0.6)`; ctx.fillRect(24 + rnd() * (N - 48), 24 + rnd() * (N - 48), 3, 3); }
  ctx.restore();
  // cell 2: alligator cracking: a jittered grid of polygons outlined in dark cracks
  ctx.save(); ctx.translate(0, N);
  ctx.strokeStyle = 'rgba(8,8,8,0.95)'; ctx.lineCap = 'round';
  const G = 9, cell = N / G, P = [];
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) P.push([i * cell + (rnd() - 0.5) * cell * 0.7, j * cell + (rnd() - 0.5) * cell * 0.7]);
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
    const a = P[j * (G + 1) + i], cx = a[0] - N / 2, cy = a[1] - N / 2, fade = 1 - Math.min(1, Math.hypot(cx, cy) / (N * 0.5));
    if (fade <= 0) continue;
    ctx.lineWidth = 1 + fade * 4;
    if (i < G) { const b = P[j * (G + 1) + i + 1]; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo((a[0] + b[0]) / 2 + (rnd() - 0.5) * 10, (a[1] + b[1]) / 2 + (rnd() - 0.5) * 10); ctx.lineTo(...b); ctx.stroke(); }
    if (j < G) { const b = P[(j + 1) * (G + 1) + i]; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo((a[0] + b[0]) / 2 + (rnd() - 0.5) * 10, (a[1] + b[1]) / 2 + (rnd() - 0.5) * 10); ctx.lineTo(...b); ctx.stroke(); }
  }
  ctx.restore();
  // cell 3: a long tear down the asphalt with branches
  ctx.save(); ctx.translate(N, N);
  ctx.strokeStyle = 'rgba(6,6,6,0.95)'; ctx.lineCap = 'round';
  const tear = (x, y, ang, len, w) => {
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < len; k += 14) {
      ang += (rnd() - 0.5) * 0.6; x += Math.cos(ang) * 14; y += Math.sin(ang) * 14; ctx.lineTo(x, y);
      if (rnd() < 0.08 && w > 2) { ctx.stroke(); tear(x, y, ang + (rnd() < 0.5 ? 1 : -1) * (0.6 + rnd()), len * 0.3, w * 0.5); ctx.beginPath(); ctx.moveTo(x, y); }
    }
    ctx.stroke();
  };
  tear(N / 2, 10, Math.PI / 2, N * 0.95, 6);
  ctx.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  wearAtlas = t;
  return t;
}

function wearDecals(group, terrain, quality) {
  const flat = terrain.decals.filter(d => ['patch', 'alligator', 'tear'].includes(d.kind));
  if (flat.length) {
    const pos = [], uv = [], idx = [], N = 6;
    for (const d of flat) {
      const cellX = d.kind === 'patch' ? (d.fresh ? 0 : 0.5) : d.kind === 'alligator' ? 0 : 0.5;
      const cellY = d.kind === 'patch' ? 0.5 : 0;
      const base = pos.length / 3, cr = Math.cos(d.rot), sr = Math.sin(d.rot);
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const a = (i / N - 0.5) * d.w, b = (j / N - 0.5) * d.l;
        const u = d.u + a * cr - b * sr, z = d.z + a * sr + b * cr;
        pos.push(terrain.xAt(u, z), terrain.heightLocal(u, z) + 0.01, z);
        uv.push(cellX + (i / N) * 0.5, cellY + (j / N) * 0.5);
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = base + j * (N + 1) + i, b = a + 1, c = a + N + 1, e = c + 1;
        idx.push(a, c, b, b, c, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: wearTexture(), transparent: true, alphaTest: 0.05, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }));
    m.receiveShadow = true;
    group.add(m);
  }
  const lists = { tyre: [], roadkill: [], urubu: [] };
  for (const d of terrain.decals) if (lists[d.kind]) {
    const x = terrain.xAt(d.u, d.z);
    lists[d.kind].push({ x, y: terrain.heightLocal(d.u, d.z) + 0.005, z: d.z, rot: d.rot, scale: 0.85 + d.seed * 0.4 });
  }
  scatter(group, P.tyreShred(), lists.tyre, { shadows: false });
  scatter(group, P.roadkill(), lists.roadkill, { shadows: false, smooth: true });
  scatter(group, P.urubu(), lists.urubu, { shadows: quality.shadows > 1, smooth: true });
}

// Speed bumps: a strip following the hump with crisp, worn yellow/black chevrons when painted,
// a band of fresher, rougher asphalt otherwise.
let bumpTex = null;
function bumpTexture() {
  if (bumpTex) return bumpTex;
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const ctx = c.getContext('2d');
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // top half: painted chevrons; bottom half: plain fresher asphalt
  ctx.fillStyle = '#1c1c1d'; ctx.fillRect(0, 0, 1024, 64);
  for (let x = -64; x < 1024 + 64; x += 64) {
    ctx.fillStyle = '#f2c230';
    ctx.beginPath(); ctx.moveTo(x, 64); ctx.lineTo(x + 32, 0); ctx.lineTo(x + 64, 0); ctx.lineTo(x + 32, 64); ctx.closePath(); ctx.fill();
  }
  for (let i = 0; i < 2600; i++) { ctx.fillStyle = `rgba(30,30,30,${0.35 + rnd() * 0.5})`; ctx.fillRect(rnd() * 1024, rnd() * 64, 1 + rnd() * 4, 1 + rnd() * 3); } // worn paint
  ctx.fillStyle = '#2f2f31'; ctx.fillRect(0, 64, 1024, 64);
  for (let i = 0; i < 3000; i++) { const g = 30 + rnd() * 40; ctx.fillStyle = `rgba(${g},${g},${g},0.7)`; ctx.fillRect(rnd() * 1024, 64 + rnd() * 64, 2, 2); }
  bumpTex = new THREE.CanvasTexture(c);
  bumpTex.colorSpace = THREE.SRGBColorSpace;
  bumpTex.anisotropy = 8;
  return bumpTex;
}

function bumpDecals(group, terrain) {
  const bumps = terrain.features.filter(f => f.type === 'bump');
  if (!bumps.length) return;
  const NU = 20, NZ = 6, pos = [], uv = [], idx = [];
  for (const f of bumps) {
    const base = pos.length / 3, half = ROAD_HALF - 0.15, v0 = f.painted ? 0.5 : 0;
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NU; i++) {
      const u = -half + (i / NU) * half * 2, z = f.z + (j / NZ - 0.5) * f.w * 1.6;
      pos.push(terrain.xAt(u, z), terrain.heightLocal(u, z) + 0.012, z);
      uv.push(i / NU, v0 + (j / NZ) * 0.5);
    }
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NU; i++) {
      const a = base + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: bumpTexture(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.receiveShadow = true;
  group.add(m);
  // broken asphalt chunks around the bigger potholes
  const chunks = [];
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const f of terrain.features) {
    if (f.type !== 'pothole' || f.minor || f.r < 0.7) continue;
    for (let k = 0, n = 5 + Math.floor(f.r * 8); k < n; k++) {
      const a = rnd() * Math.PI * 2, d = f.r * (0.85 + rnd() * rnd() * 1.3), u = f.u + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      if (Math.abs(u) > ROAD_HALF) continue;
      const x = terrain.xAt(u, z);
      chunks.push({ x, y: terrain.heightLocal(u, z), z, rot: rnd() * 6.28, scale: 0.3 + rnd() * rnd() * 1.3 });
    }
  }
  const chunk = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: 0x57544e, roughness: 0.95, flatShading: true }));
  rock.scale.set(1.3, 0.7, 0.9); rock.position.y = 0.02; chunk.add(rock);
  scatter(group, chunk, chunks, { shadows: false });
}

