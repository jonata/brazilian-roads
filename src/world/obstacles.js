// Runtime for obstacles, animals, NPCs and enforcement zones (blitz, radar, pedágio, pare-e-siga).
// Entities are built lazily as the player approaches and hidden once far behind.
import * as THREE from 'three';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import * as P from './props.js';
import { smoothNormals } from '../gfx/bake.js';
import { floraCard } from './flora.js';
import { naturalTree } from './trees.js';

const bananaMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
import { createCharacter } from './characters.js';
import { place } from './track.js';
import { roadStrip } from './drape.js';
import { ROAD_HALF, LANE_OFFSET, mulberry32 } from './terrain.js';
import { groups, GROUP_OBSTACLE, GROUP_GROUND, GROUP_DEBRIS, groundClearance } from '../vehicle/carPhysics.js';
import { GROUP_PROBE } from '../vehicle/glance.js';
import { CarModel } from '../vehicle/carModel.js';
import { VEHICLES } from '../data/vehicles.js';
import { signTexture } from '../gfx/textures.js';

const ANIMALS = { cow: P.cow, horse: P.horse, donkey: P.donkey, goat: P.goat, capybara: P.capybara, dog: () => P.dog(true) };
const ANIMAL_SIZE = { cow: [0.45, 0.6, 0.95], horse: [0.35, 0.8, 0.9], donkey: [0.3, 0.55, 0.65], goat: [0.2, 0.4, 0.45], capybara: [0.3, 0.3, 0.55], dog: [0.35, 0.2, 0.2] };
// head height of the rigged models, metres
const RIGGED_HEIGHT = { horse: 2.15, donkey: 1.65, dog: 0.72 };
const ANIMAL_SOUND = { cow: 'MUUU!', horse: 'IIIRRÍ!', donkey: 'IÓÓ-IÓÓ!', goat: 'MÉÉÉ!', capybara: '...', dog: 'au?' };

export class Obstacles {
  constructor(ctx) {
    Object.assign(this, ctx); // scene, world, R, terrain, route, particles, audio, lang, race
    this.entities = [];
    this.byCollider = new Map();
    this.shown = [];
    this.rnd = mulberry32(ctx.route.length * 13 + 5);
    this.body = this.world.createRigidBody(this.R.RigidBodyDesc.fixed());
  }

  spawnAll(spawns) {
    for (const s of spawns) {
      const e = this.create(s);
      if (e) { e.spawn = s; e.z = s.z; e.built = false; this.entities.push(e); }
    }
    this.entities.sort((a, b) => a.z - b.z);
  }

  create(s) {
    const self = this;
    switch (s.type) {
      case 'pothole_s': case 'pothole_m': case 'cratera': case 'pothole_fish': case 'pothole_banana': case 'pothole_picnic':
        return { build() { self.buildPothole(this, s); } };
      case 'lombada': return { build() { if (s.warn) self.addStatic(P.warningSign('⛰', self.lang === 'en' ? 'BUMP' : 'LOMBADA'), s.z - 30, ROAD_HALF + 0.8); } };
      case 'tartarugas': return { build() { self.buildStuds(s); } };
      case 'cones': return { build() { self.buildCones(this, s); } };
      case 'cow': case 'horse': case 'donkey': case 'goat': case 'capybara': case 'dog':
        return { build() { self.buildAnimal(this, s); }, update(dt, t, ctx) { self.updateAnimal(this, dt, t, ctx); } };
      case 'tree': return { build() { self.buildTree(this, s); } };
      case 'truck': return { build() { self.buildTruck(this, s); } };
      case 'carroca': return { build() { self.buildCart(this, s); }, update(dt, t) { self.updateCart(this, dt, t); } };
      case 'seller': case 'performer': case 'drunk':
        return { build() { self.buildPerson(this, s); }, update(dt, t, ctx) { self.updatePerson(this, dt, t, ctx); } };
      case 'et': return { build() { self.buildET(this, s); }, update(dt, t, ctx) { self.updatePerson(this, dt, t, ctx); } };
      case 'radar': return { zone: true, build() { self.buildRadar(this, s); }, update(dt, t, ctx) { self.updateRadar(this, dt, t, ctx); } };
      case 'blitz': return { zone: true, build() { self.buildBlitz(this, s); }, update(dt, t, ctx) { self.updateStopZone(this, dt, t, ctx); } };
      case 'pedagio': return { zone: true, build() { self.buildToll(this, s); }, update(dt, t, ctx) { self.updateStopZone(this, dt, t, ctx); } };
      case 'pareesiga': case 'obras': return { zone: true, build() { self.buildStopGo(this, s); }, update(dt, t, ctx) { self.updateStopGo(this, dt, t, ctx); } };
      default: return null;
    }
  }

  // --- helpers ---
  addStatic(obj, z, u, yaw = 0, parent = this.scene) {
    place(obj, this.terrain, z, u, yaw);
    // below high, standing props stay out of the sun's shadow pass (cars and people keep theirs)
    if ((this.race.quality?.shadows ?? 2) < 2 && !obj.userData.person) obj.traverse(o => { if (!o.isSkinnedMesh) o.castShadow = false; });
    parent.add(obj);
    return obj;
  }

  collider(desc, info, body = this.body) {
    const c = this.world.createCollider(desc.setCollisionGroups(groups(GROUP_OBSTACLE, GROUP_DEBRIS | GROUP_PROBE)), body);
    this.byCollider.set(c.handle, info);
    return c;
  }

  worldPos(z, u) {
    const x = this.terrain.xAt(u, z);
    return new THREE.Vector3(x, this.terrain.height(x, z), z);
  }

  rot(yaw) { return { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }; }

  // --- potholes with flavor ---
  buildPothole(e, s) {
    const f = s.feature;
    const center = this.worldPos(f.z, f.u);
    center.y = this.terrain.heightLocal(f.u, f.z);
    if (s.type === 'pothole_fish') {
      e.fish = [];
      for (let i = 0; i < 3; i++) { const fi = P.fish(); fi.position.copy(center); this.scene.add(fi); e.fish.push(fi); }
      e.update = (dt, t) => e.fish.forEach((fi, i) => {
        const ph = (t * 0.8 + i * 0.37) % 1;
        const a = i * 2.1 + t * 0.4;
        fi.position.set(center.x + Math.cos(a) * f.r * 0.4, center.y + f.depth * 0.55 + Math.max(0, Math.sin(ph * Math.PI * 2)) * 0.7 - 0.1, center.z + Math.sin(a) * f.r * 0.4);
        fi.rotation.set(Math.cos(ph * Math.PI * 2) * 1.2, a, 0);
      });
      const sign = P.signPost(this.lang === 'en' ? 'NO FISHING' : 'PROIBIDO PESCAR', { bg: '#c1121f', w: 1.4, h: 0.6, poleH: 0.9 });
      this.addStatic(sign, f.z, (f.u >= 0 ? 1 : -1) * (ROAD_HALF + 0.9)); // on the verge, never in the lane
    }
    if (s.type === 'pothole_banana') {
      const b = this.glbModel('banana', { height: 3.2 }) || naturalTree('banana', 1);
      if (!b.userData.glb) { b.scale.setScalar(1.3); b.traverse(o => { if (o.isMesh) { o.castShadow = true; o.material = bananaMat; } }); }
      b.position.copy(center); b.position.y -= f.depth * 0.6;
      this.scene.add(b);
      this.collider(this.R.ColliderDesc.cylinder(1, 0.15).setTranslation(center.x, center.y + 0.5, center.z), { cat: 'hard', label: 'bananeira' });
    }
    if (s.type === 'pothole_picnic') {
      const pic = P.picnic();
      pic.position.copy(center); pic.position.y -= f.depth * 0.95;
      pic.rotation.y = this.terrain.heading(f.z);
      this.scene.add(pic);
      e.people = [];
      for (let i = 0; i < 3; i++) {
        const c = createCharacter('picnic', this.rnd);
        c.play(i === 2 ? 'wave' : 'sit');
        c.root.scale.setScalar(i === 1 ? 0.6 : 1);
        c.root.position.set(center.x + (i - 1) * 0.7, center.y - f.depth * 0.95, center.z + (i % 2 ? 0.4 : -0.4));
        this.scene.add(c.root);
        e.people.push({ c, home: c.root.position.clone(), u: f.u + (i - 1) * 0.7, z: center.z, dodge: 0, base: i === 2 ? 'wave' : 'sit' });
      }
      e.update = (dt, t, ctx) => e.people.forEach(p => this.updateDodger(p, dt, t, ctx, true));
    }
    if (s.branch) {
      // the classic warning: a leafy branch stuck in the hole (a small photo tree, slightly leaning)
      const br = floraCard('cerrado').clone();
      br.scale.setScalar(1.9);
      br.rotation.set(0, Math.random() * 6.28, 0.12);
      br.position.copy(center); br.position.y -= f.depth * 0.7;
      this.scene.add(br);
    }
    if (s.warn) this.addStatic(P.warningSign('🕳', this.lang === 'en' ? 'POTHOLE' : 'BURACO'), f.z - 35, ROAD_HALF + 0.8);
  }

  buildStuds(s) {
    const geo = new THREE.SphereGeometry(0.16, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    const m = new THREE.InstancedMesh(geo, P.mat(0xf5c400, { emissive: 0x332200 }), 14);
    let i = 0;
    for (let u = -5.2; u <= 5.2; u += 0.8) {
      const p = this.worldPos(s.z, u);
      m.setMatrixAt(i++, new THREE.Matrix4().compose(p, new THREE.Quaternion(), new THREE.Vector3(1, 0.55, 1)));
      this.world.createCollider(this.R.ColliderDesc.ball(0.14).setTranslation(p.x, p.y - 0.06, p.z).setCollisionGroups(groups(GROUP_GROUND, 0xffff)), this.body);
    }
    m.count = i;
    m.castShadow = true;
    this.scene.add(m);
  }

  dynamicProp(mesh, pos, desc, mass, info) {
    if (![pos.x, pos.y, pos.z].every(Number.isFinite)) return; // a NaN body would crash the physics step
    const body = this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setLinearDamping(0.3).setAngularDamping(0.4));
    const c = this.world.createCollider(desc.setMass(mass).setFriction(0.8).setCollisionGroups(groups(GROUP_DEBRIS, 0xfffe)).setActiveEvents(this.R.ActiveEvents.COLLISION_EVENTS), body);
    this.byCollider.set(c.handle, info);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    (this.dynamics ||= []).push({ body, mesh, offY: info.offY || 0 });
    return body;
  }

  buildCones(e, s) {
    const n = 4 + Math.floor(this.rnd() * 5);
    const sc = this.route.scale || 1;
    for (let i = 0; i < n; i++) {
      const p = this.worldPos(s.z + i * 2.2, s.u + (this.rnd() - 0.5) * 1.5);
      const mesh = P.trafficCone(sc);
      this.dynamicProp(mesh, p.add(new THREE.Vector3(0, 0.35 * sc, 0)), this.R.ColliderDesc.cylinder(0.32 * sc, 0.17 * sc), 2 * sc, { cat: 'cone', label: 'cone', offY: -0.33 * sc });
    }
  }

  buildTree(e, s) {
    const side = s.side;
    const u = side * 2.5;
    const t = P.fallenTree(7);
    this.addStatic(t, s.z, u, Math.PI / 2 + 0.2 * side);
    const p = t.position;
    const yaw = t.rotation.y;
    this.collider(this.R.ColliderDesc.cuboid(3.5, 0.45, 0.45).setTranslation(p.x, p.y + 0.4, p.z).setRotation(this.rot(yaw + Math.PI / 2)), { cat: 'hard', label: 'árvore' });
    this.addStatic(P.trafficCone(), s.z - 8, u);
  }

  buildTruck(e, s) {
    // mix spawns carry no side: without one every position below was NaN, and NaN bodies crash Rapier
    const side = s.side || (this.rnd() < 0.5 ? -1 : 1);
    const cargo = this.rnd() < 0.5 ? 'melon' : 'beer';
    // the imported box truck lying on its side when there is one, the procedural one otherwise
    const box = this.glbModel('boxtruck', { length: 7 });
    if (box) {
      // the model is long along x: turn it to run along the road, then roll it over that long
      // axis onto its side (rolling about z stood it on its tail), and sit it back on the ground
      const m = box.userData.glb;
      m.rotation.order = 'ZYX';
      m.rotation.set(0, -Math.PI / 2, Math.PI / 2);
      m.position.set(0, 0, 0);
      box.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(m), c = bb.getCenter(new THREE.Vector3());
      m.position.set(-c.x, -bb.min.y - 0.15, -c.z);
    }
    const t = box || P.overturnedTruck(cargo);
    this.addStatic(t, s.z, side * 4.2, 0.25 * side);
    const p = t.position;
    this.collider(this.R.ColliderDesc.cuboid(1.3, 1.3, 5).setTranslation(p.x, p.y + 1.2, p.z).setRotation(this.rot(t.rotation.y)), { cat: 'hard', label: 'caminhão' });
    for (let i = 0; i < 22; i++) {
      const pos = this.worldPos(s.z - 6 + this.rnd() * 12, side * (1 + this.rnd() * 3) - side * 2);
      pos.y += 0.4;
      if (cargo === 'melon') this.dynamicProp(P.melon(), pos, this.R.ColliderDesc.ball(0.28), 6, { cat: 'stall', label: 'melancia', fx: 'melon' });
      else this.dynamicProp(P.beerCrate(), pos, this.R.ColliderDesc.cuboid(0.22, 0.15, 0.16), 5, { cat: 'stall', label: 'cerveja', fx: 'beer' });
    }
    if (cargo === 'melon') for (let i = 0; i < 4; i++) this.addStatic(P.melonHalf(), s.z - 5 + this.rnd() * 10, side * (0.4 + this.rnd() * 2.4), this.rnd() * 6);
    const c = createCharacter('seller', this.rnd, { product: 'water' });
    c.play('wave');
    this.addStatic(c.root, s.z + 4, side * 7);
    e.update = (dt) => c.update(dt);
  }

  // A copy of an imported scenery model, normalised: base on the ground, centred, `height` metres
  // tall (or `length` along its longest side), wrapped in a group (null when not available).
  glbModel(name, { height = null, length = null } = {}) {
    const src = this.race.props?.[name];
    if (!src) return null;
    const m = src.clone(true);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const k = height ? height / size.y : length / Math.max(size.x, size.z);
    m.scale.multiplyScalar(k);
    m.position.set(-c.x * k, -bb.min.y * k, -c.z * k);
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const g = new THREE.Group();
    g.add(m);
    g.userData.glb = m;
    g.userData.baseY = m.position.y;
    return g;
  }

  // A rigged animal (horse, donkey, dog) with its own skeleton and clip mixer, `height` tall.
  riggedAnimal(kind, height) {
    const src = this.race.animals?.[kind];
    if (!src) return null;
    if (!src.smooth) {
      // the pack's faceted look clashes with the photo-textured world: weld and smooth the normals
      src.scene.traverse(o => {
        if (!o.isMesh) return;
        o.geometry = smoothNormals(o.geometry.clone());
        // flat-coloured hide and fur: matte, no sky reflections turning the dark parts blue
        o.material = o.material.clone();
        o.material.roughness = 0.92; o.material.metalness = 0; o.material.envMapIntensity = 0.5;
      });
      src.smooth = true;
    }
    const m = skeletonClone(src.scene);
    m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    const k = height / size.y;
    m.scale.multiplyScalar(k);
    m.position.set(-c.x * k, -bb.min.y * k, -c.z * k);
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const g = new THREE.Group();
    g.add(m);
    const mixer = new THREE.AnimationMixer(m);
    const clips = Object.fromEntries(src.animations.map(a => [a.name, mixer.clipAction(a)]));
    g.userData.rig = { mixer, clips, current: null };
    return g;
  }

  playClip(e, name, { once = false, speed = 1 } = {}) {
    const rig = e.mesh.userData.rig;
    const a = rig?.clips[name];
    if (!a) return;
    a.timeScale = speed;
    if (rig.current === a) return;
    a.reset();
    if (once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    a.play();
    if (rig.current) rig.current.crossFadeTo(a, 0.35, false);
    rig.current = a;
  }

  buildAnimal(e, s) {
    const kind = s.type;
    const mesh = (kind === 'cow' && this.glbModel('zebu', { height: 1.55 })) || this.riggedAnimal(kind, RIGGED_HEIGHT[kind]) || ANIMALS[kind](kind === 'goat' ? { coat: Math.floor(this.rnd() * 3) } : undefined);
    const sc = (this.route.scale || 1) > 1.5 && kind === 'cow' ? 1.6 : 1;
    mesh.scale.multiplyScalar(sc);
    e.kind = kind; e.mesh = mesh;
    e.u = kind === 'dog' ? s.u : s.u * 0.8;
    e.targetU = e.u; e.zz = s.z;
    e.yaw = this.rnd() * 6.28;
    e.timer = this.rnd() * 3;
    e.sleeping = kind === 'dog';
    this.scene.add(mesh);
    const [hx, hy, hz] = ANIMAL_SIZE[kind];
    // kinematic bodies start where they stand: a first "move" from the origin would give them an
    // enormous velocity for one step and fling whatever they touch
    const p0 = this.worldPos(e.zz, e.u);
    e.body = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(p0.x, p0.y, p0.z).setRotation(this.rot(e.yaw)));
    this.collider(this.R.ColliderDesc.cuboid(hx * sc, hy * sc, hz * sc).setTranslation(0, hy * sc + (kind === 'dog' ? 0 : 0.35 * sc), 0), { cat: 'animal', label: kind, entity: e }, e.body);
    if (mesh.userData.rig) {
      // the street dog sleeps on its side: the end of the Death clip, held
      if (e.sleeping) { this.playClip(e, 'Death', { once: true }); mesh.userData.rig.mixer.update(5); } else this.playClip(e, this.rnd() < 0.5 ? 'Eating' : 'Idle');
    }
    this.placeAnimal(e);
  }

  placeAnimal(e) {
    const p = this.worldPos(e.zz, e.u);
    e.mesh.position.copy(p);
    if (!e.sleeping) e.mesh.rotation.y = e.yaw;
    e.body.setNextKinematicTranslation(p);
    e.body.setNextKinematicRotation(this.rot(e.yaw));
  }

  updateAnimal(e, dt, t, ctx) {
    const rig = e.mesh.userData.rig;
    if (rig && !e.sleeping) rig.mixer.update(dt);
    if (e.sleeping) {
      const b = e.mesh.children[0];
      b.userData.sy ??= b.scale.y;
      b.scale.y = b.userData.sy * (1 + Math.sin(t * 2) * 0.03); // breathing
      if (e.hitAt && t - e.hitAt < 2) e.mesh.rotation.x = Math.sin(t * 20) * 0.1;
      return;
    }
    e.timer -= dt;
    let speed = 0;
    const verge = this.terrain.wTab ? ROAD_HALF + 0.8 : this.terrain.route.avenue ? 9.8 : 11; // no field to run to between rock and rail
    if (e.hop > 0) { // out of the bumper's way
      e.hop -= dt;
      e.u = Math.max(-verge, Math.min(verge, e.u + e.hopTo * 5 * dt));
    }
    if (e.fleeing) {
      e.targetU = Math.sign(e.u || 1) * verge;
      speed = 2.2;
      if (Math.abs(e.u) > verge - 1) e.fleeing = false;
    } else if (e.timer < 0) {
      e.timer = 3 + this.rnd() * 5;
      // cows love the middle of the road
      e.targetU = e.kind === 'cow' && this.rnd() < 0.6 ? (this.rnd() - 0.5) * 4 : (this.rnd() - 0.5) * 12;
      if (ctx.player && Math.abs(ctx.player.z - e.zz) < 40 && this.rnd() < 0.5) this.race.say(ANIMAL_SOUND[e.kind], this.worldPos(e.zz, e.u).add(new THREE.Vector3(0, 2, 0)), '#fff');
    }
    const du = e.targetU - e.u;
    if (Math.abs(du) > 0.1) {
      speed ||= e.kind === 'capybara' ? 0.5 : 0.8;
      e.u += Math.sign(du) * Math.min(Math.abs(du), speed * dt);
      const want = this.terrain.heading(e.zz) + (du > 0 ? Math.PI / 2 : -Math.PI / 2);
      e.yaw += Math.atan2(Math.sin(want - e.yaw), Math.cos(want - e.yaw)) * Math.min(1, dt * 3);
      if (rig) this.playClip(e, 'Walk', { speed: speed * (e.kind === 'dog' ? 1.6 : 1.1) });
      const glb = e.mesh.userData.glb;
      if (glb) { glb.position.y = e.mesh.userData.baseY + Math.abs(Math.sin(t * 5)) * 0.035; glb.rotation.z = Math.sin(t * 5) * 0.025; } // a plodding gait
      const legs = e.mesh.userData.legs;
      if (legs) legs.forEach((l, i) => (l.rotation.x = Math.sin(t * 6 * speed + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.5));
    }
    else if (rig && rig.current === rig.clips.Walk) this.playClip(e, this.rnd() < 0.6 ? 'Eating' : 'Idle');
    const tail = e.mesh.userData.tail;
    if (tail) tail.rotation.z = Math.sin(t * 3) * 0.4;
    const head = e.mesh.userData.head;
    if (head) head.rotation.x = Math.sin(t * 0.7 + e.zz) * 0.2 + (speed ? 0 : 0.35);
    this.placeAnimal(e);
  }

  buildCart(e, s) {
    // a rigged donkey walking in the shafts of a wooden cart (the boxy horse cart without one)
    const donkey = this.riggedAnimal('donkey', RIGGED_HEIGHT.donkey);
    if (donkey) {
      e.mesh = new THREE.Group();
      e.mesh.add(P.cartBody());
      donkey.position.z = 2.5;
      e.mesh.add(donkey);
      e.mesh.userData.rig = donkey.userData.rig;
      e.mesh.userData.rig.clips.Walk?.play();
      e.mesh.userData.rig.current = e.mesh.userData.rig.clips.Walk;
    } else e.mesh = P.cart();
    e.u = (s.side > 0 ? 1 : -1) * (LANE_OFFSET + 0.8);
    e.zz = s.z;
    e.dir = s.side > 0 ? -1 : 1; // which way it travels; left lane carts come toward you
    if (e.dir < 0) e.u = LANE_OFFSET + 0.8; else e.u = -(LANE_OFFSET + 0.8);
    this.scene.add(e.mesh);
    const p0 = this.worldPos(e.zz, e.u);
    e.body = this.world.createRigidBody(this.R.RigidBodyDesc.kinematicPositionBased().setTranslation(p0.x, p0.y, p0.z).setRotation(this.rot(this.terrain.heading(e.zz) + (e.dir < 0 ? Math.PI : 0))));
    this.collider(this.R.ColliderDesc.cuboid(0.8, 0.8, 2.3).setTranslation(0, 0.9, 0.6), { cat: 'animal', label: 'carroça', entity: e }, e.body);
  }

  updateCart(e, dt, t) {
    if (e.stopped) e.stopped -= dt; else e.zz += e.dir * 2.6 * dt;
    const p = this.worldPos(e.zz, e.u);
    const yaw = this.terrain.heading(e.zz) + (e.dir < 0 ? Math.PI : 0);
    e.mesh.position.copy(p);
    e.mesh.rotation.y = yaw;
    e.body.setNextKinematicTranslation(p);
    e.body.setNextKinematicRotation(this.rot(yaw));
    if (!e.stopped) e.mesh.userData.legs?.forEach((l, i) => (l.rotation.x = Math.sin(t * 7 + (i % 2 ? Math.PI : 0)) * 0.5));
    if (!e.stopped) e.mesh.userData.rig?.mixer.update(dt);
    e.z = e.zz;
  }

  // --- people: never get hit, they always dodge ---
  buildPerson(e, s) {
    const role = s.type;
    const opts = role === 'performer' ? { kind: this.rnd() < 0.5 ? 'dancer' : 'juggler' } : {};
    const c = createCharacter(role, this.rnd, opts);
    e.c = c;
    e.role = role;
    const p = { c, u: role === 'seller' ? (this.rnd() < 0.5 ? -0.2 : 0.2) : s.u * 0.5, z: s.z, dodge: 0, wander: role === 'drunk' ? 1 : role === 'seller' ? 0.6 : 0, phase: this.rnd() * 10 };
    p.base = role === 'seller' ? 'offer' : role === 'drunk' ? 'drunk' : opts.kind === 'dancer' ? 'dance' : 'juggle';
    c.play(p.base);
    e.person = p;
    this.scene.add(c.root);
    if (role === 'seller' && this.rnd() < 0.7) {
      // stall on the shoulder, slightly invading the road: hitting it hurts YOUR car
      const side = this.rnd() < 0.5 ? -1 : 1;
      const st = P.stall(c.extras.userData.product === 'biscoito' ? 'biscoito' : 'water');
      this.addStatic(st, s.z + 6, side * (ROAD_HALF - 0.4), Math.PI / 2 * -side);
      const sp = st.position;
      this.collider(this.R.ColliderDesc.cuboid(0.8, 0.6, 0.4).setTranslation(sp.x, sp.y + 0.6, sp.z).setRotation(this.rot(st.rotation.y)), { cat: 'stall', label: 'barraca', fx: c.extras.userData.product });
      e.stall = st;
    }
    this.placePerson(p);
  }

  buildET(e, s) {
    const mesh = P.et();
    let clock = this.rnd() * 9;
    const p = { c: { root: mesh, update(dt) { mesh.userData.rock(clock += dt); }, play() {} }, u: s.side * (ROAD_HALF + 1.5), z: s.z, dodge: 0, wander: 0.7, phase: this.rnd() * 10, et: true, base: 'idle' };
    e.person = p;
    this.scene.add(mesh);
    this.placePerson(p);
  }

  placePerson(p) {
    const pos = this.worldPos(p.z, p.u);
    p.c.root.position.copy(pos);
    p.c.root.position.y += p.lift || 0;
  }

  updatePerson(e, dt, t, ctx) {
    const p = e.person;
    if (p.wander && p.dodge <= 0) {
      // drunks zigzag across the lanes; sellers patrol between them; ETs cross now and then
      const range = p.et ? ROAD_HALF + 2 : e.role === 'drunk' ? 4.5 : 2.6;
      const target = Math.sin(t * 0.25 * p.wander + p.phase) * range;
      const du = target - p.u;
      p.u += Math.sign(du) * Math.min(Math.abs(du), 0.9 * p.wander * dt);
      if (e.role === 'drunk') p.z += Math.sin(t * 0.7 + p.phase) * 0.3 * dt;
      const yaw = this.terrain.heading(p.z) + (du > 0 ? Math.PI / 2 : -Math.PI / 2);
      p.c.root.rotation.y = yaw;
      if (e.role === 'seller') p.c.play(Math.abs(du) > 0.2 ? 'walk' : 'offer');
    }
    this.updateDodger(p, dt, t, ctx, false);
    if (e.role === 'seller' && ctx.player && !p.shouted && Math.abs(ctx.player.z - p.z) < 25) {
      p.shouted = true;
      const product = ['water', 'biscoito', 'charger'].includes(e.c.extras.userData.product) ? e.c.extras.userData.product : 'water';
      const at = this.worldPos(p.z, p.u).add(new THREE.Vector3(0, 1.6, 0));
      this.audio?.voice('seller_' + product, this.lang, at);
      this.race.speak(this.audio?.voiceText('seller_' + product, this.lang) ?? '', at.clone().add(new THREE.Vector3(0, 0.8, 0)));
    }
  }

  // Comic dodge: jump sideways out of any vehicle's path in time. Nobody gets hurt. Ever.
  updateDodger(p, dt, t, ctx, inPit) {
    const c = p.c;
    if (p.dodge > 0) {
      p.dodge -= dt;
      const k = 1 - p.dodge / p.dodgeDur;
      p.u = p.u0 + (p.u1 - p.u0) * Math.min(1, k * 1.4);
      p.lift = Math.sin(Math.min(1, k) * Math.PI) * (p.et ? 3 : 1.2) + (inPit ? p.depthLift * (1 - Math.min(1, k)) : 0);
      c.root.rotation.z = p.et ? 0 : Math.sin(k * Math.PI) * 0.6 * Math.sign(p.u1 - p.u0);
      if (p.dodge <= 0) { c.play(p.base); c.root.rotation.z = 0; p.lift = 0; p.cooldown = 1.5; if (inPit) p.out = true; }
    } else {
      p.cooldown = Math.max(0, (p.cooldown || 0) - dt);
      for (const v of ctx.vehicles) {
        const rel = p.z - v.z;
        const speed = Math.max(3, v.speed);
        if (rel < -2 || rel > speed * 1.1 + 6) continue;
        if (Math.abs(v.u + v.lateralVel * (rel / speed) - p.u) < 2.8 && !p.cooldown) {
          // jump to the side away from the car, to the road edge if needed
          const dir = p.u >= v.u ? 1 : -1;
          p.u0 = p.u;
          p.u1 = Math.abs(v.u + dir * 3.2) > ROAD_HALF + 1.5 ? v.u - dir * 3.2 : v.u + dir * 3.2;
          p.dodgeDur = 0.6; p.dodge = 0.6;
          p.depthLift = inPit ? 0.6 : 0;
          c.play('dodge');
          if (v.isPlayer) {
            const ids = this.audio?.voiceIds('dodge_', this.lang) || [];
            const id = ids[(Math.random() * ids.length) | 0];
            const at = this.worldPos(p.z, p.u).add(new THREE.Vector3(0, 1.6, 0));
            if (id) {
              this.audio.voice(id, this.lang, at);
              this.race.speak(this.audio.voiceText(id, this.lang), at.clone().add(new THREE.Vector3(0, 0.8, 0)));
            }
          }
          break;
        }
      }
    }
    if (!p.dodge && inPit && !p.out) { c.update(dt); return; }
    this.placePerson(p);
    c.update(dt);
  }

  // --- enforcement zones ---
  buildRadar(e, s) {
    const pole = P.radarPole();
    this.addStatic(pole, s.z, ROAD_HALF + 1.2, Math.PI);
    e.pole = pole;
    const sign = P.signPost(`${this.lang === 'en' ? 'SPEED CAMERA' : 'RADAR'} ${s.limit} km/h`, { bg: '#ffffff', fg: '#c1121f', w: 2.2, h: 1, poleH: 1.6 });
    this.addStatic(sign, s.z - 60, ROAD_HALF + 1.2);
    e.passed = new Set();
  }

  updateRadar(e, dt, t, ctx) {
    const f = e.pole.userData.flash;
    f.material.emissiveIntensity = Math.max(0, f.material.emissiveIntensity - dt * 8);
    for (const v of ctx.vehicles) {
      if (e.passed.has(v) || v.z < e.z) continue;
      e.passed.add(v);
      if (v.speed * 3.6 > e.spawn.limit + 7) {
        f.material.emissiveIntensity = 12;
        this.race.penalty(v, 'fine', 3, `${this.lang === 'en' ? 'SPEED CAMERA' : 'RADAR'}: ${Math.round(v.speed * 3.6)} km/h`);
        if (v.isPlayer) this.audio?.flash();
      }
    }
  }

  stopZoneCommon(e, s, label) {
    e.stopped = new Set();
    e.passed = new Set();
    e.z0 = s.z - 10; e.z1 = s.z + 2;
    const paint = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 };
    this.scene.add(new THREE.Mesh(roadStrip(this.terrain, s.z + 2, 0.5, ROAD_HALF - 0.3), new THREE.MeshStandardMaterial({ color: 0xd8d5cc, roughness: 0.8, ...paint })));
    this.scene.add(new THREE.Mesh(roadStrip(this.terrain, s.z - 4, 1.6, 3), new THREE.MeshStandardMaterial({ map: signTexture(label, { bg: '#00000000', fg: '#ffffff', border: '#00000000', w: 512, h: 128 }), transparent: true, depthWrite: false, ...paint })));
  }

  // The checkpoint's patrol car: the Palio model in white with the PM's blue band and lettering
  // and a roof light bar, standing on its wheels. Null until the race preloads the model.
  policeCarModel() {
    const glb = this.race.policeGLB;
    if (!glb) return null;
    const def = VEHICLES.find(v => v.id === 'palio');
    const m = new CarModel(def, { driver: false, rand: () => 0.5 });
    glb.userData.tint = '#efefec';
    m.useGLB(glb);
    const d = m.d, hp = -d.hgt / 2 + (d.radius + 0.22 - groundClearance(def));
    m.wheels.forEach((w, i) => w.position.set((i % 2 ? -1 : 1) * (d.wid / 2 - d.wheelW / 2 - 0.02), hp - 0.22, (i < 2 ? 1 : -1) * d.wheelbase / 2));
    m.root.position.y = -(hp - 0.22) + d.radius;
    m.root.updateMatrixWorld(true);
    const bb = new THREE.Box3();
    glb.traverseVisible(o => { if (o.isMesh) bb.expandByObject(o); });
    bb.applyMatrix4(m.body.matrixWorld.clone().invert());
    // where the bodywork is, felt with rays (the box includes the mirrors and the aerial)
    const inv = m.body.matrixWorld.clone().invert(), ray = new THREE.Raycaster();
    const feel = (from, dir, axis) => {
      ray.set(new THREE.Vector3(...from).applyMatrix4(m.body.matrixWorld), new THREE.Vector3(...dir).transformDirection(m.body.matrixWorld));
      const hit = ray.intersectObject(glb, true)[0];
      return hit ? hit.point.applyMatrix4(inv)[axis] : null;
    };
    const mid = (bb.max.z + bb.min.z) / 2, bl = (bb.max.z - bb.min.z) * 0.5, by = bb.min.y + (bb.max.y - bb.min.y) * 0.42;
    const roofs = [-0.4, -0.25, 0.25, 0.4].map(x => feel([x, bb.max.y + 1, mid], [0, -1, 0], 'y')).filter(v => v !== null);
    const roof = roofs.length ? Math.max(...roofs) : bb.max.y;
    const doors = [-0.5, -0.25, 0, 0.25, 0.5].map(k => feel([bb.max.x + 1, by, mid + k * bl], [-1, 0, 0], 'x')).filter(v => v !== null);
    const door = doors.length ? Math.max(...doors) : bb.max.x;
    // side bands with lettering, just proud of the doors
    const band = signTexture(this.lang === 'en' ? 'MILITARY POLICE' : 'POLÍCIA MILITAR', { bg: '#1d3f8f', fg: '#ffffff', border: '#1d3f8f', w: 1024, h: 128 });
    const bandMat = new THREE.MeshStandardMaterial({ map: band, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 });
    const bh = 0.2;
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(bl, bh), bandMat);
      p.position.set(sx * (door + 0.006), by, mid);
      p.rotation.y = sx * Math.PI / 2;
      m.body.add(p);
    }
    // light bar: black base, red and blue domes that flash
    const top = roof, cz = mid;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.3), new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.4 }));
    base.position.set(0, top - 0.005, cz);
    m.body.add(base);
    const lights = [0xff1a1a, 0x1a4dff].map((c, i) => {
      const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.24), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 2, roughness: 0.2, transparent: true, opacity: 0.92 }));
      l.position.set(i ? 0.27 : -0.27, top + 0.07, cz);
      m.body.add(l);
      return l;
    });
    const g = new THREE.Group();
    g.add(m.root);
    g.userData.lights = lights;
    return g;
  }

  buildBlitz(e, s) {
    this.stopZoneCommon(e, s, this.lang === 'en' ? 'STOP' : 'PARE');
    e.kind = 'blitz';
    const car = this.policeCarModel() || P.policeCar();
    this.addStatic(car, s.z + 6, ROAD_HALF + 2, 0.3);
    // all four wheels on the ground, whatever the slope and the camber of the verge
    const t = this.terrain, yaw = car.rotation.y, lie = (dx, dz) => t.height(car.position.x + Math.sin(yaw) * dz + Math.cos(yaw) * dx, car.position.z + Math.cos(yaw) * dz - Math.sin(yaw) * dx);
    const f = lie(0, 1.2), b = lie(0, -1.2), l = lie(0.7, 0), r = lie(-0.7, 0);
    car.rotation.set(-Math.atan2(f - b, 2.4), yaw, Math.atan2(l - r, 1.4), 'YXZ');
    car.position.y = Math.max((f + b) / 2, (l + r) / 2);
    e.lights = car.userData.lights;
    e.cops = [];
    for (let i = 0; i < 2; i++) {
      const c = createCharacter('police', this.rnd);
      c.play(i ? 'signal' : 'wave');
      this.addStatic(c.root, s.z - 2 + i * 4, ROAD_HALF - 0.3 - i * 0.4, -Math.PI / 2);
      e.cops.push(c);
    }
    for (let i = 0; i < 6; i++) this.addStatic(P.trafficCone(), s.z - 30 + i * 5, ROAD_HALF - 0.8 - i * 0.15);
    this.addStatic(P.signPost(this.lang === 'en' ? 'POLICE CHECKPOINT — STOP' : 'BLITZ — PARE O VEÍCULO', { bg: '#1d3557', w: 3, h: 1 }), s.z - 70, ROAD_HALF + 1.2);
  }

  buildToll(e, s) {
    this.stopZoneCommon(e, s, this.lang === 'en' ? 'TOLL' : 'PEDÁGIO');
    e.kind = 'toll';
    const booth = P.tollBooth(ROAD_HALF * 2);
    this.addStatic(booth, s.z + 3, 0);
    e.arms = booth.userData.arms;
    e.armOpen = [0, 0];
    this.addStatic(P.signPost(this.lang === 'en' ? 'TOLL 500 m — PAYMENT IN DAMAGE' : 'PEDÁGIO 500 m — PAGAMENTO EM DANO', { bg: '#1f5fa8', w: 3.4, h: 1.2 }), s.z - 80, ROAD_HALF + 1.2);
  }

  updateStopZone(e, dt, t, ctx) {
    if (e.lights) e.lights.forEach((l, i) => (l.material.emissiveIntensity = (Math.floor(t * 4) + i) % 2 ? 3 : 0.2));
    e.cops?.forEach(c => c.update(dt));
    for (const v of ctx.vehicles) {
      if (e.passed.has(v)) continue;
      if (v.z > e.z0 && v.z < e.z1 + 1 && Math.abs(v.speed) < 1.4) {
        if (!e.stopped.has(v)) {
          e.stopped.add(v);
          if (e.kind === 'toll') this.race.penalty(v, 'toll', 3, this.lang === 'en' ? 'TOLL: 3% damage. No Pix.' : 'PEDÁGIO: 3% de dano. Não aceita Pix.');
          else if (v.isPlayer) {
            const at = this.worldPos(e.z, ROAD_HALF - 1).add(new THREE.Vector3(0, 1.7, 0));
            this.audio?.voice('police_ok', this.lang, at);
            this.race.speak(this.audio?.voiceText('police_ok', this.lang) ?? '', at.clone().add(new THREE.Vector3(0, 0.8, 0)));
          }
        }
      }
      if (v.z > e.z1 + 1) {
        e.passed.add(v);
        if (!e.stopped.has(v)) {
          if (e.kind === 'toll') this.race.penalty(v, 'fine', 6, this.lang === 'en' ? 'TOLL EVADED! +toll +fine' : 'FUROU O PEDÁGIO! Multa + tarifa');
          else this.race.penalty(v, 'fine', 5, this.lang === 'en' ? 'IGNORED THE CHECKPOINT!' : 'FUROU A BLITZ! Multa!');
        }
      }
      if (e.arms && v.isPlayer) {
        const lane = v.u < 0 ? 0 : 1;
        if (e.stopped.has(v)) e.armOpen[lane] = Math.min(1, e.armOpen[lane] + dt * 2);
      }
    }
    if (e.arms) e.arms.forEach((a, i) => (a.rotation.z = e.armOpen[i] * 1.3 * (i ? 1 : -1)));
  }

  buildStopGo(e, s) {
    e.kind = 'stopgo';
    const z = s.z;
    e.cycle = 0;
    const worker = createCharacter('worker', this.rnd);
    worker.play('paddle');
    this.addStatic(worker.root, z - 2, (s.side || 1) * -(ROAD_HALF - 0.4), (s.side || 1) * Math.PI / 2);
    e.worker = worker;
    // the flagger looks across the road, the sign at the cars coming
    for (const c of worker.carried || []) c.yaw = Math.PI - (s.side || 1) * Math.PI / 2;
    e.paddle = worker.extras.userData.paddle;
    e.sign = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.21), new THREE.MeshBasicMaterial({ map: signTexture('PARE', { bg: '#d62828', w: 256, h: 128 }), side: THREE.DoubleSide }));
    e.signGo = signTexture(this.lang === 'en' ? 'GO' : 'SIGA', { bg: '#2a9d8f', w: 256, h: 128 });
    e.signStop = e.sign.material.map;
    e.paddle.add(e.sign);
    e.sign.position.y = 0.03; e.sign.rotation.x = -Math.PI / 2;
    e.passed = new Set();
    e.stopLine = z;
    this.addStatic(P.signPost(this.lang === 'en' ? 'ROADWORKS — STOP/GO AHEAD' : 'OBRAS — PARE E SIGA', { bg: '#ff7a1a', fg: '#111', w: 3, h: 1.1 }), z - 70, ROAD_HALF + 1.2);
    if (s.type === 'obras') {
      const side = s.side;
      for (let k = 0; k < s.len; k += 5) {
        this.addStatic(P.trafficCone(this.route.scale || 1), z + k, side * 0.6);
        if (k % 20 === 0) {
          const b = P.barrier();
          const obj = this.addStatic(b, z + k + 2, side * LANE_OFFSET, Math.PI / 2);
          this.collider(this.R.ColliderDesc.cuboid(1, 0.6, 0.1).setTranslation(obj.position.x, obj.position.y + 0.6, obj.position.z).setRotation(this.rot(obj.rotation.y)), { cat: 'hard', label: 'barreira' });
        }
      }
      for (let i = 0; i < 2; i++) {
        const w = createCharacter('worker', this.rnd, { paddle: false });
        w.play(i ? 'idle' : 'sit'); // one works, the other supervises
        this.addStatic(w.root, z + 25 + i * 30, side * (LANE_OFFSET + 1));
        (e.extraWorkers ||= []).push(w);
      }
      const sign = P.signPost(this.lang === 'en' ? 'WORKS SINCE 1998 — FORECAST: YES' : 'OBRA DESDE 1998 — PREVISÃO: SIM', { bg: '#ff7a1a', fg: '#111', w: 3.2, h: 1.2 });
      this.addStatic(sign, z + 12, -side * (ROAD_HALF + 1.2));
    }
  }

  updateStopGo(e, dt, t, ctx) {
    e.cycle = (e.cycle + dt) % 14;
    const stop = e.cycle < 7;
    e.stop = stop;
    e.sign.material.map = stop ? e.signStop : e.signGo;
    e.worker.update(dt);
    e.extraWorkers?.forEach(w => w.update(dt));
    for (const v of ctx.vehicles) {
      if (e.passed.has(v)) continue;
      if (v.z > e.stopLine) {
        e.passed.add(v);
        if (stop && Math.abs(v.speed) > 2) this.race.penalty(v, 'fine', 4, this.lang === 'en' ? 'RAN THE STOP SIGN!' : 'FUROU O PARE-E-SIGA!');
      }
    }
  }

  // Signal for AI: a stop zone ahead that wants this vehicle to stop now.
  stopRequest(v) {
    for (const e of this.entities) {
      if (!e.zone || !e.built) continue;
      if (e.z0 !== undefined && !e.passed.has(v) && !e.stopped.has(v) && v.z > e.z0 - 40 && v.z < e.z1) return e.z0 + 4;
      if (e.kind === 'stopgo' && e.stop && !e.passed.has(v) && v.z > e.stopLine - 40 && v.z < e.stopLine) return e.stopLine - 2;
    }
    return null;
  }

  update(dt, t, ctx) {
    const pz = ctx.player.z;
    for (const e of this.entities) {
      if (!e.built && e.z < pz + 260) {
        const n = this.scene.children.length;
        e.build(); e.built = true;
        // what stands at a place of its own (strips laid on the road have their place in the vertices)
        for (const o of this.scene.children.slice(n)) if (o.position.lengthSq() > 0) this.shown.push(o);
      }
      if (!e.built || !e.update) continue;
      if (Math.abs(e.z - pz) < 160 || e.zone) e.update(dt, t, ctx);
    }
    if (this.dynamics) for (const d of this.dynamics) {
      if (d.body.isSleeping()) continue;
      const p = d.body.translation(), r = d.body.rotation();
      d.mesh.position.set(p.x, p.y + d.offY, p.z);
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  // `side`: the side the vehicle passes on; the animal jumps the other way.
  // People and rigged animals are never culled by the renderer (their bounds do not follow the
  // skeleton), nor is their shadow: leave out what is far behind the camera or a dot ahead of it.
  cull(z) {
    for (const o of this.shown) {
      const out = o.position.z < z - 60 || o.position.z > z + 240;
      if (out === !!o.userData.culled) continue;
      if (out) { o.userData.culled = true; o.userData.wasVisible = o.visible; o.visible = false; }
      else { o.userData.culled = false; o.visible = o.userData.wasVisible; }
    }
  }

  onHit(info, vehicle, side = 0) {
    if (info.entity && info.cat === 'animal') {
      const e = info.entity;
      if (e.sleeping) { e.hitAt = performance.now() / 1000; }
      else { e.fleeing = true; if (e.kind) { e.hop = 0.35; e.hopTo = -side || Math.sign(e.u) || 1; } }
    }
  }
}
