import * as THREE from 'three';
import './style.css';
import { World, KINDS, MAX_BEADS, MAX_BODIES } from './physics.js';
import { PATTERNS } from './patterns.js';
import { shared, makeCloth, THREADS, MAX_LAMPS } from './shaders.js';
import { build, beadPile, makeStitches, makeBeads, makeLint, makeElastic } from './models.js';
import { Post } from './post.js';
import * as sfx from './audio.js';

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const TOOLS = [
  ['sun', 'Pompom sun', 'Heavy and warm. Things like to circle it.', 0],
  ['yarn', 'Yarn planet', 'An everyday planet. Winds in the thread of whatever it hits.', 1],
  ['ruffle', 'Ruffle giant', 'Big enough to keep moons of its own.', 6],
  ['button', 'Button moon', 'Small and light. Try one close to a planet.', 2],
  ['pin', 'Pin comet', 'Weighs almost nothing. Fling it past a sun.', 4],
  ['cotton', 'Cotton puff', 'Pushes everything away. It stays where you put it.', 2],
  ['eyelet', 'Black eyelet', 'A hole in the cloth. Nothing comes back out.', 0],
  ['beads', 'Beads', 'Hold and sprinkle. They follow every pull.', 0],
];

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('#sky'), alpha: true, antialias: true, powerPreference: 'high-performance' });
} catch (e) {
  document.body.innerHTML = '<p id="fail">Stitch the Sky needs WebGL 2. Turn on hardware acceleration in your browser settings, then reload.</p>';
  throw e;
}
const canvas = renderer.domElement, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 0.5, 400);
scene.background = new THREE.Color().setRGB(0.030, 0.003, 0.012, THREE.LinearSRGBColorSpace);
const world = new World(), post = new Post(renderer);
const cloth = makeCloth(), stitches = makeStitches(5200), chalk = makeStitches(150, true), beads = makeBeads(MAX_BEADS), lint = makeLint(), elastic = makeElastic();
scene.add(cloth, stitches, chalk, beads, lint, elastic);
chalk.geometry.instanceCount = 0;

// --- Tray pictures are the real models, photographed once -----------------------------------------
{
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  renderer.setPixelRatio(1); renderer.setSize(224, 224, false); renderer.setClearColor(0, 0);
  shared.uDirect.value = 1; shared.uClock.value = 1;
  const tray = $('#tray');
  const pose = { sun: [0, 0, 0, 7.2], yarn: [0.3, 0.5, 0, 6.6], ruffle: [0.12, 0, 0, 10.2], button: [-0.45, 0.45, 0.2, 5.8], pin: [0, 0, 0, 12.5], cotton: [0, 0, 0, 6.6], eyelet: [0.25, 0, 0, 7.8], beads: [0, 0, 0, 7.4] };
  for (const [kind, name, , thread] of TOOLS) {
    const root = kind === 'beads' ? beadPile() : build(kind, [thread, thread, thread]).root, [x, y, z, far] = pose[kind];
    root.rotation.set(x, y, z);
    if (kind === 'pin') { root.rotation.z = -2.45; root.position.set(-1.7, -1.3, 0); }
    if (kind === 'eyelet') { root.children[1].position.y = -0.12; root.children[2].visible = false; }
    if (kind === 'beads') root.position.y = -0.3;
    s.add(root); cam.position.set(0, far * 0.34, far * 0.94); cam.lookAt(0, 0, 0);
    renderer.render(s, cam);
    const b = document.createElement('button'), img = new Image(), label = document.createElement('span');
    img.src = canvas.toDataURL(); img.alt = ''; label.textContent = name;
    b.append(img, label); b.dataset.kind = kind; b.setAttribute('aria-pressed', false);
    tray.append(b); s.remove(root);
  }
  shared.uDirect.value = 0;
}

// --- State ----------------------------------------------------------------------------------------
let tool = 'yarn', speed = 1, paused = false, flow = 1, freeze = 0, trauma = 0, flash = 0, nextThread = 5;
let hand = null; // what the pointer is doing: place, grab, beads or look
const touches = new Map(), pointer = { x: 0, y: 0 };
const HOME = { yaw: 0.55, pitch: 0.80, dist: 58 };
const cam = { ...HOME, x: 0, z: 0, yawTo: HOME.yaw, pitchTo: HOME.pitch, distTo: HOME.dist, fit: 1 };
if (!calm) { cam.yaw = -0.5; cam.pitch = 0.42; cam.dist = 24; }
const views = new Map(), leaving = [];
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), quat = new THREE.Quaternion(), ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
const threadRGB = THREADS.map((c) => new THREE.Color(c));

const panOf = (x, z) => clamp(tmp.set(x, 0, z).project(camera).x, -1, 1) * 0.7;

// Where on the bent cloth is this screen point?
function pick(x, y) {
  ndc.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
  ray.setFromCamera(ndc, camera);
  const { origin: o, direction: d } = ray.ray, down = Math.min(d.y, -0.08); let t = -o.y / down;
  for (let i = 0; i < 6; i++) t += (clamp(world.height(o.x + d.x * t, o.z + d.z * t), -9, 4) - (o.y + down * t)) / down * 0.6;
  const px = o.x + d.x * t - cam.x, pz = o.z + d.z * t - cam.z, k = Math.min(1, 55 / Math.hypot(px, pz)); // inside the stage
  return { x: cam.x + px * k, z: cam.z + pz * k };
}
function bodyAt(x, y, touch) {
  let best = null, near = 1;
  for (const b of world.bodies) {
    const v = views.get(b.id); if (!v) continue;
    tmp.copy(v.root.position); const deep = tmp.distanceTo(camera.position); tmp.project(camera);
    const size = b.r / (deep * Math.tan(camera.fov * Math.PI / 360)) * innerHeight / 2;
    const d = Math.hypot((tmp.x + 1) / 2 * innerWidth - x, (1 - tmp.y) / 2 * innerHeight - y) / Math.max(size * 1.15, touch ? 24 : 15);
    if (d < near) { near = d; best = b; }
  }
  return best;
}

// --- Beads and stitches ---------------------------------------------------------------------------
const spot = beads.geometry.attributes.spot, look = beads.geometry.attributes.look;
let beadTint = null;
const rawBead = world.addBead.bind(world);
world.addBead = (x, z, vx, vz, hop, tint = beadTint) => {
  const i = rawBead(x, z, vx, vz, hop), c = threadRGB[tint ?? Math.floor(Math.random() * THREADS.length)];
  look.setXYZW(i, c.r, c.g, c.b, Math.random()); look.needsUpdate = true;
  return i;
};
function burst(x, z, vx, vz, n, tint, power) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.283, s = power * (0.35 + Math.random() * 0.9);
    beadTint = i % 3 ? tint : null;
    world.addBead(x + Math.cos(a) * 0.6, z + Math.sin(a) * 0.6, vx * 0.6 + Math.cos(a) * s, vz * 0.6 + Math.sin(a) * s, 7 + Math.random() * power * 1.1);
  }
  beadTint = null;
}
const sSpot = stitches.geometry.attributes.spot, sLook = stitches.geometry.attributes.look;
let stitchHead = 0;
function stitch(x, z, angle, b) {
  const i = stitchHead, c = threadRGB[b.thread[0] % THREADS.length];
  stitchHead = (i + 1) % sSpot.count;
  sSpot.setXYZW(i, x, z, angle, world.time); sLook.setXYZW(i, c.r, c.g, c.b, clamp(0.8 + b.r * 0.32, 0.9, 1.7));
  for (const a of [sSpot, sLook]) { a.addUpdateRange(i * 4, 4); a.needsUpdate = true; }
}

// --- Views: the models that follow the simulated bodies --------------------------------------------
function view(b) {
  const v = { ...build(b.kind, b.thread), kind: b.kind, size: 0, sizeV: 0, sq: 0, sqV: 0, lift: b.wait ? 5 : 1.5, liftV: 0, wait: b.wait || 0, sx: b.x, sz: b.z, lag: new THREE.Vector3(), slow: new THREE.Vector3(b.vx, 0, b.vz), t: Math.random() * 9 };
  scene.add(v.root); views.set(b.id, v);
  return v;
}
const drop = (v) => { scene.remove(v.root); v.dispose(); };

function moveView(b, v, dt, sim) {
  if (v.wait > 0) { v.wait -= dt; v.root.visible = false; b.show = 0; if (v.wait <= 0) { v.lift = 5; world.ripple(b.x, b.z, -0.5); sfx.place(0); } return; }
  v.root.visible = true; v.t += sim;
  // springs: size pops in, squash rings after a knock, lift falls and lands
  v.sizeV += ((1 - v.size) * 230 - v.sizeV * 15) * dt; v.size += v.sizeV * dt;
  v.sqV += (-v.sq * 320 - v.sqV * 11) * dt; v.sq = clamp(v.sq + v.sqV * dt, -0.45, 0.45);
  if (v.lift > 0) { v.liftV -= 60 * dt; v.lift += v.liftV * dt; if (v.lift <= 0) { v.sqV -= Math.min(7, -v.liftV * 0.6); v.lift = 0; v.liftV = 0; } }
  b.show = clamp(v.size, 0, 1.3);
  const r = b.r * v.size, hole = b.kind === 'eyelet', y = hole ? (world.height(b.x + b.r, b.z) + world.height(b.x - b.r, b.z)) / 2 : world.height(b.x, b.z) + r * (b.kind === 'button' ? 0.75 : 0.9);
  v.root.position.set(b.x, y + (hole ? 0 : v.lift), b.z);
  v.root.scale.set(r * (1 - v.sq * 0.5), r * (1 + v.sq), r * (1 - v.sq * 0.5));

  const dx = b.x - v.sx, dz = b.z - v.sz, moved = Math.hypot(dx, dz);
  if (b.kind === 'yarn') { const lx = v.rx ?? b.x, lz = v.rz ?? b.z, mx = b.x - lx, mz = b.z - lz, m = Math.hypot(mx, mz); v.rx = b.x; v.rz = b.z; if (m > 1e-5 && m < 5) v.spin.quaternion.premultiply(quat.setFromAxisAngle(tmp.set(mz / m, 0, -mx / m), m / b.r * 0.45)); }
  else if (b.kind === 'button') { v.root.rotation.y = v.t * 1.5; v.spin.rotation.set(-0.95, 0, v.t * 2.2); }
  else if (b.kind === 'pin') { if (Math.hypot(b.vx, b.vz) > 0.3) v.root.rotation.y = -Math.atan2(b.vz, b.vx); v.spin.rotation.z = -0.3; }
  else if (b.kind === 'cotton') { v.spin.rotation.y = v.t * 0.12; v.root.position.y += Math.sin(v.t * 1.3) * 0.18 + 0.2; }
  else v.spin.rotation.y = v.t * (hole ? -1.1 : b.kind === 'sun' ? 0.16 : 0.7);
  if (v.tuft) { // tufts trail behind the sun's motion, then spring back
    v.slow.x += (b.vx - v.slow.x) * ease(7, dt); v.slow.z += (b.vz - v.slow.z) * ease(7, dt);
    v.lag.set(v.slow.x - b.vx, v.liftV * -0.3 - v.sqV * 0.12, v.slow.z - b.vz).multiplyScalar(0.10).clampLength(0, 1.1);
    v.tuft.uniforms.uLag.value.lerp(v.lag.applyQuaternion(quat.copy(v.spin.quaternion).invert()), ease(14, dt));
  }
  // thread the path
  if (b.held || b.m < 0 || moved > 12) { v.sx = b.x; v.sz = b.z; } else if (moved > 0.86) {
    const n = Math.floor(moved / 0.86), a = Math.atan2(dz, dx);
    for (let i = 0; i < n; i++) stitch(v.sx + dx * (i + 0.5) / n, v.sz + dz * (i + 0.5) / n, a, b);
    v.sx = b.x; v.sz = b.z;
  }
}

function moveLeaving(dt) {
  for (let i = leaving.length - 1; i >= 0; i--) {
    const l = leaving[i], p = l.v.root.position; l.t += dt;
    if (l.into) { // spiral down the eyelet
      const k = Math.min(1, l.t / 0.55), a = l.a + k * k * 7, r = l.r * (1 - k);
      p.set(l.into.x + Math.cos(a) * r, l.y - k * k * 4, l.into.z + Math.sin(a) * r); l.v.root.scale.setScalar(l.s * (1 - k * k * 0.9));
      if (k >= 1) l.done = true;
    } else { // thrown off the cloth
      l.vy -= 26 * dt; p.x += l.vx * dt; p.z += l.vz * dt; p.y += l.vy * dt; l.v.root.rotation.x += dt * 5; l.v.root.rotation.z += dt * 3;
      l.v.root.scale.setScalar(l.s * clamp(1.6 - l.t, 0, 1));
      if (l.t > 1.6) l.done = true;
    }
    if (l.done) { drop(l.v); leaving.splice(i, 1); }
  }
}

// --- What happens when things happen ---------------------------------------------------------------
function react() {
  const list = world.events; world.events = [];
  for (const e of list) {
    const b = e.body, v = b && views.get(b.id), pan = b ? panOf(b.x, b.z) : 0;
    if (e.type === 'lap') {
      if (v) v.sqV += 2.2;
      sfx.pluck(Math.round(clamp(14 - Math.hypot(b.x - e.host.x, b.z - e.host.z) * 0.42, 0, 14)), clamp(0.1 + b.r * 0.06, 0.12, 0.24), pan);
    } else if (e.type === 'bead') { if (v) v.sqV += 0.35; if (Math.random() < 0.3) sfx.tick(pan); }
    else if (e.type === 'bounce') { if (v) v.sqV -= clamp(e.power * 0.4, 2, 8); world.ripple(e.other.x, e.other.z, 0.3); sfx.boing(pan); }
    else if (e.type === 'lost') { const o = views.get(e.other.id); if (o) drop(o); views.delete(e.other.id); }
    else if (e.type === 'collapse') { flash = calm ? 0.08 : 0.55; trauma = 1; freeze = 0.14; world.ripple(b.x, b.z, -4.5); sfx.rip();
      // the sun's stuffing is left circling the hole
      for (let i = 0; i < 420; i++) { const a = Math.random() * 6.283, r = 6 + Math.random() ** 1.6 * 15, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r; world.addBead(x, z, ...world.orbit(x, z), 10 + Math.random() * 16, [0, 0, 4, 2][i % 4]); }
    }
    else { // merge or swallow
      const o = views.get(e.other.id), size = clamp(Math.cbrt(e.other.m / 1000), 0.08, 1.4), big = clamp(size * (0.5 + e.speed / 30), 0, 1);
      views.delete(e.other.id);
      world.ripple(e.hit.x, e.hit.z, -(0.4 + big * 2.6));
      if (e.type === 'swallow') {
        if (o) { const p = o.root.position; leaving.push({ v: o, into: b, t: 0, y: p.y, s: e.other.r, r: Math.hypot(p.x - b.x, p.z - b.z), a: Math.atan2(p.z - b.z, p.x - b.x) }); }
        sfx.gulp(pan); if (v) v.sqV += 3;
      } else {
        if (o) drop(o);
        burst(e.hit.x, e.hit.z, b.vx, b.vz, Math.round(12 + big * 110), e.other.thread[0] % THREADS.length, 5 + big * 13);
        if (v) { v.sqV -= 5 + big * 6; ['uA', 'uB', 'uC'].forEach((k, i) => v.u[k].value.set(THREADS[b.thread[i] % THREADS.length])); }
        sfx.thump(big, pan); sfx.pluck(3 + Math.floor(Math.random() * 5), 0.22, pan, 0.05); sfx.pluck(8 + Math.floor(Math.random() * 5), 0.16, pan, 0.14);
      }
      if (big > 0.3) { trauma = Math.min(1, trauma + big * 0.7); freeze = Math.max(freeze, 0.05 + big * 0.06); }
    }
  }
}

// --- Hands ------------------------------------------------------------------------------------------
const threadFor = (kind) => kind === 'sun' ? [0, 3, 6][Math.floor(Math.random() * 3)] : nextThread++ % THREADS.length;
function spawn(kind, p) {
  const b = world.add(kind, p.x, p.z, { thread: threadFor(kind), held: true });
  if (!b) say(`The cloth holds ${MAX_BODIES} things. Drag one down to the ribbon to put it away.`);
  return b;
}
function release(b, vx, vz) { b.held = false; b.vx = vx; b.vz = vz; world.ripple(b.x, b.z, -clamp(b.r * 0.35, 0.2, 1)); }

function begin(x, y, touch) {
  sfx.wake(); hideCard();
  const b = bodyAt(x, y, touch), p = pick(x, y);
  if (b) { hand = { mode: 'grab', b, x, y, off: { x: b.x - p.x, z: b.z - p.z }, was: [b.vx, b.vz], vx: 0, vz: 0, moved: false }; b.held = true; canvas.classList.add('grabbing'); return; }
  if (tool === 'beads') { hand = { mode: 'beads', x, y }; return; }
  const n = spawn(tool, p);
  if (n) { hand = { mode: 'place', b: n, x, y, t: 0, aiming: false, pull: [0, 0] }; sfx.place(panOf(p.x, p.z)); }
}
function move(x, y) {
  pointer.x = x; pointer.y = y;
  if (!hand) return;
  const far = Math.hypot(x - hand.x, y - hand.y);
  if (hand.mode === 'grab') { if (far > 6) hand.moved = true; document.body.classList.toggle('away', hand.moved && y > innerHeight - 112); }
  if (hand.mode === 'place' && far > 14 && !hand.aiming) {
    if (KINDS[hand.b.kind].fixed) { sfx.winding(null); hand = { mode: 'grab', b: hand.b, x, y, off: { x: 0, z: 0 }, was: [0, 0], vx: 0, vz: 0, moved: true, fresh: true }; } else { hand.aiming = true; sfx.winding(null); }
  }
}
function end(cancel = false) {
  const h = hand; hand = null;
  document.body.classList.remove('away'); canvas.classList.remove('grabbing'); elastic.visible = false; chalk.geometry.instanceCount = 0;
  if (!h) return;
  sfx.winding(null);
  if (h.mode === 'place') {
    if (cancel) { discard(h.b); return; }
    const pan = panOf(h.b.x, h.b.z);
    if (h.aiming) { release(h.b, ...h.pull); sfx.fling(clamp(Math.hypot(...h.pull) / 30, 0, 1), pan); learn('fling'); } else { release(h.b, ...world.orbit(h.b.x, h.b.z, h.b)); sfx.pluck(6 + (nextThread % 5), 0.18, pan); learn(h.t > 0.6 ? 'wind' : 'tap'); }
  } else if (h.mode === 'grab') {
    if (h.moved && !cancel && pointer.y > innerHeight - 112) { discard(h.b); sfx.boing(0); return; }
    if (!h.moved || cancel) { h.b.held = false; [h.b.vx, h.b.vz] = h.was; const v = views.get(h.b.id); if (v) v.sqV -= 7; sfx.pluck(Math.round(clamp(12 - h.b.r * 3.5, 0, 12)), 0.24, panOf(h.b.x, h.b.z)); return; }
    const s = Math.hypot(h.vx, h.vz), k = Math.min(1, 38 / (s || 1));
    if (h.fresh && s < 5) release(h.b, ...world.orbit(h.b.x, h.b.z, h.b)); else release(h.b, h.vx * k, h.vz * k);
    if (KINDS[h.b.kind].fixed) h.b.vx = h.b.vz = 0;
    if (h.fresh) learn('tap');
  }
}
function discard(b) { world.remove(b); const v = views.get(b.id); if (v) drop(v); views.delete(b.id); }

function handle(dt) { // runs every frame while something is held
  if (!hand) return;
  if (hand.mode === 'grab') {
    const { b } = hand, p = pick(pointer.x, pointer.y);
    if (!hand.moved) return;
    const k = ease(20, dt), nx = b.x + (p.x + hand.off.x - b.x) * k, nz = b.z + (p.z + hand.off.z - b.z) * k, s = ease(12, dt);
    hand.vx += ((nx - b.x) / dt * 0.6 - hand.vx) * s; hand.vz += ((nz - b.z) / dt * 0.6 - hand.vz) * s;
    b.x = nx; b.z = nz; b.vx = hand.vx; b.vz = hand.vz;
  } else if (hand.mode === 'beads') {
    const p = pick(pointer.x, pointer.y);
    hand.pour = (hand.pour ?? 1) + dt * 240; // same rate at any refresh rate
    for (; hand.pour >= 1; hand.pour--) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 1.8, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, [vx, vz] = world.orbit(x, z), k = 0.9 + Math.random() * 0.2; world.addBead(x, z, vx * k, vz * k, 3 + Math.random() * 7); }
    if (Math.random() < dt * 20) sfx.tick(panOf(p.x, p.z));
  } else if (hand.mode === 'place') {
    const { b } = hand, v = views.get(b.id);
    if (!hand.aiming) {
      hand.t += dt;
      const w = clamp((hand.t - 0.3) / 2.2, 0, 1);
      if (w > 0) { b.m = KINDS[b.kind].m * (1 + 3 * w); world.fit(b); if (w < 1) { sfx.winding(w); if (v) { v.spin.rotation.y += dt * 9; v.sq = 0.05 * Math.sin(hand.t * 26); } } else sfx.winding(null); }
      return;
    }
    const p = pick(pointer.x, pointer.y), dx = b.x - p.x, dz = b.z - p.z, d = Math.hypot(dx, dz), k = Math.min(1, 38 / (d * 1.05 || 1)) * 1.05;
    hand.pull = [dx * k, dz * k];
    // elastic from the body to the finger, chalk along the path it will take
    const y = v ? v.root.position.y : 0, ey = world.height(p.x, p.z) + 0.5;
    elastic.visible = d > 0.5; elastic.position.set(b.x, y, b.z); elastic.lookAt(p.x, ey, p.z);
    const w = 0.17 / (1 + d * 0.05); elastic.scale.set(w, w, Math.hypot(d, ey - y));
    const path = world.predict(b, ...hand.pull), cs = chalk.geometry.attributes.spot, cl = chalk.geometry.attributes.look; let n = 0, lx = b.x, lz = b.z;
    for (const [x, z] of path) {
      const q = Math.hypot(x - lx, z - lz); if (q < 1.15 || n >= cs.count) continue;
      cs.setXYZW(n, (x + lx) / 2, (z + lz) / 2, Math.atan2(z - lz, x - lx), 0); n++; lx = x; lz = z;
    }
    for (let i = 0; i < n; i++) cl.setXYZW(i, 1, 0.93, 0.84, 1.7 - 1.2 * i / n);
    cs.needsUpdate = cl.needsUpdate = true; chalk.geometry.instanceCount = n;
  }
}

const turn = (dx, dy) => { cam.yawTo -= dx * 0.006; cam.pitchTo = clamp(cam.pitchTo + dy * 0.005, 0.3, 1.45); learn('look'); };
const zoom = (k) => { cam.distTo = clamp(cam.distTo * k, 16, 105); };

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointerdown', (e) => {
  canvas.focus({ preventScroll: true }); pointer.x = e.clientX; pointer.y = e.clientY;
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) { end(true); hand = { mode: 'look' }; }
    if (touches.size > 1) return;
  }
  if (hand) return;
  if (e.button === 0 && !e.shiftKey) begin(e.clientX, e.clientY, e.pointerType === 'touch'); else hand = { mode: 'look', x: e.clientX, y: e.clientY };
});
let carry = null; // dragging something straight out of the tray
addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId) && touches.size > 1) {
    const span = () => { const [a, b] = [...touches.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; };
    const a = span(); touches.set(e.pointerId, [e.clientX, e.clientY]); const b = span();
    turn(b[0] - a[0], b[1] - a[1]); if (b[2] > 1) zoom(a[2] / b[2]); return;
  }
  if (hand?.mode === 'look') { turn(e.clientX - hand.x, e.clientY - hand.y); hand.x = e.clientX; hand.y = e.clientY; return; }
  if (carry && !hand && e.clientY < innerHeight - 125) {
    choose(carry); sfx.wake();
    if (carry === 'beads') hand = { mode: 'beads' }; else { const b = spawn(carry, pick(e.clientX, e.clientY)); if (b) hand = { mode: 'grab', b, x: e.clientX, y: e.clientY, off: { x: 0, z: 0 }, was: [0, 0], vx: 0, vz: 0, moved: true, fresh: true }; }
    carry = null; dragged = true;
  }
  move(e.clientX, e.clientY);
  if (!hand && e.pointerType === 'mouse' && e.target === canvas) canvas.classList.toggle('grab', !!bodyAt(e.clientX, e.clientY));
});
let dragged = false; // a tray drag ends in a click we should ignore
const up = (e) => {
  carry = null;
  if (touches.delete(e.pointerId) && hand?.mode === 'look') { if (!touches.size) hand = null; return; }
  if (hand) end(e.type === 'pointercancel');
};
addEventListener('pointerup', up); addEventListener('pointercancel', up);
addEventListener('blur', () => { touches.clear(); end(true); });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -120, 120) * 0.0013)); }, { passive: false });

// --- Interface --------------------------------------------------------------------------------------
const STEPS = matchMedia('(pointer: coarse)').matches
  ? { tap: 'Tap the cloth. Your planet finds its own orbit.', fling: 'Pull back and let go to fling one.', wind: 'Press and hold to wind it bigger.', look: 'Use two fingers to look around and zoom.' }
  : { tap: 'Click the cloth. Your planet finds its own orbit.', fling: 'Now drag back and let go to fling one.', wind: 'Press and hold to wind it bigger.', look: 'Drag with the right button to look around. Scroll to zoom.' };
const hint = $('#hint'); let hintTimer;
function say(text, then = true) { clearTimeout(hintTimer); hint.textContent = text; hint.classList.remove('gone'); if (then) hintTimer = setTimeout(coach, 3800); }
function coach() { const next = Object.values(STEPS)[0]; if (next) say(next, false); else hint.classList.add('gone'); }
function learn(step) { if (STEPS[step]) { delete STEPS[step]; coach(); } }

function choose(kind, tell = true) {
  tool = kind;
  for (const b of $('#tray').children) b.setAttribute('aria-pressed', b.dataset.kind === kind);
  if (tell) say(TOOLS.find((t) => t[0] === kind)[2]);
}
function scatter(kind) { // place one without pointing: for keyboards, or a second press on the tray
  const a = Math.random() * 6.283, r = 7 + Math.random() * 15, p = { x: cam.x + Math.cos(a) * r, z: cam.z + Math.sin(a) * r };
  if (kind === 'beads') { for (let i = 0; i < 80; i++) { const x = p.x + Math.random() * 4 - 2, z = p.z + Math.random() * 4 - 2; world.addBead(x, z, ...world.orbit(x, z), Math.random() * 9); } return; }
  const b = spawn(kind, p); if (b) { release(b, ...world.orbit(b.x, b.z, b)); sfx.place(panOf(b.x, b.z)); learn('tap'); }
}
$('#tray').addEventListener('pointerdown', (e) => { carry = e.target.closest('button')?.dataset.kind ?? null; dragged = false; });
$('#tray').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || dragged) return;
  sfx.wake(); if (b.dataset.kind === tool) scatter(tool); else { choose(b.dataset.kind); sfx.pluck([...b.parentNode.children].indexOf(b) + 4, 0.14); }
});

let undo = null, toastTimer;
function toast(text) { const t = $('#toast'); t.firstElementChild.textContent = text; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 9000); }
function shakeOut() {
  end(true); gone = 0;
  undo = world.save();
  for (const b of world.bodies) {
    const v = views.get(b.id); if (!v) continue;
    const a = Math.atan2(b.z - cam.z, b.x - cam.x) + Math.random() - 0.5;
    leaving.push({ v, t: 0, s: b.r, vx: Math.cos(a) * 16, vz: Math.sin(a) * 16, vy: 20 + Math.random() * 14 });
  }
  views.clear(); world.bodies = [];
  world.alive.fill(0); sSpot.array.fill(-1e4); sSpot.clearUpdateRanges(); sSpot.needsUpdate = true;
  world.ripple(cam.x, cam.z, 4); world.ripple(cam.x + 6, cam.z - 5, -3);
}
let current = PATTERNS[0], gone = 0; // gone: seconds since the last ball left the stage
function lay(pattern, text = 'Laid out a new pattern.') {
  if (world.bodies.length) { shakeOut(); toast(text); }
  current = pattern; gone = 0;
  world.cx = world.cz = 0;
  pattern.make(world);
  world.bodies.forEach((b, i) => { b.wait = 0.25 + i * 0.16; });
}
function reset() {
  sfx.wake(); hideCard(); end(true);
  Object.assign(cam, { yawTo: HOME.yaw, pitchTo: HOME.pitch, distTo: HOME.dist });
  lay(current, 'Started over.'); sfx.shake();
}
$('#reset').onclick = reset;
// Every ball flew off: say so, then lay the same pattern again.
function watchStage(dt) {
  if (gone ? world.bodies.some((b) => b.m > 0 && (b.held || world.onStage(b))) : !world.strayed()) { if (gone) { gone = 0; coach(); } return; }
  if (!gone) say('Everything flew off the cloth. Starting over.', false);
  gone += dt;
  if (gone < 1.8 || hand) return;
  world.bodies = world.bodies.filter((b) => { if (b.m > 0) { const v = views.get(b.id); if (v) drop(v); views.delete(b.id); } return b.m < 0; });
  $('#toast').hidden = true; // only offer "Put it back" if there is cotton to put back
  lay(current, 'Started over.'); sfx.shake(); coach();
}
$('#toast button').onclick = () => {
  if (!undo) return;
  for (const v of views.values()) drop(v); views.clear();
  world.load(undo); world.bodies.forEach((b, i) => { b.wait = 0.05 + i * 0.05; }); undo = null; $('#toast').hidden = true;
};
$('#shake').onclick = () => { sfx.wake(); hideCard(); if (!world.bodies.length && !world.alive.some(Boolean)) { world.ripple(cam.x, cam.z, 2.5); sfx.shake(); return; } shakeOut(); sfx.shake(); trauma = 0.5; toast('Shook everything off.'); };

const card = $('#card'), cardButton = $('#patterns');
for (const p of PATTERNS) {
  const b = document.createElement('button');
  b.innerHTML = `<svg viewBox="0 0 48 48">${p.icon}</svg>`; b.append(p.name);
  b.onclick = () => { sfx.wake(); hideCard(); lay(p); sfx.shake(); cardButton.focus(); };
  card.append(b);
}
function hideCard() { card.hidden = true; cardButton.setAttribute('aria-expanded', false); }
cardButton.onclick = () => { card.hidden = !card.hidden; cardButton.setAttribute('aria-expanded', !card.hidden); if (!card.hidden) card.firstElementChild.focus({ focusVisible: false }); };

const flip = (el, off, text) => { el.classList.toggle('is-off', off); el.lastElementChild.textContent = text; };
function setPaused(p) { paused = p; flip($('#pause'), p, p ? 'Play' : 'Pause'); }
$('#pause').onclick = () => { if (paused && !speed) { $('#time').value = 1; $('#time').dispatchEvent(new Event('input')); } setPaused(!paused); };
let quiet = false;
$('#sound').onclick = () => { quiet = !quiet; sfx.wake(); sfx.mute(quiet); flip($('#sound'), quiet, quiet ? 'Muted' : 'Sound'); };
$('#time').oninput = (e) => {
  speed = +e.target.value; $('.tape output').value = `${+speed.toFixed(2)}×`; e.target.setAttribute('aria-valuetext', `${speed} times normal speed`);
  setPaused(speed === 0);
};
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') { if (!card.hidden) { hideCard(); cardButton.focus(); } else end(true); return; }
  if (TOOLS[e.key - 1]) { choose(TOOLS[e.key - 1][0]); return; }
  const free = !e.target.closest?.('button, input');
  if (e.key === ' ' && free) { e.preventDefault(); $('#pause').click(); }
  const arrow = { ArrowLeft: [-30, 0], ArrowRight: [30, 0], ArrowUp: [0, 24], ArrowDown: [0, -24] }[e.key];
  if (arrow && e.target.type !== 'range') { e.preventDefault(); turn(...arrow); }
  if (e.key === 'r' || e.key === 'R') reset();
  if (e.key === '+' || e.key === '=') zoom(0.88); if (e.key === '-') zoom(1.14);
});
document.addEventListener('visibilitychange', () => sfx.sleep(document.hidden));

// --- Frame ------------------------------------------------------------------------------------------
let quality = Math.min(devicePixelRatio, 2), slowFrames = 0;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(quality); renderer.setSize(w, h, false);
  post.size(Math.round(w * quality), Math.round(h * quality));
  camera.aspect = w / h; cam.fit = Math.max(1, 1.25 / camera.aspect);
  camera.setViewOffset(w, h, 0, Math.min(90, h * 0.08), w, h); camera.updateProjectionMatrix();
  lint.material.uniforms.uPx.value = quality;
}
addEventListener('resize', resize); resize();

function uniforms() {
  const list = world.bodies; shared.uN.value = list.length;
  const suns = [];
  list.forEach((b, i) => {
    const show = b.show ?? 0;
    shared.uWell.value[i].set(b.x, b.z, b.A * show, b.s); shared.uBall.value[i].set(b.x, b.z, Math.max(b.r * show, 0.01), b.kind === 'eyelet' ? 1 : 0);
    if (b.kind === 'sun') suns.push(b);
  });
  suns.sort((a, b) => b.m - a.m); shared.uLamps.value = Math.min(suns.length, MAX_LAMPS);
  suns.slice(0, MAX_LAMPS).forEach((b, i) => { const v = views.get(b.id); shared.uLamp.value[i].set(b.x, (v ? v.root.position.y : 0) + b.r * 1.5 + 1.2, b.z, 2.5 * Math.cbrt(b.m / 1000) * (b.show ?? 0) / (1 + 0.35 * (suns.length - 1))); });
  const k = suns[0]; cloth.material.uniforms.uKey.value.set(k?.x ?? 0, k?.z ?? 0, k?.r ?? 0, k ? 1 : 0);
  shared.uRings.value = world.ripples.length;
  world.ripples.forEach((q, i) => shared.uRipple.value[i].set(q.x, q.z, q.amp, q.t));
  for (let i = 0; i < MAX_BEADS; i++) spot.setXYZW(i, world.bead[i * 4], world.bead[i * 4 + 1], world.hop[i * 2], world.alive[i]);
  spot.needsUpdate = true;
}

function moveCamera(dt, sim, clock) {
  // keep the middle of the weight in view, but never while you are aiming
  if (!hand) { world.follow(dt, sim); cam.x += (world.cx - cam.x) * ease(3, dt); cam.z += (world.cz - cam.z) * ease(3, dt); }
  const k = clock < 5 && !hand ? ease(0.9 + clock * 0.4, dt) : ease(9, dt);
  cam.yaw += (cam.yawTo - cam.yaw) * k; cam.pitch += (cam.pitchTo - cam.pitch) * k; cam.dist += (cam.distTo * cam.fit - cam.dist) * k;
  trauma = Math.max(0, trauma - dt * 1.3); const s = calm ? 0 : trauma * trauma, r = cam.dist * Math.cos(cam.pitch);
  camera.position.set(cam.x + Math.sin(cam.yaw) * r + Math.sin(clock * 47) * s * 0.7, cam.dist * Math.sin(cam.pitch) + Math.sin(clock * 61) * s * 0.7, cam.z + Math.cos(cam.yaw) * r);
  camera.lookAt(cam.x, 0, cam.z); camera.rotateZ(Math.sin(clock * 39) * s * 0.018); camera.updateMatrixWorld();
  cloth.position.set(cam.x, 0, cam.z); lint.position.set(cam.x, 0, cam.z);
}

let last = 0, clock = 0;
function frame(now) {
  const raw = (now - last) / 1000 || 0.016, dt = clamp(raw, 0.001, 0.05); last = now; clock += dt;
  tick(dt);
  // step the resolution down if this device can't keep up
  slowFrames = raw > 0.024 && raw < 0.2 ? slowFrames + 1 : Math.max(0, slowFrames - 0.5);
  if (slowFrames > 50 && quality > 0.8 && clock > 3) { quality = Math.max(0.75, quality * 0.8); slowFrames = 0; resize(); }
}
function tick(dt) {
  freeze -= dt;
  const want = paused ? 0 : speed * (freeze > 0 ? 0.03 : hand?.mode === 'place' ? (hand.aiming ? 0.12 : hand.t > 0.3 ? 0.4 : 1) : 1);
  flow += (want - flow) * (freeze > 0 ? 1 : ease(14, dt)); if (flow < 0.002) flow = 0;
  const sim = dt * flow, steps = Math.ceil(sim * 120);
  handle(dt);
  for (let i = 0; i < steps; i++) world.step(sim / steps);
  react();
  for (const b of world.bodies) { let v = views.get(b.id); if (v && v.kind !== b.kind) { drop(v); v = null; } moveView(b, v || view(b), dt, sim); }
  moveLeaving(dt);
  moveCamera(dt, sim, clock);
  if (sim || gone) watchStage(dt);
  uniforms();
  shared.uTime.value = world.time; shared.uClock.value = lint.material.uniforms.uClock.value = clock;
  flash = Math.max(0, flash - dt * 1.6);
  post.render(scene, camera, clock, flash);
}

choose('yarn', false); lay(PATTERNS[0]); setTimeout(coach, 2600);
renderer.setAnimationLoop(frame);
if (import.meta.env.DEV) window.sky = { camera, world, cam, views, tick, shared, renderer, begin, move, end, lay, PATTERNS, get hand() { return hand; }, get quality() { return quality; } };
