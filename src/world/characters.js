// NPC characters. Two backends behind one interface ({ root, play(name), update(dt) }):
//  - Mixamo GLBs listed in assets/manifest.json (shared clips on one rig, tinted per variant)
//  - a procedural jointed figure with hand-keyed poses, used when no GLBs are present.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { box, cyl, sphere, mat } from './props.js';

const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21];
const SHIRT = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0xffd166, 0x06d6a0, 0xef476f, 0xffffff, 0x8338ec];
const PANTS = [0x1d3557, 0x333333, 0x6b4a2b, 0x2b4a2b, 0x4a4a6a, 0x8a6d3b];

const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];

// Mixamo library, filled by loadCharacterLibrary() when a manifest exists.
const lib = { bases: [], clips: new Map() };

export async function loadCharacterLibrary(manifest, loader) {
  if (!manifest?.characters?.length) return false;
  try {
    for (const c of manifest.characters) {
      const gltf = await loader.loadAsync(c.file);
      lib.bases.push(gltf.scene);
    }
    for (const a of manifest.animations || []) {
      const gltf = await loader.loadAsync(a.file);
      const clip = gltf.animations[0];
      if (clip) { clip.name = a.name; lib.clips.set(a.name, clip); }
    }
    return lib.bases.length > 0;
  } catch (e) {
    console.warn('Character GLBs failed, using procedural NPCs', e);
    lib.bases.length = 0;
    return false;
  }
}

// Clip names we look for, in order, per behaviour.
const CLIP_ALIASES = {
  idle: ['idle'], walk: ['walk', 'walking'], drunk: ['drunk_walk', 'drunk', 'drunk_idle'],
  wave: ['wave', 'waving'], offer: ['offer', 'offering', 'wave'], dance: ['dance', 'dancing', 'samba'],
  juggle: ['juggle', 'juggling', 'dance'], signal: ['signal', 'stop', 'wave'], dodge: ['dodge', 'jump', 'jumping'],
  sit: ['sit', 'sitting', 'idle'], cheer: ['cheer', 'cheering', 'wave'],
};

class SkinnedCharacter {
  constructor(base, rand) {
    this.root = skeletonClone(base);
    const shirt = new THREE.Color(pick(SHIRT, rand));
    this.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        o.material = o.material.clone();
        // tint clothing-ish materials for variety without new textures
        if (!/skin|body|head|eye|hair/i.test(o.material.name)) o.material.color.lerp(shirt, 0.55);
      }
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.current = null;
    this.extras = new THREE.Group();
    this.root.add(this.extras);
  }
  play(name) {
    if (this.name === name) return;
    this.name = name;
    let clip = null;
    for (const a of CLIP_ALIASES[name] || [name]) if ((clip = lib.clips.get(a))) break;
    if (!clip) return;
    const action = this.mixer.clipAction(clip);
    action.reset().fadeIn(0.2).play();
    if (name === 'dodge') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
    if (this.current && this.current !== action) this.current.fadeOut(0.2);
    this.current = action;
  }
  update(dt) { this.mixer.update(dt); }
}

class ProceduralCharacter {
  constructor(rand, opts = {}) {
    this.t = rand() * 10;
    const skin = pick(SKIN, rand), shirt = opts.shirt ?? pick(SHIRT, rand), pants = opts.pants ?? pick(PANTS, rand);
    const root = (this.root = new THREE.Group());
    const hips = (this.hips = new THREE.Group());
    hips.position.y = 0.92;
    root.add(hips);
    const torso = (this.torso = new THREE.Group());
    hips.add(torso);
    const chest = box(0.42, 0.55, 0.24, shirt); chest.position.y = 0.3; torso.add(chest);
    if (opts.belly ?? rand() < 0.35) { const b = sphere(0.2, shirt, 8); b.position.set(0, 0.2, 0.1); b.scale.set(1, 0.9, 0.7); torso.add(b); }
    const head = (this.head = new THREE.Group());
    head.position.y = 0.68; torso.add(head);
    const skull = sphere(0.15, skin, 8); skull.scale.y = 1.15; skull.position.y = 0.08; head.add(skull);
    for (const x of [-0.05, 0.05]) { const e = box(0.03, 0.03, 0.02, 0x111111); e.position.set(x, 0.11, 0.14); e.castShadow = false; head.add(e); }
    const hat = opts.hat ?? (rand() < 0.5 ? (rand() < 0.5 ? 'cap' : 'straw') : null);
    if (hat === 'cap') {
      const c = cyl(0.16, 0.16, 0.08, opts.hatColor ?? pick(SHIRT, rand), 10); c.position.y = 0.2; head.add(c);
      const brim = box(0.2, 0.02, 0.14, c.material.color.getHex()); brim.position.set(0, 0.17, 0.15); head.add(brim);
    } else if (hat === 'straw') {
      const b = cyl(0.3, 0.3, 0.03, 0xe0c27a, 12); b.position.y = 0.2; head.add(b);
      const t = cyl(0.14, 0.16, 0.14, 0xe0c27a, 10); t.position.y = 0.27; head.add(t);
    } else if (hat === 'police') {
      const c = cyl(0.17, 0.15, 0.1, 0x1b2a4a, 10); c.position.y = 0.22; head.add(c);
      const brim = box(0.2, 0.02, 0.12, 0x111111); brim.position.set(0, 0.18, 0.15); head.add(brim);
    } else {
      const hair = sphere(0.155, pick([0x2b1a0e, 0x111111, 0x6b4a2b, 0xd9b26b], rand), 8); hair.scale.set(1.02, 0.7, 1.02); hair.position.y = 0.15; head.add(hair);
    }
    this.arms = [-1, 1].map(s => {
      const sh = new THREE.Group(); sh.position.set(0.27 * s, 0.53, 0); torso.add(sh);
      const up = box(0.11, 0.3, 0.11, shirt); up.position.y = -0.14; sh.add(up);
      const el = new THREE.Group(); el.position.y = -0.3; sh.add(el);
      const lo = box(0.09, 0.28, 0.09, skin); lo.position.y = -0.14; el.add(lo);
      const hand = new THREE.Group(); hand.position.y = -0.3; el.add(hand);
      return { sh, el, hand };
    });
    this.legs = [-1, 1].map(s => {
      const hp = new THREE.Group(); hp.position.set(0.11 * s, 0, 0); hips.add(hp);
      const th = box(0.15, 0.45, 0.16, pants); th.position.y = -0.22; hp.add(th);
      const kn = new THREE.Group(); kn.position.y = -0.45; hp.add(kn);
      const sh = box(0.13, 0.42, 0.14, pants); sh.position.y = -0.21; kn.add(sh);
      const ft = box(0.14, 0.07, 0.24, 0x222222); ft.position.set(0, -0.44, 0.04); kn.add(ft);
      return { hp, kn };
    });
    this.extras = new THREE.Group();
    root.add(this.extras);
    this.name = 'idle';
  }

  play(name) { if (this.name !== name) { this.name = name; this.t0 = this.t; } }

  pose(p) {
    const [L, R] = this.arms, [LL, RL] = this.legs;
    L.sh.rotation.set(p.lax || 0, 0, p.laz || 0); R.sh.rotation.set(p.rax || 0, 0, p.raz || 0);
    L.el.rotation.x = p.lel || 0; R.el.rotation.x = p.rel || 0;
    LL.hp.rotation.x = p.llx || 0; RL.hp.rotation.x = p.rlx || 0;
    LL.kn.rotation.x = p.lkn || 0; RL.kn.rotation.x = p.rkn || 0;
    this.hips.position.y = 0.92 + (p.hy || 0);
    this.hips.rotation.set(p.hx || 0, p.hry || 0, p.hz || 0);
    this.torso.rotation.set(p.tx || 0, p.ty || 0, p.tz || 0);
    this.head.rotation.set(p.nx || 0, p.ny || 0, p.nz || 0);
  }

  update(dt) {
    this.t += dt;
    const t = this.t, s = Math.sin;
    switch (this.name) {
      case 'walk': {
        const w = t * 7;
        this.pose({ lax: s(w) * 0.6, rax: -s(w) * 0.6, llx: -s(w) * 0.6, rlx: s(w) * 0.6, lkn: Math.max(0, s(w + 1.5)) * 0.8, rkn: Math.max(0, -s(w + 1.5)) * 0.8, hy: Math.abs(s(w)) * 0.04 });
        break;
      }
      case 'drunk': {
        const w = t * 4.5;
        this.pose({ lax: s(w) * 0.5, rax: -0.3, raz: 0.9 + s(t * 2) * 0.3, rel: -1.4, llx: -s(w) * 0.5, rlx: s(w) * 0.5, lkn: Math.max(0, s(w + 1.5)) * 0.7, rkn: Math.max(0, -s(w + 1.5)) * 0.7, hz: s(t * 1.7) * 0.25, tz: s(t * 1.3 + 1) * 0.2, nz: s(t * 2.1) * 0.35, nx: 0.2 });
        break;
      }
      case 'wave':
        this.pose({ raz: 2.6 + s(t * 9) * 0.35, rel: -0.3, laz: -0.15, nz: s(t * 2) * 0.1 });
        break;
      case 'offer':
        this.pose({ rax: -1.3 + s(t * 3) * 0.15, rel: -0.2, laz: -0.2 + s(t * 6) * 0.1, ny: s(t * 1.5) * 0.5, hy: Math.abs(s(t * 3)) * 0.02 });
        break;
      case 'dance': {
        const w = t * 8;
        this.pose({ laz: -2.2 + s(w) * 0.6, raz: 2.2 + s(w + 1) * 0.6, lel: -0.6, rel: -0.6, hz: s(w * 0.5) * 0.25, hry: s(w * 0.25) * 0.6, llx: s(w) * 0.5, rlx: -s(w) * 0.5, lkn: 0.4 + s(w) * 0.3, rkn: 0.4 - s(w) * 0.3, hy: -0.05 + Math.abs(s(w)) * 0.08, nz: s(w) * 0.2 });
        break;
      }
      case 'juggle': {
        this.pose({ lax: -1.1 + s(t * 10) * 0.3, rax: -1.1 - s(t * 10) * 0.3, lel: -0.6, rel: -0.6, nx: -0.4 });
        const balls = this.extras.userData.balls;
        if (balls) balls.forEach((b, i) => {
          const ph = (t * 1.6 + i / balls.length) % 1;
          b.position.set(Math.cos(ph * Math.PI * 2) * 0.28, 1.55 + Math.sin(ph * Math.PI) * 0.75, 0.35);
        });
        break;
      }
      case 'signal': {
        const phase = Math.floor(t / 2) % 2;
        this.pose({ raz: phase ? 1.6 : 2.8, rel: phase ? 0 : -0.2, rax: phase ? -1.5 : 0, laz: -0.1 + (phase ? 0 : s(t * 8) * 0.4) });
        break;
      }
      case 'dodge': {
        const k = Math.min(1, (t - (this.t0 || 0)) / 0.55);
        const jump = Math.sin(k * Math.PI);
        this.pose({ laz: -2.8, raz: 2.8, lel: -0.3, rel: -0.3, hy: jump * 0.7, llx: -0.9 * jump, rlx: 0.4 * jump, lkn: 1.4 * jump, rkn: 1.2 * jump, tx: -0.2, nx: -0.4 });
        break;
      }
      case 'sit':
        this.pose({ hy: -0.62, llx: -1.5, rlx: -1.5, lkn: 1.5, rkn: 1.5, lax: -0.3, rax: -0.6 + s(t * 2) * 0.3, rel: -1.4, ny: s(t * 0.7) * 0.4 });
        break;
      case 'cheer':
        this.pose({ laz: -2.7 + s(t * 10) * 0.2, raz: 2.7 - s(t * 10) * 0.2, hy: Math.abs(s(t * 6)) * 0.12 });
        break;
      default:
        this.pose({ laz: -0.1, raz: 0.1, nx: s(t * 0.8) * 0.05, ny: s(t * 0.5) * 0.3, hy: s(t * 1.6) * 0.008 });
    }
  }
}

// role: seller | performer | drunk | police | picnic | worker | reveler
export function createCharacter(role, rand, opts = {}) {
  let c;
  if (lib.bases.length) c = new SkinnedCharacter(pick(lib.bases, rand), rand);
  else {
    const o = {};
    if (role === 'police') Object.assign(o, { shirt: 0x1b2a4a, pants: 0x1b2a4a, hat: 'police', belly: rand() < 0.5 });
    if (role === 'worker') Object.assign(o, { shirt: 0xff7a1a, hat: 'cap', hatColor: 0xffd200 });
    if (role === 'seller') Object.assign(o, { hat: rand() < 0.6 ? 'cap' : 'straw' });
    c = new ProceduralCharacter(rand, o);
  }
  addAccessory(c, role, rand, opts);
  return c;
}

function addAccessory(c, role, rand, opts) {
  const ex = c.extras;
  if (role === 'seller') {
    const product = opts.product || pick(['water', 'biscoito', 'charger'], rand);
    let item;
    if (product === 'water') { item = box(0.45, 0.35, 0.3, 0xe8463a); const lid = box(0.47, 0.06, 0.32, 0xffffff); lid.position.y = 0.2; item.add(lid); }
    else if (product === 'biscoito') { item = new THREE.Group(); for (let i = 0; i < 5; i++) { const b = box(0.12, 0.25, 0.06, i % 2 ? 0x2f6fb5 : 0xf2f2f2); b.position.set(-0.24 + i * 0.12, 0, 0); item.add(b); } }
    else { item = new THREE.Group(); for (let i = 0; i < 6; i++) { const w = box(0.03, 0.4, 0.03, [0xffffff, 0x111111, 0xff3366][i % 3]); w.position.set(-0.15 + i * 0.06, 0, 0); item.add(w); } }
    item.position.set(0.3, 1.25, 0.3);
    ex.add(item);
    ex.userData.product = product;
  } else if (role === 'performer' && opts.kind !== 'dancer') {
    ex.userData.balls = [];
    for (let i = 0; i < 3; i++) { const b = sphere(0.07, [0xff3355, 0xffdd22, 0x22ccff][i], 6); ex.add(b); ex.userData.balls.push(b); }
  } else if (role === 'drunk') {
    const bottle = cyl(0.035, 0.045, 0.25, 0x3c7a3c, 6, { roughness: 0.2 });
    bottle.position.set(0.42, 1.55, 0.15);
    ex.add(bottle);
  } else if (role === 'police' || role === 'worker') {
    const paddle = new THREE.Group();
    const stick = cyl(0.02, 0.02, 0.5, 0x333333, 5); stick.position.y = 0.25; paddle.add(stick);
    const disc = cyl(0.22, 0.22, 0.03, role === 'worker' ? 0xd62828 : 0xff6a13, 12); disc.rotation.x = Math.PI / 2; disc.position.y = 0.6; paddle.add(disc);
    ex.add(paddle);
    paddle.position.set(0.55, 1.5, 0.1);
    ex.userData.paddle = disc;
  }
}
