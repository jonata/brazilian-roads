// NPC characters. Two backends behind one interface ({ root, head, extras, play(name), update(dt) }):
//  - skinned GLBs listed in assets/manifest.json (Quaternius base bodies + the Universal Animation
//    Library, or Mixamo): shared clips on one rig, clothes painted per character in the shader
//  - a procedural jointed figure with hand-keyed poses, used when no GLBs are present.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { box, cyl, sphere, mat } from './props.js';
import { mergePlain, smoothNormals } from '../gfx/bake.js';

const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21];
// the pack's flat-coloured skin under green field bounce: warm, slightly pink tones read as skin
const PACK_SKIN = [0xe8b896, 0xc98e6a, 0xa86b4a, 0x8a5236, 0x5e3624];
const SHIRT = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0xffd166, 0x06d6a0, 0xef476f, 0xffffff, 0x8338ec];
const PANTS = [0x1d3557, 0x333333, 0x6b4a2b, 0x2b4a2b, 0x4a4a6a, 0x8a6d3b];

const pick = (arr, r) => arr[Math.floor(r() * arr.length) % arr.length];

// Mixamo library, filled by loadCharacterLibrary() when a manifest exists.
const lib = { bases: [], clips: new Map(), hair: new Map(), people: new Map() };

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
    // clothed people with their own clips (loaded alongside, never instead of, the base bodies)
    for (const pp of manifest.people || []) {
      const gltf = await loader.loadAsync(pp.file).catch(() => null);
      if (gltf) lib.people.set(pp.name, { scene: gltf.scene, clips: new Map(gltf.animations.map(a => [a.name.replace(/^.*\|/, ''), a])) });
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

// Clip names we look for, in order, per behaviour.
// (Mixamo-style names first, then the Universal Animation Library's)
const CLIP_ALIASES = {
  idle: ['idle', 'Idle_Loop'], walk: ['walk', 'walking', 'Walk_Loop'], drunk: ['drunk_walk', 'drunk', 'drunk_idle', 'Walk_Formal_Loop'],
  wave: ['wave', 'waving', 'Idle_Talking_Loop'], offer: ['offer', 'offering', 'wave', 'Idle_Talking_Loop'], dance: ['dance', 'dancing', 'samba', 'Dance_Loop'],
  juggle: ['juggle', 'juggling', 'Spell_Simple_Idle_Loop', 'dance'], signal: ['signal', 'stop', 'wave', 'Idle_Talking_Loop'],
  dodge: ['dodge', 'jump', 'jumping', 'Jump_Start'], sit: ['sit', 'sitting', 'Sitting_Idle_Loop', 'idle'],
  cheer: ['cheer', 'cheering', 'Jump_Loop', 'wave'], drive: ['drive', 'Driving_Loop', 'sit'],
};

// Clothes for the base bodies, painted in the shader from the bind pose (feet 0 .. head 1, and
// side distance as a fraction of height): a regata or T-shirt, bermuda shorts or long trousers,
// trainers or sandals; a jacket also covers the shoulders. One material per character, so each
// gets its own colours.
const OUTFIT = { regata: 0.135, tshirt: 0.2, jacket: 0.6 };
function dress(mesh, { shirt, pants, shoe = 0x2b2b2b, sleeves = 'regata', long = false }) {
  const g = mesh.geometry;
  g.computeBoundingBox();
  const bb = g.boundingBox, H = bb.max.y - bb.min.y, cx = (bb.max.x + bb.min.x) / 2;
  // the torso's depth centre, from the vertices at chest height (the bounding box holds the arms)
  const pos = g.attributes.position;
  let zs = 0, zn = 0;
  for (let i = 0; i < pos.count; i++) { const h = (pos.getY(i) - bb.min.y) / H; if (h > 0.6 && h < 0.75 && Math.abs(pos.getX(i) - cx) < H * 0.1) { zs += pos.getZ(i); zn++; } }
  const cz = zn ? zs / zn : (bb.max.z + bb.min.z) / 2;
  const m = mesh.material = mesh.material.clone();
  const u = { uShirt: { value: new THREE.Color(shirt) }, uPants: { value: new THREE.Color(pants) }, uShoe: { value: new THREE.Color(shoe) }, uBody: { value: new THREE.Vector4(bb.min.y, H, cx, OUTFIT[sleeves] || OUTFIT.regata) }, uCz: { value: cz }, uLong: { value: long ? 1 : 0 }, uTop: { value: sleeves === 'jacket' ? 0.84 : 0.81 } };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    // a shirt hangs from the shoulders: over the torso the normals turn toward a plain cylinder and
    // the chest is pressed a little flatter, so sculpted muscles don't read through the cloth
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform vec4 uBody; uniform float uCz; float gDrape, gPress; vec3 gRad;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        {
          float hV = (position.y - uBody.x) / uBody.y, sideV = abs(position.x - uBody.z) / uBody.y;
          gDrape = smoothstep(0.52, 0.56, hV) * (1.0 - smoothstep(0.76, 0.80, hV)) * (1.0 - smoothstep(0.09, 0.12, sideV));
          gPress = gDrape * smoothstep(0.60, 0.64, hV);
          gRad = normalize(vec3(position.x - uBody.z, 0.0, (position.z - uCz) * 1.6) + vec3(0.0, 0.0001, 0.0));
          objectNormal = normalize(mix(objectNormal, gRad, 0.75 * gDrape));
        }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBind = position;
        transformed.z = mix(transformed.z, uCz + (transformed.z - uCz) * 0.88, gPress);
        transformed += gRad * uBody.y * 0.006 * gPress;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBind; uniform vec3 uShirt, uPants, uShoe; uniform vec4 uBody; uniform float uLong, uTop; float gCloth;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float h = (vBind.y - uBody.x) / uBody.y, side = abs(vBind.x - uBody.z) / uBody.y;
        float shirtM = smoothstep(0.515, 0.525, h) * (1.0 - smoothstep(uTop - 0.005, uTop + 0.005, h)) * (1.0 - smoothstep(uBody.w - 0.006, uBody.w + 0.004, side));
        float low = mix(0.30, 0.035, uLong);
        float pantsM = smoothstep(low - 0.005, low + 0.005, h) * (1.0 - smoothstep(0.528, 0.536, h)) * (1.0 - smoothstep(0.155, 0.165, side));
        float shoeM = 1.0 - smoothstep(0.05, 0.058, h);
        float soleM = 1.0 - smoothstep(0.008, 0.014, h);
        float luma = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
        vec3 cloth = mix(uPants, uShirt, step(0.5, shirtM));
        gCloth = max(shirtM, pantsM);
        diffuseColor.rgb = mix(diffuseColor.rgb, cloth * (0.75 + 0.5 * luma), gCloth);
        diffuseColor.rgb = mix(diffuseColor.rgb, uShoe * (0.8 + 0.3 * luma), shoeM);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.76, 0.72), soleM); // trainer soles
        gCloth = max(gCloth, shoeM);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.92, gCloth);');
  };
  m.customProgramCacheKey = () => 'dressed';
}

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
    const shirt = outfit.shirt ?? pick(SHIRT, rand);
    // bottoms always contrast with the top (a matching pair read as a leotard)
    let pants = outfit.pants ?? pick(PANTS, rand);
    if (outfit.pants === undefined && new THREE.Color(pants).getHSL({}).l > 0.25 === new THREE.Color(shirt).getHSL({}).l > 0.45) pants = pick([0x1d3557, 0x2b2b2b, 0x3b3b5a], rand);
    const look = { shirt, pants, shoe: outfit.shoe ?? pick([0x2b2b2b, 0x1d3557, 0x6b4a2b, 0x3a3a3a], rand), sleeves: outfit.sleeves ?? (rand() < 0.3 ? 'regata' : 'tshirt'), long: outfit.long ?? rand() < 0.35 };
    this.body.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = o.geometry.attributes.position.count > 3000; // the body casts, eyes and brows don't
      o.frustumCulled = false; // skinned bounds don't follow the pose
      if (o.isSkinnedMesh && o.geometry.attributes.position.count > 3000) dress(o, look); else o.material = o.material.clone();
      if (nightLift && o.material.emissive) o.material.emissive.setRGB(0.12, 0.11, 0.12); // the dressed body's colours live in its shader
    });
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
    // right hand: carried things go here (in metres, like the head holder)
    const hb = this.body.getObjectByName('hand_r') || this.body.getObjectByName('mixamorigRightHand');
    if (hb) {
      const ws = new THREE.Vector3(); hb.getWorldScale(ws);
      this.hand = new THREE.Group();
      this.hand.scale.setScalar(k / (ws.y || 1));
      hb.add(this.hand);
    }
    if (bone && lib.hair.size) this.addHair(bone, base.userData.female, rand, outfit.hat);
    this.mixer = new THREE.AnimationMixer(this.body);
    this.current = null;
    this.extras = new THREE.Group();
    this.root.add(this.extras);
  }

  // A hairstyle (and maybe a beard) in a random natural colour, carried by the head bone: the
  // meshes are in body space around the rest-pose head, so they get the inverse of that pose.
  addHair(bone, female, rand, hat) {
    const pickFrom = female ? ['long', 'buns', 'buzzedfemale'] : (hat ? ['buzzed'] : ['simpleparted', 'buzzed', 'long', 'buzzed']);
    const styles = [pickFrom[Math.floor(rand() * pickFrom.length)]];
    if (!female && rand() < 0.35) styles.push('beard');
    const color = new THREE.Color(pick([0x1b120c, 0x2a1a10, 0x3b2616, 0x5a3c22, 0x8a6a3a, 0x9a9a9a], rand));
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
  play(name) {
    if (this.name === name) return;
    this.name = name;
    let clip = null;
    for (const a of CLIP_ALIASES[name] || [name]) if ((clip = lib.clips.get(a))) break;
    if (!clip) return;
    const action = this.mixer.clipAction(clip);
    action.reset().play();
    // the first clip starts at full weight (a parked rider is updated once, a fade would leave
    // it in the rest pose); later ones cross-fade
    if (this.current && this.current !== action) { action.fadeIn(0.2); this.current.fadeOut(0.2); }
    if (name === 'dodge') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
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
// Which clothed pack models play which roles; the police and the riders keep the base bodies (their
// poses come from the animation library). Picnickers need a sitting clip: the Human family has one.
const PACK_ROLES = {
  seller: ['casual_man', 'casual_woman', 'man', 'woman', 'farmer'], worker: ['worker_a', 'worker_b'],
  reveler: ['woman_dress', 'woman', 'casual_woman', 'man', 'punk'], performer: ['punk', 'casual_man', 'woman_dress'],
  drunk: ['man', 'casual_man', 'farmer'], picnic: ['man', 'woman', 'woman_dress', 'casual_woman'],
};
const PACK_CLIPS = {
  idle: ['Idle_Neutral', 'Idle', 'Female_Idle', 'Man_Idle'], walk: ['Walk', 'Female_Walk', 'Man_Walk'],
  drunk: ['Walk', 'Female_Walk', 'Man_Walk'], wave: ['Wave', 'Female_Clapping', 'Man_Clapping'],
  offer: ['Interact', 'Wave', 'Female_Standing', 'Man_Standing'], dance: ['Female_Clapping', 'Man_Clapping', 'Wave'],
  juggle: ['Interact', 'Female_Clapping', 'Man_Clapping'], signal: ['Wave', 'Female_Clapping', 'Man_Clapping'],
  dodge: ['Roll', 'Female_Jump', 'Man_Jump'], sit: ['Female_Sitting', 'Man_Sitting'], cheer: ['Female_Jump', 'Man_Jump', 'Wave'],
};

// A clothed, rigged person from the character pack, with the same interface as the others
// ({ root, head, hand, extras, play(name), update(dt) }).
class PackCharacter {
  constructor(src, rand) {
    // the pack is faceted (flat normals): smoothed once on the source, people match the animals
    if (!src.smooth) { src.scene.traverse(o => { if (o.isMesh) o.geometry = smoothNormals(o.geometry.clone()); }); src.smooth = true; }
    this.body = skeletonClone(src.scene);
    this.body.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(this.body), k = (1.6 + rand() * 0.2) / (bb.max.y - bb.min.y || 1);
    this.body.scale.multiplyScalar(k);
    this.body.position.y = -bb.min.y * k;
    this.root = new THREE.Group();
    this.root.add(this.body);
    // a little variety between two people from the same model: clothes shift in tone
    const shade = 0.85 + rand() * 0.3, skin = new THREE.Color(pick(PACK_SKIN, rand));
    this.body.traverse(o => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.flatShading = false;
      // the game's own skin tones (some pack skins read olive or green in the field light)
      if (/^skin$/i.test(o.material.name)) o.material.color.copy(skin);
      else if (/skin/i.test(o.material.name)) o.material.color.copy(skin).multiplyScalar(0.8);
      else if (!/face|eye|hair/i.test(o.material.name)) o.material.color.multiplyScalar(shade);
      lift(o.material);
      o.castShadow = false; o.frustumCulled = false;
    });
    // one shadow caster per person: the biggest part (packs split head, body, legs and feet)
    let big = null;
    this.body.traverse(o => { if (o.isSkinnedMesh && (!big || o.geometry.attributes.position.count > big.geometry.attributes.position.count)) big = o; });
    if (big) big.castShadow = true;
    const holder = (bone, up = 0) => {
      if (!bone) return null;
      bone.updateMatrixWorld(true);
      const ws = new THREE.Vector3(); bone.getWorldScale(ws);
      const g = new THREE.Group(); g.scale.setScalar(k / (ws.y || 1)); g.position.y = up / (ws.y || 1) * k;
      bone.add(g);
      return g;
    };
    this.head = holder(this.body.getObjectByName('Head'), 0.12) || new THREE.Group();
    this.hand = holder(this.body.getObjectByName('Wrist.R') || this.body.getObjectByName('Palm.R'));
    this.clips = src.clips;
    this.mixer = new THREE.AnimationMixer(this.body);
    this.mixer.timeScale = 0.9 + rand() * 0.2; // not everyone in step
    this.current = null;
    this.extras = new THREE.Group();
    this.root.add(this.extras);
  }
  play(name) {
    if (this.name === name) return;
    this.name = name;
    let clip = null;
    for (const a of PACK_CLIPS[name] || [name]) if ((clip = this.clips.get(a))) break;
    if (!clip) return;
    const action = this.mixer.clipAction(clip);
    action.reset().play();
    action.timeScale = name === 'drunk' ? 0.6 : 1;
    if (this.current && this.current !== action) { action.fadeIn(0.2); this.current.fadeOut(0.2); }
    if (name === 'dodge') { action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; }
    this.current = action;
  }
  update(dt) { this.mixer.update(dt); }
}

export function createCharacter(role, rand, opts = {}) {
  let c;
  const pack = (PACK_ROLES[role] || []).filter(n => lib.people.has(n));
  if (pack.length) {
    c = new PackCharacter(lib.people.get(pick(pack, rand)), rand);
    c.pack = true;
  } else if (lib.bases.length) {
    const outfit = role === 'police' ? { shirt: 0x5d6f86, pants: 0x1b2a4a, shoe: 0x111111, sleeves: 'tshirt', long: true }
      : role === 'worker' ? { shirt: 0xff7a1a, pants: 0x2b3f63, sleeves: 'tshirt', long: true }
      : role === 'reveler' ? { shirt: pick([0xffd23f, 0x1f8a4c, 0xe63946], rand), sleeves: 'regata' }
      : role === 'rider' ? { shirt: pick([0x161616, 0x8a1c1c, 0x1f3550, 0xcfd63a], rand), pants: 0x22324a, sleeves: 'jacket', long: true } : {};
    const hat = role === 'police' ? 'police' : role === 'worker' ? 'cap' : role === 'seller' ? (rand() < 0.6 ? 'cap' : 'straw') : role === 'rider' ? null : rand() < 0.35 ? (rand() < 0.5 ? 'cap' : 'straw') : null;
    c = new SkinnedCharacter(pick(lib.bases, rand), rand, { ...outfit, hat });
    if (hat) c.head.add(hatMesh(hat, rand));
  } else {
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
    if (product === 'water') { item = coolerBox(); }
    else if (product === 'biscoito') { item = new THREE.Group(); for (let i = 0; i < 5; i++) { const b = box(0.12, 0.25, 0.06, i % 2 ? 0x2f6fb5 : 0xf2f2f2); b.position.set(-0.24 + i * 0.12, 0, 0); item.add(b); } }
    else item = chargerBoard();
    if (c.hand) { item.scale.setScalar(c.pack ? 0.5 : 0.8); item.position.set(0, c.pack ? -0.1 : -0.18, 0.06); c.hand.add(item); }
    else { item.position.set(0.3, 1.25, 0.3); ex.add(item); }
    ex.userData.product = product;
  } else if (role === 'performer' && opts.kind !== 'dancer') {
    ex.userData.balls = [];
    for (let i = 0; i < 3; i++) { const b = sphere(0.07, [0xff3355, 0xffdd22, 0x22ccff][i], 6); ex.add(b); ex.userData.balls.push(b); }
  } else if (role === 'drunk') {
    const bottle = cyl(0.035, 0.045, 0.25, 0x3c7a3c, 6, { roughness: 0.2 });
    if (c.hand) { bottle.position.set(0, -0.08, 0.04); c.hand.add(bottle); }
    else { bottle.position.set(0.42, 1.55, 0.15); ex.add(bottle); }
  } else if (role === 'police') {
    // the traffic baton: a short glowing orange tube on a black grip
    const baton = new THREE.Group();
    const grip = cyl(0.022, 0.022, 0.12, 0x111111, 8); grip.position.y = 0.06; baton.add(grip);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.3, 10), new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.2, roughness: 0.3 }));
    tube.position.y = 0.27; baton.add(tube);
    if (c.hand) { baton.position.set(0, -0.04, 0.03); c.hand.add(baton); }
    else { ex.add(baton); baton.position.set(0.55, 1.4, 0.1); }
    ex.userData.paddle = tube;
  } else if (role === 'worker') {
    const paddle = new THREE.Group();
    const stick = cyl(0.02, 0.02, 0.5, 0x333333, 5); stick.position.y = 0.25; paddle.add(stick);
    const disc = cyl(0.22, 0.22, 0.03, 0xd62828, 12); disc.rotation.x = Math.PI / 2; disc.position.y = 0.6; paddle.add(disc);
    if (c.hand) { paddle.position.set(0, -0.05, 0.03); c.hand.add(paddle); }
    else { ex.add(paddle); paddle.position.set(0.55, 1.5, 0.1); }
    ex.userData.paddle = disc;
  }
}

// The charger seller's display: a hand-lettered cardboard board on a stick, with phone cables
// hanging from a bar along its top in sagging loops, plugs at the ends.
let boardTex = null;
function chargerBoard() {
  if (!boardTex) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#c49a64'; ctx.fillRect(0, 0, 128, 160);
    ctx.fillStyle = 'rgba(90,60,30,0.25)'; for (let y = 4; y < 160; y += 9) ctx.fillRect(0, y, 128, 2); // corrugation
    ctx.font = 'bold 26px "Bebas Neue", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#1a1a1a';
    ctx.fillText('CARREGADOR', 64, 64); ctx.fillStyle = '#c81d25'; ctx.font = 'bold 34px "Bebas Neue", Impact, sans-serif'; ctx.fillText('R$ 10', 64, 104);
    boardTex = new THREE.CanvasTexture(c); boardTex.colorSpace = THREE.SRGBColorSpace;
  }
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.015), [mat(0xc49a64), mat(0xc49a64), mat(0xc49a64), mat(0xc49a64), new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.95 }), mat(0xc49a64)]);
  board.position.y = 0.32; g.add(board);
  const stick = cyl(0.012, 0.012, 0.5, 0x8b6a45, 6); stick.position.y = 0.05; g.add(stick);
  const bar = cyl(0.008, 0.008, 0.36, 0x666666, 6); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.53, 0.02); g.add(bar);
  [0xffffff, 0x111111, 0xff3366, 0x2f6fb5, 0xffffff].forEach((col, i) => {
    const x = -0.14 + i * 0.07, drop = 0.18 + (i % 3) * 0.05;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 0.53, 0.025), new THREE.Vector3(x + 0.015, 0.53 - drop * 0.6, 0.035), new THREE.Vector3(x - 0.01, 0.53 - drop, 0.03)]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.005, 4), mat(col, { roughness: 0.5 })));
    const plug = box(0.014, 0.03, 0.01, col === 0x111111 ? 0x333333 : 0xdddddd); plug.position.set(x - 0.01, 0.53 - drop - 0.015, 0.03); g.add(plug);
  });
  return g;
}

// The seller's isopor: a white foam box with a blue band and a printed 'ÁGUA GELADA' label.
let coolerTex = null;
function coolerBox() {
  if (!coolerTex) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f1f0ea'; ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#1f5fb8'; ctx.fillRect(0, 70, 256, 26);
    ctx.font = 'bold 40px "Bebas Neue", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#d8342c';
    ctx.fillText('ÁGUA GELADA', 128, 52);
    ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#ffffff'; ctx.fillText('R$ 3', 128, 90);
    coolerTex = new THREE.CanvasTexture(c); coolerTex.colorSpace = THREE.SRGBColorSpace;
  }
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.3), [mat(0xf1f0ea), mat(0xf1f0ea), mat(0xf1f0ea), mat(0xf1f0ea), new THREE.MeshStandardMaterial({ map: coolerTex, roughness: 0.9 }), mat(0xf1f0ea)]);
  g.add(body);
  const lid = box(0.44, 0.05, 0.32, 0xe9e8e0); lid.position.y = 0.18; g.add(lid);
  const strap = box(0.02, 0.4, 0.31, 0x1f5fb8); strap.position.set(0.2, 0.1, 0); g.add(strap);
  return g;
}

// Hats for the skinned bodies (the procedural figure builds its own): on the head holder, metres.
function hatMesh(kind, rand) {
  const g = new THREE.Group();
  // crowns are domes wide enough to sit down over the skull (and the hair), not discs on top of it
  const dome = (r, color, sy = 0.8) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
    m.scale.set(1, sy, 1.1);
    return m;
  };
  const visor = (r, color) => {
    const v = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    v.scale.z = 0.9;
    v.rotation.x = 0.12;
    return v;
  };
  if (kind === 'cap') {
    const color = pick(SHIRT, rand);
    const c = dome(0.122, color); c.position.y = 0.065; g.add(c);
    const v = visor(0.115, color); v.position.set(0, 0.07, 0.07); g.add(v);
    const button = sphere(0.012, color, 6); button.position.y = 0.065 + 0.122 * 0.8; g.add(button);
  } else if (kind === 'straw') {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.23, 0.016, 20), new THREE.MeshStandardMaterial({ color: 0xd9b870, roughness: 0.95 })); b.position.y = 0.085; g.add(b);
    const t = dome(0.125, 0xd9b870, 0.95); t.position.y = 0.07; g.add(t);
    const band = cyl(0.128, 0.128, 0.03, 0x6b3a1f, 16); band.position.y = 0.1; g.add(band);
  } else if (kind === 'police') {
    const c = dome(0.125, 0x1b2a4a, 0.85); c.position.y = 0.07; g.add(c);
    const v = visor(0.115, 0x111111); v.position.set(0, 0.075, 0.07); g.add(v);
    const badge = box(0.04, 0.03, 0.01, 0xd4af37); badge.position.set(0, 0.13, 0.13); g.add(badge);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return mergePlain(g); // crown, visor and button in one draw call
}

