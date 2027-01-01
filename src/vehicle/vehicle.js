// A racing vehicle: physics + model + damage bookkeeping + surface effects.
import * as THREE from 'three';
import { CarPhysics, groups, GROUP_DEBRIS } from './carPhysics.js';
import { CarModel } from './carModel.js';
import { Glance } from './glance.js';
import { HIT_LINES } from '../data/text.js';

const CAT_MULT = { animal: 1.0, hard: 1.35, stall: 0.8, cone: 0.12, car: 0.7, debris: 0.25 };
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4();

export class Vehicle {
  constructor(game, def, { isPlayer = false, name, ai = null, pos, heading = 0, glb = null, drivers = null, look = 'player' }) {
    this.game = game;
    this.def = def;
    this.isPlayer = isPlayer;
    this.name = name;
    this.ai = ai;
    this.phys = new CarPhysics(game.world, game.R, def, pos, heading);
    this.model = new CarModel(def, { rand: Math.random });
    if (glb) { this.model.useGLB(glb); this.model.seatDriver(drivers, look); }
    game.scene.add(this.model.root);
    this.glance = new Glance(this.phys, game.terrain);
    this.damage = 0;
    this.invoice = new Map();
    this.hitLog = [];
    this.worst = null;
    this.wheelCooldown = [0, 0, 0, 0];
    this.scrapeCooldown = 0;
    this.collCooldown = 0;
    this.mult = 1.6 / (0.4 + def.durability * 0.22);
    this.lostHubcaps = [false, false, false, false];
    this.z = pos.z; this.u = 0; this.lateralVel = 0;
    this.finished = false;
    this.finishTime = 0;
    this.smokeT = 0;
    this.inWater = false;
    this.flatCount = 0;
  }

  get speed() { return this.phys.speed; }

  addDamage(cat, raw, { point = null, msg = null, silent = false } = {}) {
    if (this.finished) return 0;
    const isPenalty = ['fine', 'toll', 'patience', 'overtime'].includes(cat);
    const pct = isPenalty ? raw : raw * this.mult;
    if (pct < 0.05) return 0;
    const before = this.damage;
    this.damage = Math.min(100, this.damage + pct);
    const real = this.damage - before;
    const item = this.invoice.get(cat) || { cat, count: 0, pct: 0 };
    item.count++; item.pct += real;
    this.invoice.set(cat, item);
    this.hitLog.push({ cat, pct: real, t: this.game.time });
    if (!isPenalty && (!this.worst || real > this.worst.pct)) {
      this.worst = { pct: real, t: this.game.time, cat };
      if (this.isPlayer) this.game.replay?.markWorst(this.game.time);
    }
    this.applyVisualDamage(cat, real, point);
    if (this.isPlayer && !silent) {
      const lang = this.game.lang;
      let text = msg;
      if (!text) {
        const pool = this.def.legendary && Math.random() < 0.6 ? HIT_LINES[lang].uno : HIT_LINES[lang][cat] || HIT_LINES[lang].hard;
        text = pool[(Math.random() * pool.length) | 0];
      }
      const p = this.phys.position();
      this.game.say(`${text} −${real.toFixed(1)}%`, new THREE.Vector3(p.x, p.y + 1.8, p.z), real > 4 ? '#ff4d4d' : '#ffd166', real > 3 ? 1.3 : 1);
      this.game.onPlayerHit?.(cat, real);
    }
    return real;
  }

  applyVisualDamage(cat, pct, point) {
    const m = this.model;
    const local = new THREE.Vector3();
    if (point) {
      const p = this.phys.body.translation(), r = this.phys.body.rotation();
      local.set(point.x - p.x, point.y - p.y, point.z - p.z).applyQuaternion(tmpQ.set(r.x, r.y, r.z, r.w).invert());
    } else {
      local.set((Math.random() - 0.5) * this.phys.dims.wid, -0.1, (Math.random() < 0.5 ? 1 : -1) * this.phys.dims.len * 0.45);
    }
    if (pct > 0.8 && this.def.kind !== 'moto') m.dent(local, Math.min(2.5, pct * 0.35));
    if (this.def.legendary) return; // the Uno shrugs it off
    if (pct > 3 || this.damage > 25) {
      if (local.z > 0) { if (m.breakLight(true, local.x > 0 ? 0 : 1) && this.isPlayer) this.game.say(this.game.lang === 'en' ? 'Headlight: gone' : 'Farol: já era', this.headPos(), '#ffd166'); }
      else m.breakLight(false, local.x > 0 ? 0 : 1);
    }
    if ((pct > 4.5 || this.damage > 45) && ['hard', 'animal', 'car', 'stall'].includes(cat)) {
      if (m.hangBumper(local.z > 0 ? 'front' : 'rear') && this.isPlayer) this.game.say(this.game.lang === 'en' ? 'Bumper hanging by a thread!' : 'Para-choque pendurado!', this.headPos(), '#ffd166');
    }
  }

  headPos() { const p = this.phys.position(); return new THREE.Vector3(p.x, p.y + 2.3, p.z); }

  loseHubcap(i) {
    if (this.lostHubcaps[i] || this.def.kind === 'moto') return;
    this.lostHubcaps[i] = true;
    const w = this.model.wheels[i];
    const hub = w.userData.hubcap;
    hub.visible = false;
    const wp = w.getWorldPosition(new THREE.Vector3());
    const R = this.game.R;
    const side = i % 2 === 0 ? 1 : -1;
    const body = this.game.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(wp.x, wp.y + 0.1, wp.z).setCcdEnabled(true));
    this.game.world.createCollider(R.ColliderDesc.cylinder(0.02, this.phys.dims.radius * 0.62).setMass(1).setFriction(0.6).setCollisionGroups(groups(GROUP_DEBRIS, 0xfffa)), body);
    const lv = this.phys.body.linvel();
    const r = this.phys.body.rotation();
    const sideDir = new THREE.Vector3(side, 0, 0).applyQuaternion(tmpQ.set(r.x, r.y, r.z, r.w));
    body.setLinvel({ x: lv.x * 0.8 + sideDir.x * 3, y: 2.5, z: lv.z * 0.8 + sideDir.z * 3 }, true);
    // rolling on its edge, like in the movies
    body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2).premultiply(tmpQ.set(r.x, r.y, r.z, r.w)), true);
    body.setAngvel({ x: sideDir.x * 15, y: 0, z: sideDir.z * 15 }, true);
    const mesh = hub.clone();
    mesh.visible = true;
    mesh.rotation.set(0, 0, 0);
    const holder = new THREE.Group();
    holder.add(mesh);
    this.game.scene.add(holder);
    this.game.debris.push({ body, mesh: holder, life: 7 });
    if (this.isPlayer) this.game.say(this.game.lang === 'en' ? 'There goes a hubcap!' : 'Lá se foi a calota!', this.headPos(), '#9fd3ff');
  }

  flatTire(i) {
    if (this.def.legendary || this.phys.flat[i]) return;
    this.phys.setFlat(i);
    this.flatCount++;
    if (this.isPlayer) this.game.say(this.game.lang === 'en' ? 'FLAT TIRE! Psssss...' : 'PNEU FURADO! Fsssss...', this.headPos(), '#ff4d4d', 1.3);
    this.game.audio?.hiss();
  }

  // Wheel impacts → damage by category of what's under the wheel.
  processWheelHits(hits, dt) {
    const t = this.game.terrain;
    const susp = this.def.suspension;
    const th = 2.0 + susp * 0.22;
    for (const h of hits) {
      if (this.wheelCooldown[h.wheel] > 0) continue;
      const cp = this.phys.vc.wheelContactPoint(h.wheel);
      if (!cp) continue;
      const loc = t.toLocal(cp.x, cp.z);
      const f = t.featureAt(loc.u, loc.z, 0.6);
      let cat = 'pothole';
      if (f?.type === 'bump' || f?.type === 'bulge' || f?.type === 'dip') cat = 'bump';
      else if (f?.kind === 'cratera' || f?.kind === 'pothole_picnic' || (f && f.r > 1.8)) cat = 'cratera';
      else if (!f) {
        const seg = t.segmentAt(loc.z);
        cat = seg?.type === 'mud' ? 'mud' : seg?.type === 'flood' ? 'water' : 'pothole';
      }
      const excess = h.compVel - th;
      if (excess <= 0) continue;
      let raw = excess * 0.8 + (h.bottomed ? 0.8 : 0);
      if (cat === 'cratera') raw *= 1.5;
      if (!f && cat === 'pothole') raw *= 0.4; // generic roughness (studs, dirt)
      this.wheelCooldown[h.wheel] = 0.3;
      // pair wheels on the same axle often hit together: count once
      this.wheelCooldown[h.wheel ^ 1] = Math.max(this.wheelCooldown[h.wheel ^ 1], 0.12);
      const dealt = this.addDamage(cat, raw, { point: new THREE.Vector3(cp.x, cp.y + 0.3, cp.z) });
      this.game.audio?.thump(Math.min(1, raw / 5), this.isPlayer);
      this.game.particles.emit(cat === 'mud' ? 'mud' : cat === 'water' ? 'water' : 'dust', cp, 6 + raw * 2, { up: 2 + raw * 0.3 });
      if (this.isPlayer) this.game.shake(Math.min(1, raw / 4));
      this.model.body.position.y = -Math.min(0.08, raw * 0.01);
      if (dealt > 0.5 && Math.random() < 0.08 + dealt * 0.03) this.loseHubcap(h.wheel);
      if (dealt > 2.5 && Math.random() < (h.bottomed ? 0.12 : 0.04) * (cat === 'cratera' ? 2 : 1)) this.flatTire(h.wheel);
    }
  }

  // Ran into something that does not push back (glance.js): the blow is felt, the car goes on.
  onKnock(info, speed, side) {
    this.onCollision(info, null, speed * 0.6);
    this.game.obstacles.onHit(info, this, side);
  }

  onCollision(info, other, knock = 0) {
    if (this.collCooldown > 0) return;
    const lv = this.phys.body.linvel(), pv = this.phys.prevVel;
    const dv = Math.hypot(lv.x - pv.x, lv.y - pv.y, lv.z - pv.z);
    const rel = other ? Math.hypot(lv.x - other.x, lv.z - other.z) : Math.hypot(lv.x, lv.z);
    const sev = knock || Math.max(dv, rel * 0.6);
    const cat = info.cat;
    const raw = Math.max(0, sev - 1.2) * 1.5 * (CAT_MULT[cat] ?? 1);
    if (raw < 0.15) return;
    this.collCooldown = 0.35;
    const p = this.phys.position();
    const front = new THREE.Vector3(0, 0, this.phys.dims.len / 2).applyQuaternion(this.quat());
    const point = new THREE.Vector3(p.x + front.x, p.y, p.z + front.z);
    const outCat = cat === 'cone' || cat === 'debris' ? 'hard' : cat;
    this.addDamage(outCat, raw, { point });
    this.game.audio?.crash(Math.min(1, raw / 6), this.isPlayer, cat);
    if (cat === 'stall' && info.fx === 'biscoito') this.game.particles.emit('confetti', point, 30, { up: 4 });
    else if (info.fx === 'melon') this.game.particles.emit('mud', point, 20, { up: 3 });
    else this.game.particles.emit('spark', point, 12, { up: 3 });
    if (this.isPlayer) this.game.shake(Math.min(1, raw / 3));
  }

  quat() { const r = this.phys.body.rotation(); return tmpQ.set(r.x, r.y, r.z, r.w).clone(); }

  update(dt, t, obstacles) {
    const game = this.game;
    for (let i = 0; i < 4; i++) this.wheelCooldown[i] = Math.max(0, this.wheelCooldown[i] - dt);
    this.scrapeCooldown = Math.max(0, this.scrapeCooldown - dt);
    this.collCooldown = Math.max(0, this.collCooldown - dt);
    const p = this.phys.position();
    const loc = game.terrain.toLocal(p.x, p.z);
    this.z = p.z; this.u = loc.u;
    const lv = this.phys.body.linvel();
    const h = game.terrain.heading(p.z);
    this.lateralVel = -(lv.x * Math.cos(h) - lv.z * Math.sin(h)) * -1;

    // surfaces
    const seg = game.terrain.segmentAt(p.z);
    const onRoad = Math.abs(loc.u) < 6.5;
    const sp = Math.abs(this.speed);
    let grip = 1;
    if (seg && onRoad) {
      if (seg.type === 'mud') {
        grip = 0.55 + this.def.clearance * 0.03;
        this.phys.applyDrag(0.35 + (10 - this.def.clearance) * 0.04, dt);
        if (sp > 3 && Math.random() < dt * 20) game.particles.emit('mud', this.wheelWorld(2 + (Math.random() < 0.5 ? 0 : 1)), 3, { up: 3, vel: { x: -lv.x * 0.3, y: 0, z: -lv.z * 0.3 } });
        if (sp > 9 && Math.random() < dt * 2) this.addDamage('mud', (sp - 9) * 0.15, { silent: Math.random() < 0.7 });
      } else if (seg.type === 'flood') {
        grip = 0.75;
        this.phys.applyDrag(0.25 + sp * 0.03, dt);
        if (sp > 2 && Math.random() < dt * 30) game.particles.emit('water', this.wheelWorld((Math.random() * 4) | 0), 4, { up: 2 + sp * 0.2, spread: 1.5 });
        if (!this.inWater) {
          this.inWater = true;
          if (sp > 10) this.addDamage('water', (sp - 10) * 0.7);
          game.audio?.splash(this.isPlayer);
        }
      } else if (seg.type === 'dirt') {
        grip = 0.8;
        if (sp > 4 && Math.random() < dt * 12) game.particles.emit('dust', this.wheelWorld(2 + (Math.random() < 0.5 ? 0 : 1)), 2, { up: 1 });
      }
    }
    // unpaved routes: a dust trail behind every car, thicker with speed
    if (!seg && game.route?.surface === 'dirt' && onRoad) {
      grip *= 0.88;
      if (sp > 3 && Math.random() < dt * (8 + sp * 0.8)) game.particles.emit('dust', this.wheelWorld(2 + (Math.random() < 0.5 ? 0 : 1)), 2, { up: 1 + sp * 0.04, spread: 1.2 });
    }
    if (!seg || seg.type !== 'flood') this.inWater = false;
    if (!onRoad) { grip *= 0.85; if (sp > 6 && Math.random() < dt * 6) game.particles.emit('dust', this.wheelWorld(2), 1); }
    this.phys.surfaceGrip = grip * (game.env?.grip ?? 1);

    const hits = this.phys.step(dt);
    this.glance.update(dt, {
      infoOf: h => game.obstacles.byCollider.get(h),
      onKnock: (info, speed, side) => this.onKnock(info, speed, side),
      onEdge: out => this.addDamage('scrape', 0.3 + out * 0.15, { point: this.wheelWorld(loc.u > 0 ? 0 : 1) }),
    });
    if (this.isPlayer && game.state === 'racing' && !this.finished && this.glance.isStuck(dt)) {
      this.glance.rescue();
      game.say(game.lang === 'en' ? 'Back on the road!' : 'De volta à pista!', this.headPos(), '#9fd3ff');
    }
    this.processWheelHits(hits, dt);

    // scraping: chassis touching the ground
    if (this.scrapeCooldown <= 0) {
      let scraping = false;
      game.world.contactPairsWith(this.phys.collider, other => {
        if (scraping || !game.groundHandles.has(other.handle)) return;
        game.world.contactPair(this.phys.collider, other, (manifold) => { if (manifold.numContacts() > 0) scraping = true; });
      });
      if (scraping && sp > 1.5) {
        this.scrapeCooldown = 0.45;
        const raw = 0.4 + sp * 0.07;
        const bottom = this.wheelWorld(0).lerp(this.wheelWorld(3), 0.5);
        this.addDamage('scrape', raw, { point: bottom, silent: Math.random() < 0.5 });
        game.particles.emit('spark', bottom, 18, { up: 1.5, vel: { x: -lv.x * 0.4, y: 0, z: -lv.z * 0.4 } });
        game.audio?.scrape(this.isPlayer);
      }
    }
    // paint wear follows the damage (in steps, materials are not touched every frame)
    if (Math.abs(this.damage - (this.wornAt ?? 0)) > 2) { this.wornAt = this.damage; this.model.setWear?.(this.damage / 100); }
    // damage smoke
    if (this.damage > 35 && !this.def.legendary) {
      this.smokeT -= dt;
      if (this.smokeT < 0) {
        this.smokeT = this.damage > 65 ? 0.05 : 0.15;
        const hood = this.model.hood.clone().applyQuaternion(this.quat()).add(p);
        game.particles.emit(this.damage > 65 ? 'smoke' : 'steam', hood, this.damage > 80 ? 2 : 1, { up: 1.2, spread: 0.4 });
      }
    }
  }

  wheelWorld(i) {
    return this.model.wheels[i].getWorldPosition(new THREE.Vector3());
  }

  sync(t, dt) {
    const p = this.phys.body.translation(), r = this.phys.body.rotation();
    const root = this.model.root;
    root.position.set(p.x, p.y, p.z);
    root.quaternion.set(r.x, r.y, r.z, r.w);
    const vc = this.phys.vc;
    const d = this.phys.dims;
    for (let i = 0; i < 4; i++) {
      // wheels are children of the model root: work in chassis space
      const w = this.model.wheels[i];
      const hp = this.phys.wheelPos[i];
      const len = vc.wheelSuspensionLength(i) ?? this.phys.restLength;
      const flat = this.phys.flat[i] ? 0.06 : 0;
      w.position.set(this.def.kind === 'moto' ? 0 : hp.x, hp.y - len + flat * 0.5, hp.z);
      const steer = i < 2 ? -(vc.wheelSteering(i) ?? 0) : 0;
      w.quaternion.identity();
      w.rotateY(-steer);
      w.rotateX(vc.wheelRotation(i) ?? 0);
      w.scale.set(1, this.phys.flat[i] ? 0.82 : 1, this.phys.flat[i] ? 1.08 : 1);
    }
    // body: bounce recovery and moto lean
    const b = this.model.body;
    b.position.y *= Math.max(0, 1 - dt * 8);
    if (this.def.kind === 'moto') {
      const lean = -this.phys.steer * Math.min(1, Math.abs(this.speed) / 12) * 0.9;
      b.rotation.z += (lean - b.rotation.z) * Math.min(1, dt * 6);
    }
    this.model.setBrakeLights(this.phys.input.brake > 0.1 && this.speed > 0.5);
    this.model.update(dt, t);
  }

  dispose() {
    this.phys.dispose();
    this.game.scene.remove(this.model.root);
  }
}
