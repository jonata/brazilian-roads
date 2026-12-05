// Keyboard, gamepad, on-screen touch controls and optional tilt steering, merged into one state.
export class Input {
  constructor() {
    this.keys = new Set();
    this.state = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };
    this.touch = { left: 0, right: 0, gas: 0, brake: 0, steerX: null };
    this.tilt = { enabled: false, gamma: 0 };
    this.handlers = {};
    this.prevPad = {};
    this.smoothSteer = 0;
    window.addEventListener('keydown', e => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.emit('key', e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  on(evt, fn) { (this.handlers[evt] ||= []).push(fn); }
  emit(evt, arg) { (this.handlers[evt] || []).forEach(f => f(arg)); }

  async enableTilt(on) {
    this.tilt.enabled = on;
    if (!on) return true;
    try {
      if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') { this.tilt.enabled = false; return false; }
      }
    } catch { this.tilt.enabled = false; return false; }
    if (!this.tiltBound) {
      this.tiltBound = true;
      window.addEventListener('deviceorientation', e => {
        // landscape: beta tilts left/right
        const landscape = Math.abs(window.orientation || screen.orientation?.angle || 0) === 90;
        const sign = (screen.orientation?.angle || window.orientation || 0) === -90 || (screen.orientation?.angle === 270) ? -1 : 1;
        this.tilt.gamma = landscape ? (e.beta || 0) * sign : (e.gamma || 0);
      });
    }
    return true;
  }

  // Bind the on-screen controls (elements created by the HUD).
  bindTouch(el) {
    const zones = el.querySelectorAll('[data-touch]');
    zones.forEach(z => {
      const key = z.dataset.touch;
      const set = v => { this.touch[key] = v; z.classList.toggle('active', !!v); };
      z.addEventListener('pointerdown', e => { e.preventDefault(); z.setPointerCapture(e.pointerId); set(1); });
      z.addEventListener('pointerup', () => set(0));
      z.addEventListener('pointercancel', () => set(0));
      z.addEventListener('lostpointercapture', () => set(0));
    });
    el.querySelectorAll('[data-action]').forEach(b => b.addEventListener('pointerdown', e => { e.preventDefault(); this.emit('action', b.dataset.action); }));
  }

  poll(dt) {
    const k = this.keys;
    let throttle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0;
    let brake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0;
    let steer = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let handbrake = k.has('Space') ? 1 : 0;
    // keyboard steering ramps so tapping makes small corrections
    const kbTarget = steer;
    this.smoothSteer += Math.max(-dt * 4, Math.min(dt * 4, kbTarget - this.smoothSteer));
    if (kbTarget === 0 && Math.abs(this.smoothSteer) < 0.05) this.smoothSteer = 0;
    steer = this.smoothSteer;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p) continue;
      const ax = p.axes[0] || 0;
      if (Math.abs(ax) > 0.12) steer = ax;
      const rt = p.buttons[7]?.value || 0, lt = p.buttons[6]?.value || 0;
      if (rt > 0.05 || p.buttons[0]?.pressed) throttle = Math.max(throttle, rt || 1);
      if (lt > 0.05 || p.buttons[1]?.pressed && false) brake = Math.max(brake, lt);
      if (p.buttons[2]?.pressed) handbrake = 1;
      const edge = (i, name) => { const pr = !!p.buttons[i]?.pressed; if (pr && !this.prevPad[i]) this.emit('action', name); this.prevPad[i] = pr; };
      edge(3, 'camera'); edge(9, 'pause'); edge(5, 'horn'); edge(4, 'radio');
      break;
    }

    const t = this.touch;
    if (t.gas) throttle = 1;
    if (t.brake) brake = 1;
    if (t.left || t.right) steer = (t.right ? 1 : 0) - (t.left ? 1 : 0);
    if (this.tilt.enabled) {
      const g = Math.max(-30, Math.min(30, this.tilt.gamma));
      if (Math.abs(g) > 2) steer = g / 30;
    }
    Object.assign(this.state, { throttle, brake, steer, handbrake });
    return this.state;
  }
}
