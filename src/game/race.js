// One race session: builds the route world, runs physics and rules, reports results.
import * as THREE from 'three';
import R from '@dimforge/rapier3d-compat';
import { Terrain, mulberry32, LANE_OFFSET } from '../world/terrain.js';
import { planLayout } from '../world/layout.js';
import { buildGroundColliders } from '../world/groundPhysics.js';
import { buildTrack } from '../world/track.js';
import { setCharacterNight, prepareCharacters } from '../world/characters.js';
import { Obstacles } from '../world/obstacles.js';
import { Environment } from '../world/environment.js';
import { Particles } from '../fx/particles.js';
import { Vehicle } from '../vehicle/vehicle.js';
import { AIDriver } from '../vehicle/ai.js';
import { CameraRig } from './cameras.js';
import { Replay } from './replay.js';
import { Post } from '../gfx/post.js';
import { skyEnvironment } from '../gfx/sky.js';
import { surfaceUniforms } from '../gfx/surfaces.js';
import { NightLights } from '../world/lights.js';
import { Grass } from '../world/grass.js';
import { updateLods } from '../gfx/bake.js';
import { getVehicle, AI_DRIVERS } from '../data/vehicles.js';
import { loadVehicleGLB, loadDrivers, loadProps, loadAnimals } from '../assets.js';
import * as P from '../world/props.js';

// imported scenery the track and obstacles use when the manifest has it
const SCENERY_PROPS = ['casa', 'oldhouse', 'palm', 'jungletree', 'banana', 'zebu', 'rustypickup', 'boxtruck', 'bus',
  'ph_old_tyre', 'ph_barrel_03', 'ph_propane_tank', 'ph_wooden_crate_01', 'ph_utility_box_01', 'ph_concrete_road_barrier'];

const STEP = 1 / 60;
const LOD_DIST = { medium: 65, high: 90, ultra: 130 };

export class Race {
  constructor(app, { vehicleId, route }) {
    this.app = app;
    this.lang = app.settings.lang;
    this.audio = app.audio;
    this.route = route;
    this.vehicleId = vehicleId;
    this.quality = app.quality;
    this.time = 0;
    this.raceTime = 0;
    this.state = 'loading';
    this.debris = [];
    this.patience = 1;
    this.overtimeAcc = 0;
    this.patienceHits = 0;
  }

  async load(progress) {
    progress(0.05);
    this.audio.preloadVoices(this.lang);
    const scene = (this.scene = new THREE.Scene());
    const world = (this.world = new R.World({ x: 0, y: -9.81, z: 0 }));
    world.timestep = STEP;
    this.R = R;
    this.eventQueue = new R.EventQueue(true);
    const seed = Math.floor(Math.random() * 1e6);
    const rnd = mulberry32(seed);
    const terrain = (this.terrain = new Terrain(this.route, seed % 97 + 1));
    const spawns = planLayout(terrain, this.route, rnd);
    progress(0.2);
    await frame();
    const ground = buildGroundColliders(world, R, terrain);
    this.groundHandles = new Set(ground.colliders.map(c => c.handle));
    progress(0.4);
    await frame();
    const low = this.quality.name === 'low';
    const props = await loadProps(SCENERY_PROPS, this.app.renderer, low);
    const propsFar = low ? null : await loadProps(SCENERY_PROPS, this.app.renderer, true);
    this.props = props;
    this.animals = await loadAnimals(['horse', 'donkey', 'dog'], this.app.renderer);
    if (this.route.fixed?.some(f => f.type === 'blitz')) this.policeGLB = await loadVehicleGLB('palio', this.app.renderer, this.quality.name !== 'high' && this.quality.name !== 'ultra');
    this.track = buildTrack(scene, terrain, this.route, this.quality, this.lang, props, propsFar);
    this.lods = this.track.group.userData.lods || [];
    progress(0.6);
    await frame();
    this.env = new Environment(scene, this.app.renderer, this.route, this.quality);
    this.envMap = skyEnvironment(this.app.renderer, this.route.theme, this.env.clearFog);
    // what wet asphalt and paint mirror while it rains by day
    this.stormMap = this.env.night ? null : skyEnvironment(this.app.renderer, this.route.theme, this.env.stormFog, 1);
    scene.environment = this.stormMap && this.env.rainAmount > 0.5 ? this.stormMap : this.envMap;
    scene.environmentIntensity = this.skyLight = this.env.night ? 1.6 : this.route.theme.time === 'dusk' ? 0.8 : 0.65;
    this.particles = new Particles(scene, this.quality.particles);
    setCharacterNight(this.env.night);
    this.obstacles = new Obstacles({ scene, world, R, terrain, route: this.route, particles: this.particles, audio: this.audio, lang: this.lang, race: this });
    this.obstacles.spawnAll(spawns);
    // the people this route will bring, dressed now rather than when they come into view
    const cast = { seller: 'seller', performer: 'performer', drunk: 'drunk', blitz: 'police', obras: 'worker', pareesiga: 'worker', pothole_picnic: 'picnic', truck: 'seller' };
    const extras = await prepareCharacters([...new Set(spawns.map(s => cast[s.type]).filter(Boolean))], frame, this.app.renderer);
    progress(0.7);

    // grid: player starts at the back (the impatient driver is right behind you)
    const def = getVehicle(this.vehicleId);
    const ais = shuffle(AI_DRIVERS.filter(a => a.vehicle !== def.id), rnd).slice(0, this.quality.aiCount);
    const slots = [];
    for (let i = 0; i <= ais.length; i++) slots.push({ z: 8 + Math.floor(i / 2) * 9, u: i % 2 ? LANE_OFFSET : -LANE_OFFSET });
    slots.reverse();
    this.vehicles = [];
    const drivers = await loadDrivers(this.app.renderer);
    const mk = async (d, opts, slot) => {
      const x = terrain.xAt(slot.u, slot.z);
      // the simplified copy on Low, and for the AI cars on Medium (the player's car stays detailed)
      const glb = await loadVehicleGLB(d.id, this.app.renderer, this.quality.name === 'low' || (this.quality.name === 'medium' && !opts.isPlayer));
      const v = new Vehicle(this, d, { ...opts, glb, drivers, pos: { x, y: terrain.height(x, slot.z), z: slot.z }, heading: terrain.heading(slot.z) });
      this.vehicles.push(v);
      return v;
    };
    this.player = await mk(def, { isPlayer: true, name: this.lang === 'en' ? 'You' : 'Você' }, slots[slots.length - 1]);
    for (let i = 0; i < ais.length; i++) {
      const a = ais[i];
      await mk(getVehicle(a.vehicle), { name: a.name, ai: new AIDriver(a, rnd), look: a.look }, slots[i]);
    }
    if (this.quality.grass) this.grass = new Grass(scene, terrain, this.route, this.quality);
    if (this.env.night) {
      this.nightLights = new NightLights(scene, terrain, this.route, this.quality, this.env);
      for (const v of this.vehicles) this.nightLights.attachCarCones(v);
    }
    this.vehicleByCollider = new Map(this.vehicles.map(v => [v.phys.collider.handle, v]));
    progress(0.85);

    // the impatient lorry tailgating the player: the imported box truck when there is one
    this.truck = this.tailgater() || bitrem();
    this.truck.visible = false;
    scene.add(this.truck);
    this.truckZ = -30;

    // the far plane sits just past the fog: nothing beyond it can be seen, so nothing is drawn
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, this.quality.far + 80);
    this.rig = new CameraRig(this.camera);
    this.rig.ground = (x, z) => this.terrain.height(x, z);
    this.rig.set(this.app.settings.camera || 0);
    this.replay = new Replay(this.vehicles);
    this.app.renderer.__scene = scene;
    this.app.renderer.__camera = this.camera;
    this.post = new Post(this.app.renderer, scene, this.camera, this.quality, this.route.theme.time);
    this.resize();
    // compile shaders up-front to avoid hitches on the first frames
    this.rig.update(0.016, this.player);
    for (const o of extras) scene.add(o); // none on a route without people
    this.app.renderer.compile(scene, this.camera);
    for (const o of extras) scene.remove(o);
    // the first picture sends every texture and mesh to the graphics card, which can take seconds:
    // draw it behind the loading screen, and wait until the card is through with it
    progress(0.95);
    await frame();
    for (let i = 0; i < 2; i++) {
      this.render(0.016);
      const gl = this.app.renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      await frame();
    }
    progress(1);
    this.state = 'countdown';
    this.countdown = 3.5;
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(w, h);
    this.particles?.setScale(h);
  }

  say(text, pos, color = '#fff', scale = 1) { this.app.hud.floater(text, pos, color, scale); }
  // a person talking: a speech bubble anchored over their head
  speak(text, pos) { this.app.hud.floater(text, pos, '#111418', 1, { bubble: true }); }
  shake(a) { this.rig.shake(a); }

  penalty(v, cat, pct, msg) {
    v.addDamage(cat, pct, { msg });
    if (v.isPlayer) this.audio.flash();
  }

  onPlayerHit(cat, pct) {
    this.app.hud.flashDamage(pct);
  }

  update(dt) {
    if (this.state === 'paused' || this.state === 'loading') return;
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const input = this.app.input.poll(dt);
    const p = this.player;

    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== before && now <= 3) { this.app.hud.countdown(now > 0 ? String(now) : null); this.audio.countdown(false); }
      if (this.countdown <= 0) {
        this.state = 'racing';
        for (const v of this.vehicles) v.phys.input.hold = false;
        this.app.hud.countdown('GO');
        this.audio.countdown(true);
      }
      for (const v of this.vehicles) Object.assign(v.phys.input, { throttle: 0, brake: 0, steer: 0, handbrake: 0, hold: true });
    } else if (this.state === 'racing' || this.state === 'finished') {
      this.raceTime += dt;
      for (const v of this.vehicles) v.phys.input.hold = false;
      if (!p.finished) Object.assign(p.phys.input, input);
      else Object.assign(p.phys.input, { throttle: 0, brake: 0.6, steer: 0, handbrake: 0 });
      for (const v of this.vehicles) if (v.ai && !v.finished) v.ai.drive(v, dt, this);
      for (const v of this.vehicles) if (v.finished && v.ai) Object.assign(v.phys.input, { throttle: 0, brake: 0.5, steer: 0 });
    }

    // fixed-step physics
    this.acc = (this.acc || 0) + dt;
    let steps = 0;
    while (this.acc >= STEP && steps < 4) {
      for (const v of this.vehicles) v.update(STEP, this.time, this.obstacles);
      this.world.step(this.eventQueue);
      this.drainEvents();
      this.acc -= STEP;
      steps++;
    }
    if (steps === 4) this.acc = 0;

    const ctx = { player: p, vehicles: this.vehicles };
    this.obstacles.update(dt, this.time, ctx);
    for (const v of this.vehicles) v.sync(this.time, dt);
    this.updateDebris(dt);
    this.particles.update(dt);
    if (this.state !== 'countdown') this.rules(dt);

    const pp = p.model.root.position;
    const progress = Math.min(1, Math.max(0, p.z / this.terrain.length));
    const msg = this.env.tick(dt, pp, progress, this.lang);
    if (this.stormMap) {
      const storm = this.env.rainAmount > 0.5;
      this.scene.environment = storm ? this.stormMap : this.envMap;
      this.scene.environmentIntensity = storm ? (this.route.theme.time === 'dusk' ? 1.8 : 1.3) : this.skyLight;
    }
    if (msg) this.app.hud.banner(msg);
    // headlights follow the player
    this.env.aimHeadlights(p.model.root, p.model.d.len);
    if (this.env.night) for (const v of this.vehicles) v.model.setHeadlights(true);
    const lm = this.track.group.userData.landmark?.userData.follow && this.track.group.userData.landmark;
    if (lm) {
      const f = lm.userData.follow, D = this.quality.far * 0.72, k = D / f.size;
      const z = p.z + f.dz * D;
      lm.scale.setScalar(k);
      lm.position.set(this.terrain.cx(Math.min(z, this.terrain.end)) + f.dx * D, this.terrain.base(Math.min(z, this.terrain.end)) - (f.drop ?? 40) * k, z);
    }
    if (this.track.group.userData.ufo) {
      const u = this.track.group.userData.ufo;
      u.rotation.y += dt;
      u.position.y += Math.sin(this.time * 2) * 0.02;
      u.position.z = Math.min(this.terrain.length, p.z + 60 + Math.sin(this.time * 0.3) * 30);
      u.position.x = this.terrain.cx(u.position.z) - 25 + Math.sin(this.time * 0.5) * 10;
    }
    this.replay.record(dt, this.time);
    this.audio.updateEngine(p.speed, p.phys.topSpeed, p.phys.input.throttle);
    this.audio.setListener(this.camera);
    // freeCam ({ pos, look, fov } in world space) parks the camera for screenshots and debugging
    if (this.freeCam) { this.camera.position.copy(this.freeCam.pos); this.camera.lookAt(this.freeCam.look); this.camera.fov = this.freeCam.fov || 55; this.camera.updateProjectionMatrix(); }
    else { this.rig.update(dt, p); this.clearSightLine(p); }
    if (this.env.carFill) {
      this.env.carFill.position.copy(this.camera.position).y += 1.2;
      this.env.carFill.target.position.copy(p.model.root.position);
    }
    this.app.hud.update(this, dt);
    this.lodT = (this.lodT || 0) - dt;
    if (this.lodT <= 0 && this.lods.length) { this.lodT = 0.25; updateLods(this.lods, this.camera.position, LOD_DIST[this.quality.name] || 80); }
    this.app.governor?.sample(dt);
  }

  drainEvents() {
    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const v1 = this.vehicleByCollider.get(h1), v2 = this.vehicleByCollider.get(h2);
      if (v1 && v2) {
        const a = v1.phys.body.linvel(), b = v2.phys.body.linvel();
        v1.onCollision({ cat: 'car' }, b);
        v2.onCollision({ cat: 'car' }, a);
        // whoever ran into the other turns out from behind it
        const [back, front] = v1.z < v2.z ? [v1, v2] : [v2, v1];
        if (front.z - back.z > front.phys.dims.len * 0.4) back.glance.pass({ u0: front.u - front.glance.half, u1: front.u + front.glance.half, z1: front.z + front.phys.dims.len / 2 });
        if (v1.isPlayer || v2.isPlayer) this.audio.honk(false, (v1.isPlayer ? v2 : v1).def.kind === 'moto');
        return;
      }
      const v = v1 || v2;
      if (!v) return;
      const other = v1 ? h2 : h1;
      const info = this.obstacles.byCollider.get(other);
      if (info) {
        v.onCollision(info);
        this.obstacles.onHit(info, v);
      }
    });
  }

  rules(dt) {
    const p = this.player;
    const L = this.terrain.length;
    for (const v of this.vehicles) {
      if (!v.finished && v.z >= L) {
        v.finished = true;
        v.finishTime = this.raceTime;
        if (v.isPlayer) this.finish();
      }
    }
    if (this.state !== 'racing' || p.finished) return;
    // the driver behind: patience drains when you crawl
    const kmh = p.speed * 3.6;
    const rate = kmh < 25 ? (25 - kmh) / 25 * 0.12 : -0.08;
    const inZone = this.obstacles.stopRequest(p) !== null;
    if (!inZone) this.patience = Math.max(0, Math.min(1, this.patience - rate * dt));
    if (this.patience < 0.5) {
      this.honkT = (this.honkT || 0) - dt;
      if (this.honkT <= 0) { this.audio.truckHorn(1.3 - this.patience); this.honkT = 0.5 + this.patience * 4; }
    }
    if (this.patience <= 0) {
      this.patience = 0.65;
      this.patienceHits++;
      p.phys.body.applyImpulse(new THREE.Vector3(0, 0.5, 4).applyQuaternion(p.quat()).multiplyScalar(p.def.mass), true);
      this.penalty(p, 'patience', 4, this.lang === 'en' ? 'The driver behind gave you a nudge! +4%' : 'O motorista deu aquela encostada! +4%');
      this.shake(1);
    }
    // truck visual tracks the player when patience is low
    const want = p.z - 9 - this.patience * 30;
    this.truckZ += (want - this.truckZ) * Math.min(1, dt * 1.5);
    this.truck.visible = this.patience < 0.85;
    const tx = this.terrain.xAt(p.u, this.truckZ);
    this.truck.position.set(tx, this.terrain.height(tx, this.truckZ), this.truckZ);
    this.truck.rotation.y = this.terrain.heading(this.truckZ);
    // time limit: after it, the tow-truck fee ticks
    if (this.raceTime > this.route.timeLimit) {
      this.overtimeAcc += dt;
      if (this.overtimeAcc >= 2) {
        this.overtimeAcc = 0;
        p.addDamage('overtime', 1, { msg: this.lang === 'en' ? 'Tow truck fee +1%' : 'Diária do guincho +1%' });
      }
      if (this.raceTime > this.route.timeLimit + 60) { p.towed = true; this.finish(); }
    }
    if (this.route.fogRoute) {
      this.gpsT = (this.gpsT || 0) - dt;
      if (this.gpsT <= 0) { this.gpsT = 7; this.app.hud.gps(this.lang === 'en' ? 'Recalculating...' : 'Recalculando...'); }
    }
  }

  finish() {
    if (this.state === 'finished' || this.state === 'results') return;
    this.state = 'finished';
    this.replay.flush();
    const p = this.player;
    if (!p.finished) { p.finished = true; p.finishTime = this.raceTime; }
    this.app.hud.countdown(p.towed ? (this.lang === 'en' ? 'TOWED' : 'GUINCHADO') : (this.lang === 'en' ? 'ARRIVED!' : 'CHEGOU!'));
    setTimeout(() => this.app.showResults(this.results()), 2500);
  }

  // The box truck model facing down the road, with two soft headlight glows (a sprite, not a lit box:
  // a box blooms into a hard white square at night).
  tailgater() {
    const g = this.obstacles.glbModel('boxtruck', { length: 9 });
    if (!g) return null;
    g.userData.glb.rotation.y = -Math.PI / 2; // the model is built along x, cab at +x
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const ctx = c.getContext('2d'), grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, '#fff'); grd.addColorStop(0.3, 'rgba(150,145,130,0.5)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 64);
    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), color: 0xfff1c8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: this.env?.night ? 1 : 0.35 });
    for (const x of [-0.85, 0.85]) { const s = new THREE.Sprite(mat); s.scale.setScalar(0.9); s.position.set(x, 1.0, 4.4); g.add(s); }
    return g;
  }

  // People standing between the chase camera and the player's car would fill the frame: hide them
  // while they are in the way (and only those this hid come back).
  clearSightLine(p) {
    const cam = this.camera.position, car = p.model.root.position;
    const seg = (this._seg ||= new THREE.Vector3()).subVectors(car, cam), len2 = seg.lengthSq();
    const tmp = (this._tmpP ||= new THREE.Vector3());
    for (const e of this.obstacles.entities) {
      const root = e.person?.c?.root || e.c?.root || (e.kind && e.mesh);
      if (!root || !root.parent || root.userData.culled) continue;
      root.getWorldPosition(tmp).y += 0.9;
      const k = THREE.MathUtils.clamp(tmp.clone().sub(cam).dot(seg) / len2, 0, 1);
      // in the way, or right under the camera, where it would fill a corner of the screen
      const blocking = (k > 0 && k < 0.92 && tmp.distanceTo(cam.clone().addScaledVector(seg, k)) < 1.3) || Math.hypot(tmp.x - cam.x, tmp.z - cam.z) < 2.2;
      if (blocking && root.visible) { root.visible = false; root.userData.sightHidden = true; }
      else if (!blocking && root.userData.sightHidden) { root.visible = true; root.userData.sightHidden = false; }
    }
  }

  results() {
    const L = this.terrain.length;
    const rows = this.vehicles.map(v => {
      let damage = v.damage, time = v.finishTime, estimated = false;
      if (!v.finished) {
        // project what's left of their journey from how it went so far (the player's own damage
        // stays what the header and the receipt show)
        const frac = Math.max(0.05, v.z / L);
        if (!v.isPlayer) damage = Math.min(100, v.damage / frac);
        time = this.raceTime / frac;
        estimated = true;
      }
      return { name: v.name, vehicle: v.def.name, damage, time, estimated, isPlayer: v.isPlayer, towed: v.towed };
    });
    rows.sort((a, b) => (a.towed - b.towed) || (a.damage - b.damage) || (a.time - b.time));
    const p = this.player;
    const items = [...p.invoice.values()];
    // damage no category claimed (scrapes, knocks) still gets a line, so the receipt adds up
    const rest = p.damage - items.reduce((a, i) => a + i.pct, 0);
    if (rest > 0.05) items.push({ cat: 'body', count: 1, pct: rest });
    const invoice = items.map(i => ({ ...i, cost: (i.pct / 100) * p.def.repairBase * 2 })).sort((a, b) => b.cost - a.cost);
    return { route: this.route, vehicle: p.def, rows, invoice, damage: p.damage, time: p.finishTime ?? this.raceTime, finished: !!p.finished, towed: !!p.towed, position: rows.findIndex(r => r.isPlayer) + 1, hasReplay: !!this.replay.clip };
  }

  updateDebris(dt) {
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      const t = d.body.translation(), r = d.body.rotation();
      d.mesh.position.set(t.x, t.y, t.z);
      d.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      if (d.life <= 0) {
        this.scene.remove(d.mesh);
        this.world.removeRigidBody(d.body);
        this.debris.splice(i, 1);
      }
    }
  }

  render(dt) {
    const speed = Math.abs(this.player?.speed || 0);
    this.obstacles?.cull(this.camera.position.z);
    this.nightLights?.update(dt, this.camera, this.vehicles, surfaceUniforms.uWet.value);
    this.grass?.update(dt, this.camera.getWorldPosition(this._camPos ||= new THREE.Vector3()));
    if (this.post?.enabled) this.post.render(dt, speed, this.env.night, this.env.flash);
    else this.app.renderer.render(this.scene, this.camera);
    // the engine is heard once the road has been seen
    if (this.state !== 'loading' && !this.engineOn && (this.drawn = (this.drawn || 0) + 1) > 2) { this.engineOn = true; this.audio.startEngine(this.player.def); }
  }

  // Replay mode: drive the models from the recorded clip with the orbit camera.
  startReplay() {
    if (!this.replay.clip) return false;
    this.state = 'replay';
    this.replayF = 0;
    this.rig.set(5);
    return true;
  }

  updateReplay(dt) {
    const c = this.replay.clip;
    const hitF = c.hitIndex;
    // slow motion around the impact
    const near = Math.abs(this.replayF - hitF) < 15;
    this.replayF += dt * Replay.HZ * (near ? 0.25 : 1);
    if (this.replayF >= c.frames.length - 1) this.replayF = 0;
    this.replay.apply(this.replayF);
    this.particles.update(dt);
    this.rig.update(dt, this.player, near ? 'orbit' : 'chase');
  }

  dispose() {
    this.audio.stopEngine();
    this.scene.traverse(o => {
      if (o.geometry) o.geometry.dispose();
    });
    this.envMap?.dispose();
    this.stormMap?.dispose();
    this.post?.composer?.dispose();
    this.world.free();
    this.eventQueue.free();
  }
}

function frame() { return new Promise(r => requestAnimationFrame(() => r())); }

function shuffle(a, rnd) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function bitrem() {
  const g = new THREE.Group();
  const cab = P.box(2.5, 2.8, 2.6, 0xd9342b); cab.position.set(0, 1.9, 1.6); g.add(cab);
  const glass = P.box(2.3, 0.9, 0.05, 0x1c2733); glass.position.set(0, 2.6, 2.92); g.add(glass);
  const grill = P.box(2.2, 0.8, 0.05, 0xcccccc, { metalness: 0.8, roughness: 0.3 }); grill.position.set(0, 1.0, 2.92); g.add(grill);
  for (const x of [-0.9, 0.9]) { const l = P.box(0.35, 0.2, 0.05, 0xfff6d5, { emissive: 0xfff2c0, emissiveIntensity: 0.9 }); l.position.set(x, 1.0, 2.95); g.add(l); }
  const trailer = P.box(2.6, 3.2, 11, 0xe9e4d8); trailer.position.set(0, 2.2, -5.4); g.add(trailer);
  for (const z of [1.6, -2.5, -8]) for (const x of [-1.15, 1.15]) { const w = P.cyl(0.55, 0.55, 0.4, 0x1a1a1a, 12); w.rotation.z = Math.PI / 2; w.position.set(x, 0.55, z); g.add(w); }
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.6 }));
  sign.position.set(0, 3.05, 2.93);
  g.add(sign);
  return g;
}
