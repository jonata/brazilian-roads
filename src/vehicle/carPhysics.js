// Rapier ray-cast vehicle with stat-driven tuning and per-wheel impact sensing.
// No three.js here so it can be exercised headless.

export const GROUP_GROUND = 0x0001;
export const GROUP_OBSTACLE = 0x0002;
export const GROUP_VEHICLE = 0x0004;
export const GROUP_DEBRIS = 0x0008;
export const groups = (member, filter) => (member << 16) | filter;

export function groundClearance(def) { return 0.07 + def.clearance * 0.026; }

export function vehicleDims(def) {
  if (def.kind === 'moto') {
    return { len: 2.0, wid: 0.55, hgt: 0.55, track: 0.32, wheelbase: 1.35, radius: 0.32, wheelW: 0.12 };
  }
  const d = { len: 3.7, wid: 1.62, hgt: 0.62, track: 0.7, wheelbase: 2.36, radius: 0.3, wheelW: 0.2 };
  if (def.shape === 'van') Object.assign(d, { len: 4.2, wid: 1.72, hgt: 0.8, wheelbase: 2.4, radius: 0.32 });
  if (def.shape === 'pickup') Object.assign(d, { len: 5.1, wid: 1.82, hgt: 0.7, track: 0.8, wheelbase: 3.0, radius: 0.38, wheelW: 0.26 });
  if (def.shape === 'beetle') Object.assign(d, { len: 3.9, wid: 1.55, wheelbase: 2.4 });
  if (def.shape === 'sedan') Object.assign(d, { len: 4.3, wheelbase: 2.55 });
  if (def.small) Object.assign(d, { len: 3.6, wheelbase: 2.3 });
  return d;
}

export class CarPhysics {
  constructor(world, R, def, pos, heading = 0) {
    this.world = world;
    this.R = R;
    this.def = def;
    const d = (this.dims = vehicleDims(def));
    const isMoto = def.kind === 'moto';

    // Ground clearance: distance from the chassis bottom to flat ground at rest.
    this.clearance = groundClearance(def);
    this.restLength = 0.28;
    this.maxTravel = 0.07 + def.suspension * 0.024;
    // Chassis origin sits at body center. Wheel hard points sit at the chassis bottom.
    const halfH = d.hgt / 2;
    const restCompression = 0.06;
    // ground → wheel center = radius; wheel center → hardpoint = rest - compression
    this.rideHeight = d.radius + this.restLength - restCompression; // hardpoint above ground
    this.hardY = -halfH + (this.rideHeight - this.clearance) * 0; // hardpoints on chassis bottom plane
    // place chassis so its bottom is `clearance` above ground: shift hardpoints up into the body
    this.hardY = -halfH + (this.rideHeight - this.clearance);

    const q = { x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) };
    const bodyDesc = R.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y + halfH + this.clearance + 0.05, pos.z)
      .setRotation(q)
      .setLinearDamping(0.05)
      .setAngularDamping(isMoto ? 2.5 : 0.6)
      .setCanSleep(false)
      .setCcdEnabled(true);
    this.body = world.createRigidBody(bodyDesc);
    const m = def.mass;
    const ix = (m / 12) * (d.hgt ** 2 + d.len ** 2);
    const iy = (m / 12) * (d.wid ** 2 + d.len ** 2);
    const iz = (m / 12) * (d.wid ** 2 + d.hgt ** 2);
    const colDesc = R.ColliderDesc.cuboid(d.wid / 2, halfH, d.len / 2)
      .setMassProperties(m, { x: 0, y: -halfH * 0.6, z: 0 }, { x: ix, y: iy * (isMoto ? 1 : 1), z: iz * (isMoto ? 3 : 1) }, { x: 0, y: 0, z: 0, w: 1 })
      .setFriction(0.4)
      .setRestitution(0.1)
      .setCollisionGroups(groups(GROUP_VEHICLE, 0xffff))
      .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
    this.collider = world.createCollider(colDesc, this.body);

    const vc = (this.vc = world.createVehicleController(this.body));
    vc.indexUpAxis = 1;
    vc.setIndexForwardAxis = 2;
    const hx = isMoto ? d.track / 2 : d.wid / 2 - d.wheelW / 2 - 0.02;
    const hz = d.wheelbase / 2;
    this.wheelPos = [
      { x: hx, y: this.hardY, z: hz }, { x: -hx, y: this.hardY, z: hz },
      { x: hx, y: this.hardY, z: -hz }, { x: -hx, y: this.hardY, z: -hz },
    ];
    this.stiffness = 22 + def.suspension * 3.2;
    for (let i = 0; i < 4; i++) {
      vc.addWheel(this.wheelPos[i], { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, this.restLength, d.radius);
      vc.setWheelSuspensionStiffness(i, this.stiffness);
      vc.setWheelSuspensionCompression(i, 2.2 + def.suspension * 0.25);
      vc.setWheelSuspensionRelaxation(i, 2.8 + def.suspension * 0.3);
      vc.setWheelMaxSuspensionTravel(i, this.maxTravel);
      vc.setWheelMaxSuspensionForce(i, m * 60);
      vc.setWheelFrictionSlip(i, 1.4 + def.handling * 0.22);
      vc.setWheelSideFrictionStiffness(i, isMoto ? 1.4 : 1.0);
    }
    this.topSpeed = 17 + def.speed * 3.1;
    this.engineForce = m * (3 + def.speed * 0.45);
    this.brakeForce = m * 0.045;
    this.maxSteer = (isMoto ? 0.5 : 0.42) + def.handling * 0.02;
    this.steer = 0;
    this.prevLen = [this.restLength, this.restLength, this.restLength, this.restLength];
    this.wheelHits = [];
    this.groundFilter = groups(GROUP_GROUND, GROUP_GROUND);
    this.surfaceGrip = 1;
    this.flat = [false, false, false, false];
    this.prevVel = { x: 0, y: 0, z: 0 };
    this.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
  }

  get speed() { return this.vc.currentVehicleSpeed(); }

  position() { return this.body.translation(); }

  setFlat(i) {
    if (this.flat[i]) return;
    this.flat[i] = true;
    this.vc.setWheelRadius(i, this.dims.radius * 0.78);
    this.vc.setWheelFrictionSlip(i, 0.9);
  }

  // Inputs in [-1, 1] / [0, 1]. Returns wheel impacts measured during this step.
  step(dt) {
    const { throttle, brake, steer, handbrake } = this.input;
    const vc = this.vc;
    const v = this.speed;
    const speedFactor = 1 / (1 + Math.abs(v) * 0.045);
    const target = steer * this.maxSteer * speedFactor;
    const rate = 2.6 * dt;
    this.steer += Math.max(-rate, Math.min(rate, target - this.steer));
    // flat front tire pulls to its side
    const pull = (this.flat[0] ? -0.05 : 0) + (this.flat[1] ? 0.05 : 0);
    vc.setWheelSteering(0, -(this.steer + pull));
    vc.setWheelSteering(1, -(this.steer + pull));

    let engine = 0, brk = 0;
    if (this.input.hold) brk = this.brakeForce * 2;
    else if (throttle > 0) engine = throttle * this.engineForce * Math.max(0, 1 - (v / (this.topSpeed * this.surfaceGrip * (0.4 + 0.6 * throttle))) ** 3);
    if (brake > 0 && !this.input.hold) {
      if (v > 0.8) brk = brake * this.brakeForce;
      else engine = -brake * this.engineForce * 0.5 * (v > -7 ? 1 : 0);
    }
    if (throttle === 0 && brake === 0 && !this.input.hold) brk = this.brakeForce * 0.06; // engine braking
    // the engine force is applied per wheel, split across the driven axle
    const drive = this.def.kind === 'moto' ? [2, 3] : [0, 1, 2, 3];
    for (let i = 0; i < 4; i++) {
      vc.setWheelEngineForce(i, drive.includes(i) ? engine / drive.length: 0);
      vc.setWheelBrake(i, brk + (i >= 2 ? handbrake * this.brakeForce * 1.5 : 0));
    }
    this.clampVelocity();
    const lv = this.body.linvel();
    this.prevVel = { x: lv.x, y: lv.y, z: lv.z };
    vc.updateVehicle(dt, this.R.QueryFilterFlags.EXCLUDE_SENSORS, this.groundFilter);
    if (this.def.kind === 'moto') this.keepUpright(dt, 40);
    else this.keepUpright(dt, 2.5);

    // Impact sensing: how fast each spring was compressed, and whether it bottomed out.
    const hits = [];
    const minLen = this.restLength - this.maxTravel;
    for (let i = 0; i < 4; i++) {
      const len = vc.wheelSuspensionLength(i) ?? this.restLength;
      const contact = vc.wheelIsInContact(i);
      const compVel = (this.prevLen[i] - len) / dt;
      if (contact && compVel > 1.2) {
        hits.push({ wheel: i, compVel, bottomed: len <= minLen + 0.005 });
      }
      this.prevLen[i] = contact ? len : this.restLength;
    }
    return hits;
  }

  // Safety net against solver blow-ups (deep overlaps get resolved with whatever velocity it
  // takes): no car may go much faster than its top speed, jump faster than a ramp would launch
  // it, or spin like a top.
  clampVelocity() {
    const lv = this.body.linvel(), av = this.body.angvel();
    const maxH = this.topSpeed * 1.3, h = Math.hypot(lv.x, lv.z);
    const k = h > maxH ? maxH / h : 1;
    const vy = Math.min(lv.y, 7);
    if (k < 1 || vy !== lv.y) this.body.setLinvel({ x: lv.x * k, y: vy, z: lv.z * k }, true);
    const a = Math.hypot(av.x, av.y, av.z), maxA = 7;
    if (a > maxA) this.body.setAngvel({ x: av.x * maxA / a, y: av.y * maxA / a, z: av.z * maxA / a }, true);
  }

  // Gentle self-righting so cars recover from wild bounces; strong for motorcycles.
  keepUpright(dt, k) {
    const r = this.body.rotation();
    // local up in world coords
    const ux = 2 * (r.x * r.y - r.w * r.z);
    const uy = 1 - 2 * (r.x * r.x + r.z * r.z);
    const uz = 2 * (r.y * r.z + r.w * r.x);
    if (uy > 0.98 && k < 10) return;
    // torque axis = up × worldUp = (-uz, 0, ux)... (u × Y) = (u.y*0 - u.z*1, u.z*0 - u.x*0, u.x*1 - u.y*0)
    const m = this.def.mass;
    const av = this.body.angvel();
    const tx = (-uz * k - av.x * k * 0.15) * m * dt;
    const tz = (ux * k - av.z * k * 0.15) * m * dt;
    this.body.applyTorqueImpulse({ x: tx, y: 0, z: tz }, true);
    if (uy < 0.1) {
      // upside down: flip helper
      this.body.applyImpulse({ x: 0, y: m * 2 * dt * 60 * 0.02, z: 0 }, true);
    }
  }

  // Extra drag (mud, water). k is a fraction of velocity removed per second.
  applyDrag(k, dt) {
    const lv = this.body.linvel();
    const f = Math.min(1, k * dt);
    this.body.applyImpulse({ x: -lv.x * f * this.def.mass, y: 0, z: -lv.z * f * this.def.mass }, true);
  }

  reset(pos, heading) {
    this.body.setTranslation({ x: pos.x, y: pos.y + this.dims.hgt / 2 + this.clearance + 0.4, z: pos.z }, true);
    this.body.setRotation({ x: 0, y: Math.sin(heading / 2), z: 0, w: Math.cos(heading / 2) }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  dispose() {
    this.world.removeVehicleController(this.vc);
    this.world.removeRigidBody(this.body);
  }
}
