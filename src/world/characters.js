// NPC characters. Two backends behind one interface ({ root, head, extras, play(name), update(dt) }):
//  - skinned GLBs listed in assets/manifest.json (Quaternius base bodies + the Universal Animation
//    Library, or Mixamo): shared clips on one rig, clothes painted per character in the shader
//  - a procedural jointed figure with hand-keyed poses, used when no GLBs are present.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { box, cyl, sphere } from './props.js';
import { hatMesh, helmetMesh, coolerBox, chargerBoard, biscuitBag, waterBottle, plasticChair, stopPaddle, trafficBaton } from './kit.js';
import { wear, prepare, ROLE_OUTFITS } from './wardrobe.js';

const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21];
// tints over the base bodies' own (tan) skin texture
const SKIN_TINT = [[1.05, 1, 0.98], [0.95, 0.86, 0.8], [0.8, 0.68, 0.6], [0.62, 0.5, 0.43], [0.45, 0.35, 0.3]];
const HAIR = [0x1b120c, 0x2a1a10, 0x3b2616, 0x1b120c, 0x5a3c22, 0x9a9a9a];
const SHIRT = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0xffd166, 0x06d6a0, 0xef476f, 0xffffff, 0x8338ec];
const PANTS = [0x1d3557, 0x333333, 0x6b4a2b, 0x2b4a2b, 0x4a4a6a, 0x8a6d3b];

const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];

// Mixamo library, filled by loadCharacterLibrary() when a manifest exists.
const lib = { bases: [], clips: new Map(), hair: new Map() };

// On night routes people get a faint glow of their own colours (the way street light and
// headlights would catch them), so they don't collapse into black silhouettes. Set per race.
let nightLift = 0;
export function setCharacterNight(on) { nightLift = on ? 0.22 : 0; }
function lift(m) {
  if (!nightLift || !m.emissive) return;
  m.emissive.copy(m.color).multiplyScalar(nightLift);
  if (m.map) m.emissiveMap = m.map;
}

export async function loadCharacterLibrary(manifest, loader) {
  if (!manifest?.characters?.length) return false;
  try {
    for (const c of manifest.characters) {
      const gltf = await loader.loadAsync(c.file);
      gltf.scene.userData.female = /female|woman/i.test(c.file);
      lib.bases.push(gltf.scene);
    }
    // hairstyles (static meshes modelled around the rest-pose head), attached to the head bone
    for (const [name, e] of Object.entries(manifest.props || {})) {
      if (!name.startsWith('hair_')) continue;
      const gltf = await loader.loadAsync(import.meta.env.BASE_URL + e.file).catch(() => null);
      if (gltf) lib.hair.set(name.slice(5), gltf.scene);
    }
    for (const a of manifest.animations || []) {
      const gltf = await loader.loadAsync(a.file);
      // a library file carries many named clips: register them all by their own names
      if (gltf.animations.length > 1) for (const clip of gltf.animations) lib.clips.set(clip.name, clip);
      else if (gltf.animations[0]) { const clip = gltf.animations[0]; clip.name = a.name; lib.clips.set(a.name, clip); }
    }
    return lib.bases.length > 0;
  } catch (e) {
    console.warn('Character GLBs failed, using procedural NPCs', e);
    lib.bases.length = 0;
    return false;
  }
}

// Cut and print the clothes a race will need while it loads. Returns one person per role, for the
// caller to compile shaders with.
export async function prepareCharacters(roles, rest, renderer) {
  if (!lib.bases.length) return [];
  const names = [...new Set(roles.flatMap(r => ROLE_OUTFITS[r] || []))], meshes = [];
  for (const b of lib.bases) b.traverse(o => { if (o.isSkinnedMesh && o.geometry.attributes.position.count > 3000) meshes.push(o); });
  // let the loading screen draw a few times a second, not after every garment
  let last = performance.now();
  const pause = async () => { if (performance.now() - last > 200) { await rest(); last = performance.now(); } };
  await prepare(meshes, names, nightLift, pause, t => renderer.initTexture(t));
  let n = 0;
  return roles.map(r => createCharacter(r, () => (n = (n * 16807 + 11) % 2147483647) / 2147483647).root);
}

// Clip names we look for, in order, per behaviour.
// (Mixamo-style names first, then the Universal Animation Library's)
const CLIP_ALIASES = {
  idle: ['idle', 'Idle_Loop'], walk: ['walk', 'walking', 'Walk_Loop'], drunk: ['drunk_walk', 'drunk', 'drunk_idle', 'Walk_Loop'],
  wave: ['wave', 'waving', 'Idle_Loop'], offer: ['offer', 'offering', 'Idle_Loop'], paddle: ['Idle_Loop'], dance: ['dance', 'dancing', 'samba', 'Dance_Loop'],
  juggle: ['juggle', 'juggling', 'Idle_Loop'], signal: ['signal', 'stop', 'Idle_Loop'],
  dodge: ['dodge', 'jump', 'jumping', 'Jump_Loop'], sit: ['sit', 'sitting', 'Sitting_Idle_Loop', 'idle'],
  cheer: ['cheer', 'cheering', 'Dance_Loop'], drive: ['drive', 'Driving_Loop', 'sit'],
};

// Where the hands go (metres, character space: +x is its left, +z ahead) in gestures the clip
// library has no animation for. `tilt` leans what the right hand holds.
const GESTURES = {
  wave: (t, s) => ({ r: [-0.42 + s(t * 7) * 0.1, 1.78, 0.22], tilt: [0, s(t * 7) * 0.35] }),
  offer: (t, s) => ({ r: [-0.34 + s(t * 1.7) * 0.05, 1.62 + s(t * 3) * 0.05, 0.42] }),
  show: (t, s) => ({ r: [-0.26 + s(t * 1.3) * 0.08, 1.12 + s(t * 2.6) * 0.03, 0.42] }),
  hold: () => ({ r: [-0.3, 1.18, 0.36] }),
  // stop (arm straight up), then wave the traffic on across the chest
  signal: (t, s) => { const k = THREE.MathUtils.smoothstep(Math.sin(t * 1.2), -0.25, 0.25); return { r: [-0.32 - 0.25 * (1 - k), 1.92 * k + (1.35 + s(t * 6) * 0.1) * (1 - k), 0.12 + 0.35 * (1 - k)], l: [0.42, 1.36, 0.42], tilt: [0, 0.9 * (1 - k)] }; },
  paddle: (t, s) => ({ r: [-0.4, 1.22 + s(t * 0.9) * 0.01, 0.28] }),
  cheer: (t, s) => ({ l: [0.4, 1.85 + s(t * 9) * 0.07, 0.1], r: [-0.4, 1.85 + s(t * 9 + 1.2) * 0.07, 0.1] }),
  juggle: (t, s) => ({ l: [0.2, 1.1 + s(t * 6.9) * 0.08, 0.38], r: [-0.2, 1.1 - s(t * 6.9) * 0.08, 0.38] }),
  drunk: (t, s) => ({ r: [-0.42 + s(t * 1.7) * 0.1, 1.45 + s(t * 2.3) * 0.12, 0.25], tilt: [0.2, 0.5 + s(t * 1.7) * 0.4] }),
  dodge: (t, s) => ({ l: [0.5, 1.82 + s(t * 22) * 0.06, 0.15], r: [-0.5, 1.82 - s(t * 22) * 0.06, 0.15] }),
};
const IK = Object.fromEntries(['S', 'E', 'W', 'T', 'n', 'a', 'b', 'goal'].map(k => [k, new THREE.Vector3()]));
IK.q = new THREE.Quaternion(); IK.pq = new THREE.Quaternion();

class SkinnedCharacter {
  constructor(base, rand, outfit = {}) {
    // the clone is normalised to a real height inside a wrapper, so callers can still scale root
    this.body = skeletonClone(base);
    this.body.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(this.body), k = 1.72 / (bb.max.y - bb.min.y || 1);
    this.body.scale.multiplyScalar(k);
    this.body.position.y = -bb.min.y * k;
    this.root = new THREE.Group();
    this.root.add(this.body);
    // skin in one of many Brazilian tones, clothes cut from the body (wardrobe.js)
    const tone = pick(SKIN_TINT, rand);
    this.hairColor = new THREE.Color(pick(HAIR, rand));
    const meshes = [];
    this.body.traverse(o => { if (o.isMesh) meshes.push(o); });
    for (const o of meshes) {
      o.frustumCulled = false; // skinned bounds don't follow the pose
      o.castShadow = false;
      o.material = o.material.clone();
      if (/hair/i.test(o.material.name)) o.material.color.copy(this.hairColor).multiplyScalar(0.6);
      else if (!/eye/i.test(o.material.name)) o.material.color.setRGB(...tone);
      lift(o.material);
      if (o.isSkinnedMesh && o.geometry.attributes.position.count > 3000) {
        const cloth = wear(o, outfit.wear, nightLift);
        cloth.castShadow = true; cloth.frustumCulled = false;
        o.castShadow = true;
      }
    }
    // head: a holder on the head bone in metres (the bone itself carries the model's scale)
    const bone = this.body.getObjectByName('Head') || this.body.getObjectByName('head') || this.body.getObjectByName('mixamorigHead');
    this.head = new THREE.Group();
    if (bone) {
      bone.updateMatrixWorld(true);
      const ws = new THREE.Vector3(); bone.getWorldScale(ws);
      this.head.scale.setScalar(k / (ws.y || 1));
      this.head.position.y = 0.08 / (ws.y || 1) * k;
      bone.add(this.head);
    } else this.root.add(this.head);
    const b = n => this.body.getObjectByName(n);
    this.limbs = [['_l', 1], ['_r', -1]].map(([e, side]) => ({ u: b('upperarm' + e), l: b('lowerarm' + e), h: b('hand' + e), side }));
    if (this.limbs.some(a => !a.u || !a.l || !a.h)) this.limbs = null;
    this.carried = [];
    this.t = rand() * 10;
    if (bone && lib.hair.size) this.addHair(bone, base.userData.female, rand, outfit.hat);
    this.mixer = new THREE.AnimationMixer(this.body);
    this.current = null;
    this.extras = new THREE.Group();
    this.root.add(this.extras);
  }

  // A hairstyle (and maybe a beard) in a random natural colour, carried by the head bone: the
  // meshes are in body space around the rest-pose head, so they get the inverse of that pose.
  addHair(bone, female, rand, hat) {
    const pickFrom = hat === 'helmet' ? [] : female ? (hat ? ['long', 'buzzedfemale'] : ['long', 'buns', 'buzzedfemale']) : (hat ? ['buzzed'] : ['simpleparted', 'buzzed', 'long', 'buzzed']);
    const styles = pickFrom.length ? [pickFrom[Math.floor(rand() * pickFrom.length)]] : [];
    if (!female && hat !== 'helmet' && rand() < 0.35) styles.push('beard');
    const color = this.hairColor;
    this.longHair = styles.includes('long');
    this.body.updateMatrixWorld(true);
    const toHead = bone.matrixWorld.clone().invert().multiply(this.body.matrixWorld);
    for (const st of styles) {
      const src = lib.hair.get(st);
      if (!src) continue;
      const h = src.clone(true);
      h.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.copy(color); o.castShadow = false; o.frustumCulled = false; } }); // hair adds nothing to a shadow but a draw call
      h.matrixAutoUpdate = false;
      h.matrix.copy(toHead);
      bone.add(h);
    }
  }
  // Hold an item in the right hand: kept upright, at an offset from the palm (metres).
  carry(item, at) { this.carried.push({ item, at: new THREE.Vector3(...at) }); }

  // Fix an item to a bone where it sits on the standing body (metres from the feet).
  wearOn(name, item, at) {
    const bone = this.body.getObjectByName(name);
    if (!bone) return;
    this.root.updateMatrixWorld(true);
    const m = new THREE.Matrix4().makeTranslation(...at).premultiply(this.root.matrixWorld).premultiply(bone.matrixWorld.clone().invert());
    m.decompose(item.position, item.quaternion, item.scale);
    bone.add(item);
  }

  // Bend one arm so the hand reaches a point given in the character's own space, elbow down and out.
  // (legs work the same way, with the knee's pole: `pole` in character space, `side` left out.)
  reach(arm, target, pole = null) {
    const { S, E, W, T, n, a, b: bv, q, pq } = IK;
    arm.u.getWorldPosition(S); arm.l.getWorldPosition(E); arm.h.getWorldPosition(W);
    this.root.localToWorld(T.copy(target));
    const l1 = S.distanceTo(E), l2 = E.distanceTo(W), d = THREE.MathUtils.clamp(S.distanceTo(T), 0.12, (l1 + l2) * 0.995);
    const dir = a.subVectors(T, S).normalize().clone();
    // elbow position from the two bone lengths, on the pole's side
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    (pole ? n.set(...pole) : n.set(arm.side * 0.7, -1, -0.25)).transformDirection(this.root.matrixWorld).projectOnPlane(dir).normalize();
    const elbow = bv.copy(S).addScaledVector(dir, along).addScaledVector(n, out).clone();
    const hand = S.clone().addScaledVector(dir, d);
    const aim = (bone, from, to) => {
      q.setFromUnitVectors(from.normalize(), to.normalize());
      bone.parent.getWorldQuaternion(pq);
      bone.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq));
      bone.updateWorldMatrix(false, true);
    };
    aim(arm.u, E.clone().sub(S), elbow.clone().sub(S));
    arm.l.getWorldPosition(E); arm.h.getWorldPosition(W);
    aim(arm.l, W.clone().sub(E), hand.clone().sub(E));
  }

  // Gestures the clip library lacks, laid over the clip's legs and torso.
  gesture() {
    if (!this.limbs) return;
    const t = this.t, s = Math.sin, g = GESTURES[this.name === 'offer' && this.extras.userData.product === 'charger' ? 'show' : this.name]?.(t, s) || (this.walkCarry && GESTURES.hold(t, s));
    if (g) {
      this.root.updateWorldMatrix(true, false);
      this.body.updateMatrixWorld(true);
      if (g.l) this.reach(this.limbs[0], IK.goal.set(...g.l));
      if (g.r) this.reach(this.limbs[1], IK.goal.set(...g.r));
    }
    if (this.carried.length) {
      if (!g) { this.root.updateWorldMatrix(true, false); this.body.updateMatrixWorld(true); }
      this.limbs[1].h.getWorldPosition(IK.T);
      this.root.worldToLocal(IK.T);
      // the palm is a little past the wrist, along the forearm
      this.limbs[1].l.getWorldPosition(IK.E); this.root.worldToLocal(IK.E);
      IK.a.subVectors(IK.T, IK.E).normalize();
      IK.T.addScaledVector(IK.a, 0.08);
      for (const { item, at, yaw } of this.carried) { item.position.copy(IK.T).add(at); item.rotation.set(g?.tilt?.[0] || 0, yaw || 0, g?.tilt?.[1] || 0); }
    }
    const balls = this.extras.userData.balls;
    if (balls && this.name === 'juggle') balls.forEach((o, i) => {
      const ph = (t * 1.1 + i / 3) % 1, side = Math.floor(t * 1.1 + i / 3) % 2 ? 1 : -1;
      o.position.set(side * (0.2 - 0.4 * ph), 1.2 + Math.sin(ph * Math.PI) * 0.75, 0.4);
    });
  }

  play(name) {
    if (this.name === name) return;
    this.name = name;
    // whoever sits has brought the bar's white plastic chair
    if (name === 'sit' && !this.chair) { this.chair = plasticChair(); this.chair.position.z = -0.2; this.extras.add(this.chair); }
    if (this.chair) this.chair.visible = name === 'sit';
    let clip = null;
    for (const a of CLIP_ALIASES[name] || [name]) if ((clip = lib.clips.get(a))) break;
    if (!clip) return;
    const action = this.mixer.clipAction(clip);
    action.reset().play();
    // the first clip starts at full weight (a parked rider is updated once, a fade would leave
    // it in the rest pose); later ones cross-fade
    if (this.current && this.current !== action) { action.fadeIn(0.2); this.current.fadeOut(0.2); }
    const first = !this.current;
    this.current = action;
    // someone far off is drawn before their turn to be updated comes: never in the rest pose
    if (first) this.update(0);
  }
  update(dt) { this.t += dt; this.mixer.update(dt); this.gesture(); }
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
  if (lib.bases.length) {
    const outfit = { wear: opts.wear || pick(ROLE_OUTFITS[role] || ROLE_OUTFITS.seller, rand) };
    const hat = role === 'police' ? 'police' : role === 'worker' ? 'hardhat' : role === 'rider' || role === 'driver' ? null : role === 'seller' ? (rand() < 0.65 ? 'cap' : 'straw') : rand() < 0.4 ? (rand() < 0.6 ? 'cap' : 'straw') : null;
    c = new SkinnedCharacter(pick(lib.bases, rand), rand, { ...outfit, hat: hat || (role === 'rider' ? 'helmet' : null) });
    if (hat) { const h = hatMesh(hat, pick(SHIRT, rand)); h.position.y = 0.066; if (c.longHair) h.scale.setScalar(1.09); c.head.add(h); }
    if (role === 'rider') c.head.add(helmetMesh(opts.helmet ?? pick([0xb3261e, 0x15171b, 0xe9e6de, 0x2458b8], rand)));
  } else {
    const o = {};
    if (role === 'police') Object.assign(o, { shirt: 0x1b2a4a, pants: 0x1b2a4a, hat: 'police', belly: rand() < 0.5 });
    if (role === 'worker') Object.assign(o, { shirt: 0xff7a1a, hat: 'cap', hatColor: 0xffd200 });
    if (role === 'seller') Object.assign(o, { hat: rand() < 0.6 ? 'cap' : 'straw' });
    c = new ProceduralCharacter(rand, o);
  }
  addAccessory(c, role, rand, opts);
  c.walkCarry = role === 'seller'; // sellers show their goods while they walk
  return c;
}

function addAccessory(c, role, rand, opts) {
  const ex = c.extras;
  // things held in the right hand stay upright whatever the wrist does (skinned bodies place them
  // every frame); the procedural figure has them at a fixed spot
  const hold = (item, at, x, y, z) => { ex.add(item); if (c.carry) c.carry(item, at); else item.position.set(x, y, z); };
  if (role === 'seller') {
    const product = opts.product || pick(['water', 'biscoito', 'charger'], rand);
    if (product === 'water') { hold(waterBottle(), [0, 0.02, 0.03], 0.42, 1.3, 0.2); c.wearOn?.('spine_02', coolerBox(), [0.33, 0.92, 0.06]); }
    else if (product === 'biscoito') hold(biscuitBag(), [0, -0.3, 0.06], 0.42, 1.2, 0.2);
    else hold(chargerBoard(), [0, -0.3, 0.05], 0.3, 1.0, 0.3);
    ex.userData.product = product;
  } else if (role === 'performer' && opts.kind !== 'dancer') {
    ex.userData.balls = [];
    for (let i = 0; i < 3; i++) { const b = sphere(0.05, [0xff3355, 0xffdd22, 0x22ccff][i], 12); ex.add(b); ex.userData.balls.push(b); }
  } else if (role === 'drunk') {
    hold(waterBottle(0x2f6b2c), [0, -0.05, 0.03], 0.42, 1.3, 0.15);
  } else if (role === 'police') {
    const baton = trafficBaton();
    hold(baton, [0, 0, 0.02], 0.55, 1.4, 0.1);
    ex.userData.paddle = baton;
  } else if (role === 'worker') {
    const { group, disc } = stopPaddle();
    if (opts.paddle !== false) hold(group, [0, 0, 0.02], 0.55, 1.1, 0.1);
    ex.userData.paddle = disc;
  }
}
