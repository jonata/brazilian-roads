// 3D turntable behind the menus: shows the selected vehicle on a rotating platform.
import * as THREE from 'three';
import { CarModel } from '../vehicle/carModel.js';
import { loadVehicleGLB } from '../assets.js';
import { roadTexture } from '../gfx/textures.js';

export class Showroom {
  constructor(renderer) {
    this.renderer = renderer;
    const scene = (this.scene = new THREE.Scene());
    scene.background = new THREE.Color(0x15202e);
    scene.fog = new THREE.Fog(0x15202e, 12, 30);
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
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.8, 0.2, 48), new THREE.MeshStandardMaterial({ map: roadTexture(), roughness: 0.9 }));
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
    const glb = await loadVehicleGLB(def.id, this.renderer);
    if (token !== this.token) return;
    if (glb) m.useGLB(glb);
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
