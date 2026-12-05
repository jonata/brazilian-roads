// Ring-buffer recorder of every vehicle transform; keeps a clip around the worst player hit.
const HZ = 30, SECONDS = 10, PRE = 3, POST = 2;

export class Replay {
  constructor(vehicles) {
    this.vehicles = vehicles;
    this.n = vehicles.length;
    this.frames = HZ * SECONDS;
    this.buf = new Float32Array(this.frames * this.n * 7);
    this.times = new Float32Array(this.frames);
    this.head = 0;
    this.count = 0;
    this.acc = 0;
    this.pending = null;
    this.clip = null;
  }

  record(dt, time) {
    this.acc += dt;
    if (this.acc < 1 / HZ) return;
    this.acc = 0;
    const base = this.head * this.n * 7;
    this.vehicles.forEach((v, i) => {
      const p = v.phys.body.translation(), r = v.phys.body.rotation();
      this.buf.set([p.x, p.y, p.z, r.x, r.y, r.z, r.w], base + i * 7);
    });
    this.times[this.head] = time;
    this.head = (this.head + 1) % this.frames;
    this.count = Math.min(this.frames, this.count + 1);
    if (this.pending !== null && time >= this.pending + POST) { this.capture(this.pending); this.pending = null; }
  }

  markWorst(time) { this.pending = time; }

  flush() { if (this.pending !== null) { this.capture(this.pending); this.pending = null; } }

  capture(hitTime) {
    const out = [];
    let hitIndex = 0;
    for (let k = 0; k < this.count; k++) {
      const idx = (this.head - this.count + k + this.frames) % this.frames;
      const t = this.times[idx];
      if (t >= hitTime - PRE && t <= hitTime + POST) {
        if (t <= hitTime) hitIndex = out.length;
        out.push(this.buf.slice(idx * this.n * 7, (idx + 1) * this.n * 7));
      }
    }
    if (out.length > 5) this.clip = { frames: out, hitIndex };
  }

  // Apply frame f (fractional) to the vehicle models.
  apply(f) {
    const c = this.clip;
    const i = Math.min(c.frames.length - 1, Math.floor(f));
    const fr = c.frames[i];
    this.vehicles.forEach((v, k) => {
      const o = k * 7;
      v.model.root.position.set(fr[o], fr[o + 1], fr[o + 2]);
      v.model.root.quaternion.set(fr[o + 3], fr[o + 4], fr[o + 5], fr[o + 6]);
    });
  }

  get length() { return this.clip ? this.clip.frames.length / HZ : 0; }
  static get HZ() { return HZ; }
}
