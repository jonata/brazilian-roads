// Camera rig: chase, far chase, hood, cockpit, front "reaction" cam and cinematic orbit.
import * as THREE from 'three';

export const CAM_MODES = ['chase', 'far', 'hood', 'cockpit', 'reaction', 'orbit'];

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.shakeAmt = 0;
    this.orbitA = 0;
    this.first = true;
  }

  // `skip` names modes the current car can't offer (an imported model's cockpit)
  next(skip = []) {
    do this.mode = (this.mode + 1) % CAM_MODES.length; while (skip.includes(CAM_MODES[this.mode]));
    this.first = true;
    return this.mode;
  }
  set(i) { this.mode = i; this.first = true; }
  shake(a) { this.shakeAmt = Math.min(1.2, this.shakeAmt + a); }

  update(dt, vehicle, override = null) {
    const cam = this.camera;
    let mode = override || CAM_MODES[this.mode];
    // imported cars have no lit interior to sit in: their cockpit view is the hood view
    if (mode === 'cockpit' && vehicle.model.glb) mode = 'hood';
    const root = vehicle.model.root;
    const q = root.quaternion;
    const p = root.position;
    // yaw-only frame for stable chase cams
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const d = vehicle.phys.dims;
    const speed = Math.abs(vehicle.speed);
    let desired = new THREE.Vector3(), target = new THREE.Vector3(), lerp = 1, fov = 62;
    const m = vehicle.model;
    switch (mode) {
      case 'chase':
        desired.copy(p).addScaledVector(fwd, -(d.len * 0.9 + 4.2 + speed * 0.04)).add(new THREE.Vector3(0, 2.1, 0));
        target.copy(p).addScaledVector(fwd, 4).add(new THREE.Vector3(0, 0.9, 0));
        lerp = 1 - Math.exp(-dt * 8); fov = 62 + speed * 0.35;
        break;
      case 'far':
        desired.copy(p).addScaledVector(fwd, -(d.len + 10)).add(new THREE.Vector3(0, 4.6, 0));
        target.copy(p).addScaledVector(fwd, 6).add(new THREE.Vector3(0, 0.5, 0));
        lerp = 1 - Math.exp(-dt * 5); fov = 58 + speed * 0.25;
        break;
      case 'hood':
        desired.copy(m.hood).applyQuaternion(q).add(p);
        target.copy(desired).add(new THREE.Vector3(0, 0, 10).applyQuaternion(q));
        fov = 70;
        break;
      case 'cockpit':
        desired.copy(m.cockpit).applyQuaternion(q).add(p);
        target.copy(desired).add(new THREE.Vector3(0, -0.15, 10).applyQuaternion(q));
        fov = 72;
        break;
      case 'reaction':
        // looking back at the driver's face through the windshield
        desired.copy(p).addScaledVector(fwd, d.len * 0.5 + 3).add(new THREE.Vector3(0, 1.2, 0)).addScaledVector(right, 0.3);
        target.copy(m.cockpit).applyQuaternion(q).add(p);
        lerp = 1 - Math.exp(-dt * 12); fov = 50;
        break;
      case 'orbit':
      default:
        this.orbitA += dt * 0.35;
        desired.copy(p).add(new THREE.Vector3(Math.cos(this.orbitA) * 9, 3 + Math.sin(this.orbitA * 0.7) * 1.5, Math.sin(this.orbitA) * 9));
        target.copy(p).add(new THREE.Vector3(0, 0.6, 0));
        lerp = 1 - Math.exp(-dt * 3); fov = 50;
    }
    if (this.first || this.pos.distanceTo(desired) > 40) { lerp = 1; this.first = false; this.look.copy(target); }
    this.pos.lerp(desired, lerp);
    this.look.lerp(target, Math.min(1, lerp * 1.5));
    // never below the ground (hills, the orbit cam swinging low, a car parked in a dip)
    if (this.ground && mode !== 'hood' && mode !== 'cockpit') this.pos.y = Math.max(this.pos.y, this.ground(this.pos.x, this.pos.z) + 0.6);
    cam.position.copy(this.pos);
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * (mode === 'cockpit' || mode === 'hood' ? 0.09 : 0.18);
      cam.position.add(new THREE.Vector3((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s));
      this.shakeAmt *= Math.exp(-dt * 6);
    }
    if (mode === 'hood' || mode === 'cockpit') {
      cam.up.set(0, 1, 0).applyQuaternion(q);
    } else cam.up.set(0, 1, 0);
    // roof accessories (the Uno's ladder) would hang in front of an in-car camera
    const rack = m.body.children.find(o => o.userData.keepWithGLB);
    if (rack) rack.visible = mode !== 'hood' && mode !== 'cockpit';
    cam.lookAt(this.look);
    cam.fov += (Math.min(fov, 88) - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
  }
}
