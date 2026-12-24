// Gravity on a flat cloth (x, z). No rendering here, so it can be tested in Node.
// m: mass, r: radius, A: how deep the cloth dents, s: how wide the dent is.
export const KINDS = {
  sun: { m: 1000, r: 2.3, A: 6.4, s: 4.6 },
  yarn: { m: 6, r: 1.25, A: 2.1, s: 2.2 },
  ruffle: { m: 28, r: 1.6, A: 2.8, s: 2.9 },
  button: { m: 0.6, r: 0.72, A: 0.7, s: 1.2 },
  pin: { m: 0.3, r: 0.46, A: 0.3, s: 0.9 },
  cotton: { m: -420, r: 2.0, A: -3.4, s: 4.2, fixed: true },
  eyelet: { m: 3000, r: 2.3, A: 12, s: 5 },
};
export const MAX_BODIES = 36;
export const MAX_RIPPLES = 10;
export const MAX_BEADS = 2400;
export const COLLAPSE = 4500; // a sun heavier than this tears the cloth and becomes an eyelet
const EPS2 = 0.09;
const REACH = 130; // anything farther than this from center stage is removed
export const STAGE = 62; // a ball farther than this has left the stage

export class World {
  constructor() {
    this.bodies = [];
    this.ripples = [];
    this.events = [];
    this.time = 0;
    this.nextId = 1;
    this.cx = 0; this.cz = 0; // center stage: what the camera looks at
    // beads: weightless specks that feel gravity but do not cause it
    this.bead = new Float32Array(MAX_BEADS * 4); // x, z, vx, vz
    this.hop = new Float32Array(MAX_BEADS * 2); // height above the cloth, upward speed
    this.alive = new Uint8Array(MAX_BEADS);
    this.beadHead = 0;
  }

  add(kind, x, z, { vx = 0, vz = 0, grow = 1, thread = 0, ...rest } = {}) {
    if (this.bodies.length >= MAX_BODIES) return null;
    const b = { id: this.nextId++, kind, x, z, vx, vz, m: KINDS[kind].m * grow, thread: [thread, thread, thread], held: false, ...rest };
    this.fit(b);
    this.bodies.push(b);
    return b;
  }

  fit(b) {
    const k = KINDS[b.kind], g = Math.cbrt(b.m / k.m);
    b.r = k.r * g; b.A = k.A * g; b.s = k.s * g;
  }

  remove(b) { this.bodies = this.bodies.filter((o) => o !== b); }

  ripple(x, z, amp) {
    if (this.ripples.length >= MAX_RIPPLES) this.ripples.shift();
    this.ripples.push({ x, z, amp, t: 0 });
  }

  addBead(x, z, vx, vz, up = 0) {
    const i = this.beadHead;
    this.beadHead = (i + 1) % MAX_BEADS;
    this.bead.set([x, z, vx, vz], i * 4);
    this.hop[i * 2] = 0.05; this.hop[i * 2 + 1] = up;
    this.alive[i] = 1;
    return i;
  }

  // Cloth height. `show` lets a dent spring in with its body. shaders.js has the same formula: change both together.
  height(x, z) {
    let h = 0;
    for (const b of this.bodies) {
      const dx = x - b.x, dz = z - b.z;
      h -= b.A * (b.show ?? 1) / (1 + (dx * dx + dz * dz) / (b.s * b.s));
    }
    for (const q of this.ripples) {
      const d = Math.hypot(x - q.x, z - q.z), u = d - 17 * q.t;
      h += q.amp * Math.exp(-1.25 * q.t - u * u / 6) * Math.cos(1.5 * u) / (1 + 0.04 * d);
    }
    return h;
  }

  accel(x, z, skip, out) {
    let ax = 0, az = 0;
    for (const o of this.bodies) {
      if (o === skip) continue;
      const dx = o.x - x, dz = o.z - z, d2 = dx * dx + dz * dz + EPS2;
      const f = o.m / (d2 * Math.sqrt(d2));
      ax += dx * f; az += dz * f;
    }
    out[0] = ax; out[1] = az;
  }

  // The body whose pull is strongest at a point, ignoring anything much lighter than `m`.
  host(x, z, m = 0, skip = null) {
    let best = null, pull = 0;
    for (const o of this.bodies) {
      if (o === skip || o.m <= 0 || o.m < m * 0.5) continue;
      const p = o.m / ((o.x - x) ** 2 + (o.z - z) ** 2 + EPS2);
      if (p > pull) { pull = p; best = o; }
    }
    return best;
  }

  // Which way most things already turn, so new orbits join the flow.
  flow(host, skip) {
    let l = 0;
    for (const b of this.bodies) if (b !== host && b !== skip && b.m > 0 && b.m < host.m && !b.held) l += Math.sign((b.x - host.x) * (b.vz - host.vz) - (b.z - host.z) * (b.vx - host.vx));
    return l < 0 ? -1 : 1;
  }

  // Velocity for a round orbit here. With `body`, its host recoils so momentum is conserved.
  orbit(x, z, body = null) {
    const m = body ? Math.max(body.m, 0) : 0, h = this.host(x, z, m, body);
    if (!h) return [0, 0];
    const dx = x - h.x, dz = z - h.z, d2 = dx * dx + dz * dz;
    // Moons run backward around a planet that itself circles something: those orbits last far longer.
    const hh = this.host(h.x, h.z, h.m * 6, h);
    const way = hh ? -Math.sign((h.x - hh.x) * (h.vz - hh.vz) - (h.z - hh.z) * (h.vx - hh.vx)) || 1 : this.flow(h, body);
    const v = way * Math.sqrt((h.m + m) / Math.pow(d2 + EPS2, 1.5)); // turn rate
    const share = m / (h.m + m), rx = -dz * v, rz = dx * v, hx = h.vx, hz = h.vz;
    if (body && !h.held) { h.vx -= rx * share; h.vz -= rz * share; }
    return [hx + rx * (1 - share), hz + rz * (1 - share)];
  }

  // Center stage drifts along with a slow system, but not fast enough to chase a runaway.
  follow(dt, sim) {
    let m = 0, x = 0, z = 0;
    for (const b of this.bodies) if (b.m > 0 && !b.held && this.onStage(b)) { m += b.m; x += b.x * b.m; z += b.z * b.m; }
    if (!m) return;
    const dx = x / m - this.cx, dz = z / m - this.cz, k = Math.min(1 - Math.exp(-0.9 * dt), 4 * sim / (Math.hypot(dx, dz) || 1));
    this.cx += dx * k; this.cz += dz * k;
  }

  onStage(b) { return Math.hypot(b.x - this.cx, b.z - this.cz) < STAGE; }

  // True once every ball has flown off. Cotton does not count: it never moves by itself.
  strayed() {
    const balls = this.bodies.filter((b) => b.m > 0);
    return balls.length > 0 && !balls.some((b) => b.held || this.onStage(b));
  }

  step(dt) {
    const a = [0, 0], list = this.bodies;
    this.time += dt;
    for (const q of this.ripples) q.t += dt;
    this.ripples = this.ripples.filter((q) => q.t < 5);
    // leapfrog: kick, drift, kick
    for (let half = 0; half < 2; half++) {
      for (const b of list) {
        if (b.held || KINDS[b.kind].fixed) continue;
        this.accel(b.x, b.z, b, a);
        b.vx += a[0] * dt / 2; b.vz += a[1] * dt / 2;
      }
      if (half) break;
      for (const b of list) {
        if (b.held || KINDS[b.kind].fixed) continue;
        b.x += b.vx * dt; b.z += b.vz * dt;
      }
    }
    this.collide();
    this.stepBeads(dt);
    this.laps();
  }

  collide() {
    const gone = new Set(), list = this.bodies;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      let a = list[i], b = list[j];
      if (gone.has(a) || gone.has(b) || a.held || b.held) continue;
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > (a.r + b.r) * 0.85) continue;
      if (a.m < 0 || b.m < 0) {
        if (a.m < 0 && b.m < 0) continue;
        const c = a.m < 0 ? a : b, o = c === a ? b : a; // cotton is a cushion
        const nx = (o.x - c.x) / (d || 1), nz = (o.z - c.z) / (d || 1), vn = o.vx * nx + o.vz * nz;
        if (vn < 0) {
          o.vx -= 1.9 * vn * nx; o.vz -= 1.9 * vn * nz;
          this.events.push({ type: 'bounce', body: c, other: o, power: -vn });
        }
        const out = (a.r + b.r) * 0.85;
        o.x = c.x + nx * out; o.z = c.z + nz * out;
        continue;
      }
      if (b.kind === 'eyelet' ? a.kind !== 'eyelet' || b.m > a.m : a.kind !== 'eyelet' && b.m > a.m) [a, b] = [b, a];
      const m = a.m + b.m, speed = Math.hypot(b.vx - a.vx, b.vz - a.vz);
      const hit = { x: b.x, z: b.z, vx: b.vx, vz: b.vz };
      if (!a.held) {
        a.x += (b.x - a.x) * b.m / m; a.z += (b.z - a.z) * b.m / m;
        a.vx = (a.vx * a.m + b.vx * b.m) / m; a.vz = (a.vz * a.m + b.vz * b.m) / m;
      }
      a.m = m;
      a.thread = [a.thread[0], b.thread[0], a.thread[1]]; // it winds the other's thread into its own
      this.fit(a);
      gone.add(b);
      this.events.push({ type: a.kind === 'eyelet' ? 'swallow' : 'merge', body: a, other: b, hit, speed });
      if (a.kind === 'sun' && a.m > COLLAPSE) {
        a.kind = 'eyelet'; this.fit(a);
        this.events.push({ type: 'collapse', body: a });
      }
    }
    for (const b of list) if (Math.hypot(b.x - this.cx, b.z - this.cz) > REACH && !b.held) { gone.add(b); this.events.push({ type: 'lost', other: b }); }
    if (gone.size) this.bodies = list.filter((b) => !gone.has(b));
  }

  stepBeads(dt) {
    const { bead: p, hop, alive } = this, a = [0, 0];
    for (let i = 0; i < MAX_BEADS; i++) {
      if (!alive[i]) continue;
      const k = i * 4;
      this.accel(p[k], p[k + 1], null, a);
      p[k + 2] += a[0] * dt; p[k + 3] += a[1] * dt;
      p[k] += p[k + 2] * dt; p[k + 1] += p[k + 3] * dt;
      hop[i * 2 + 1] -= 38 * dt; hop[i * 2] += hop[i * 2 + 1] * dt;
      if (hop[i * 2] < 0) { hop[i * 2] = 0; hop[i * 2 + 1] *= -0.45; }
      if (Math.hypot(p[k] - this.cx, p[k + 1] - this.cz) > REACH) { alive[i] = 0; continue; }
      if (hop[i * 2] > 1.5) continue; // still in the air
      for (const b of this.bodies) {
        const dx = p[k] - b.x, dz = p[k + 1] - b.z, rr = b.r * 0.9;
        if (dx * dx + dz * dz > rr * rr) continue;
        if (b.m < 0) { // bounce off cotton
          const d = Math.hypot(dx, dz) || 1, vn = (p[k + 2] * dx + p[k + 3] * dz) / d;
          if (vn < 0) { p[k + 2] -= 1.8 * vn * dx / d; p[k + 3] -= 1.8 * vn * dz / d; }
        } else { alive[i] = 0; this.events.push({ type: 'bead', body: b }); }
        break;
      }
    }
  }

  // One event each time a body completes a turn around its host: this is what plays the music.
  laps() {
    for (const b of this.bodies) {
      if (b.held || b.m < 0) continue;
      const h = this.host(b.x, b.z, b.m * 2.2, b);
      if (!h) { b.host = null; continue; }
      const side = b.z - h.z > 0;
      if (b.host === h.id && side && !b.side && b.x > h.x !== (b.turn < 0)) this.events.push({ type: 'lap', body: b, host: h });
      b.turn = (b.x - h.x) * (b.vz - h.vz) - (b.z - h.z) * (b.vx - h.vx);
      b.side = side; b.host = h.id;
    }
  }

  // Where would this body go with this velocity? Returns [x, z] points until it hits something.
  predict(body, vx, vz, seconds = 3.2) {
    const w = new World(), path = [];
    w.cx = this.cx; w.cz = this.cz;
    w.stepBeads = () => {}; // runs every frame while aiming, so skip the empty bead loop
    w.bodies = this.bodies.map((b) => ({ ...b, held: false }));
    const me = w.bodies.find((b) => b.id === body.id);
    if (!me) return path;
    me.vx = vx; me.vz = vz;
    for (let t = 0; t < seconds; t += 1 / 90) {
      w.step(1 / 90);
      if (!w.bodies.includes(me) || w.events.some((e) => e.body === me && e.type !== 'lap')) break;
      path.push([me.x, me.z]);
    }
    return path;
  }

  save() { return { cx: this.cx, cz: this.cz, bodies: this.bodies.map((b) => ({ ...b, thread: [...b.thread], held: false })), bead: this.bead.slice(), alive: this.alive.slice() }; }

  load(s) {
    this.cx = s.cx; this.cz = s.cz;
    this.bodies = s.bodies.map((b) => ({ ...b, thread: [...b.thread], id: this.nextId++ }));
    this.bead.set(s.bead); this.alive.set(s.alive); this.hop.fill(0);
  }
}
