// 3D turntable behind the menus: shows the selected vehicle on a rotating platform.
import * as THREE from 'three';
import { CarModel } from '../vehicle/carModel.js';
import { loadVehicleGLB, loadDrivers } from '../assets.js';
import { roadTexture } from '../gfx/textures.js';
import { photoSet } from '../gfx/surfaces.js';
import keyart from './img/keyart.webp';

// The menu key art, blurred and darkened, behind the turntable: the showroom sits in the game's
// world instead of a void (the left side stays darkest for the menu column).
function backdrop(scene) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = 1024; c.height = Math.round(1024 * img.height / img.width);
    const ctx = c.getContext('2d');
    ctx.filter = 'blur(7px) brightness(0.62) saturate(1.1)';
    ctx.drawImage(img, -20, -20, c.width + 40, c.height + 40);
    ctx.filter = 'none';
    const g = ctx.createLinearGradient(0, 0, c.width, 0);
    g.addColorStop(0, 'rgba(6,30,18,0.85)'); g.addColorStop(0.45, 'rgba(6,30,18,0.35)'); g.addColorStop(1, 'rgba(6,30,18,0.1)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    scene.background = t;
  };
  img.src = keyart;
}

export class Showroom {
  constructor(renderer) {
    this.renderer = renderer;
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x0d2418);
    scene.fog = new THREE.Fog(0x0d2418, 14, 34);
    backdrop(scene);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
    this.camera.position.set(5.2, 2.2, 6.4);
    scene.add(new THREE.HemisphereLight(0xbcd7ff, 0x3a2a1a, 1.0));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(4, 8, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xffb36b, 1.4);
    rim.position.set(-6, 3, -6);
    scene.add(rim);
    const asphalt = photoSet('asphalt');
    const discMat = new THREE.MeshStandardMaterial({ map: roadTexture(), normalMap: asphalt.normal, roughnessMap: asphalt.rough, roughness: 1 });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.8, 0.2, 48), discMat);
    disc.position.y = -0.1;
    disc.receiveShadow = true;
    this.platform = new THREE.Group();
    this.platform.add(disc);
    scene.add(this.platform);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(3.75, 0.04, 8, 64), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0xffd23f, emissiveIntensity: 1.5 }));
    ring.rotation.x = Math.PI / 2;
    scene.add(ring);
    this.t = 0;
    this.token = 0;
  }

  async show(def) {
    const token = ++this.token;
    if (this.model) { this.platform.remove(this.model.root); this.model = null; }
    const m = new CarModel(def, { driver: def.kind === 'moto', rand: () => 0.4 });
    const [glb, drivers] = await Promise.all([loadVehicleGLB(def.id, this.renderer), loadDrivers(this.renderer)]);
    if (token !== this.token) return;
    if (glb) { m.useGLB(glb); m.seatDriver(drivers); }
    const d = m.d;
    m.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const y = d.radius + 0.3 - 0.06 - (-d.hgt / 2 + (d.radius + 0.22 - (0.07 + def.clearance * 0.026)));
    m.root.position.y = Math.max(0.5, y);
    const hp = -d.hgt / 2 + (d.radius + 0.22 - (0.07 + def.clearance * 0.026));
    m.wheels.forEach((w, i) => {
      const x = def.kind === 'moto' ? 0 : (i % 2 ? -1 : 1) * (d.wid / 2 - d.wheelW / 2 - 0.02);
      w.position.set(x, hp - 0.22, (i < 2 ? 1 : -1) * d.wheelbase / 2);
      m.body.add(w);
    });
    m.root.position.y = -(hp - 0.22) + d.radius;
    this.platform.add(m.root);
    this.model = m;
    const L = d.len;
    this.camera.position.set(L * 1.25, 1.6 + L * 0.15, L * 1.6);
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    // menus sit on the left on wide screens: push the car into the right half
    if (w > 820) this.camera.setViewOffset(w, h, -w * 0.2, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  render(dt) {
    this.t += dt;
    this.platform.rotation.y = this.t * 0.45;
    this.camera.lookAt(0, 0.7, 0);
    this.renderer.render(this.scene, this.camera);
  }
}
