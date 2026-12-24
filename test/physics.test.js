import test from 'node:test';
import assert from 'node:assert/strict';
import { World, KINDS, COLLAPSE, MAX_BODIES } from '../src/physics.js';

const run = (w, s, dt = 1 / 120) => { for (let t = 0; t < s; t += dt) w.step(dt); };
const momentum = (w) => w.bodies.reduce((p, b) => [p[0] + b.m * b.vx, p[1] + b.m * b.vz], [0, 0]);

test('a tapped planet keeps a round orbit for many laps', () => {
  const w = new World(), sun = w.add('sun', 0, 0), p = w.add('yarn', 12, 0);
  [p.vx, p.vz] = w.orbit(p.x, p.z, p);
  let min = 99, max = 0;
  for (let i = 0; i < 120 * 60; i++) { w.step(1 / 120); const d = Math.hypot(p.x - sun.x, p.z - sun.z); min = Math.min(min, d); max = Math.max(max, d); }
  assert.ok(min > 11.7 && max < 12.3, `${min}..${max}`);
  const laps = w.events.filter((e) => e.type === 'lap' && e.body === p).length;
  const expected = 60 / (2 * Math.PI * Math.sqrt(12 ** 3 / 1012));
  assert.ok(Math.abs(laps - expected) <= 1.5, `${laps} laps, expected ${expected}`);
});

test('laps are counted in both directions', () => {
  const w = new World(); w.add('sun', 0, 0);
  const v = Math.sqrt(1000 / 12), p = w.add('button', 12, 0, { vz: -v });
  run(w, 20);
  assert.ok(w.events.filter((e) => e.type === 'lap' && e.body === p).length >= 2);
});

test('placing a body in orbit and merging both conserve momentum', () => {
  const w = new World(); w.add('sun', 0, 0);
  const p = w.add('ruffle', 14, 3);
  [p.vx, p.vz] = w.orbit(p.x, p.z, p);
  assert.ok(Math.hypot(...momentum(w)) < 1e-6);
  const v = new World();
  v.add('yarn', -4, 0, { vx: 9, thread: 1 }); v.add('ruffle', 4, 0.3, { vx: -2, thread: 2 });
  const before = momentum(v); run(v, 2);
  assert.equal(v.bodies.length, 1);
  assert.equal(v.bodies[0].m, KINDS.yarn.m + KINDS.ruffle.m);
  assert.deepEqual(v.bodies[0].thread, [2, 1, 2]);
  momentum(v).forEach((c, i) => assert.ok(Math.abs(c - before[i]) < 1e-6));
});

test('cotton pushes, an eyelet swallows, an overfed sun collapses', () => {
  const w = new World(); w.add('cotton', 0, 0);
  const p = w.add('yarn', 12, 0, { vx: -4 }); run(w, 4);
  assert.ok(p.x > 12 && w.bodies.length === 2);
  const e = new World(); e.add('sun', 0, 0, { grow: 4.2 }); e.add('eyelet', 6, 0); run(e, 3);
  assert.equal(e.bodies.length, 1); assert.equal(e.bodies[0].kind, 'eyelet');
  const s = new World(); s.add('sun', -5, 0, { grow: 3 }); s.add('sun', 5, 0, { grow: 3 }); run(s, 3);
  assert.ok(6000 > COLLAPSE); assert.equal(s.bodies[0].kind, 'eyelet');
});

test('the drawn path is the path it takes', () => {
  const w = new World(); w.add('sun', 0, 0); w.add('ruffle', 20, 0, { vz: 7 });
  const p = w.add('yarn', -14, 0, { held: true });
  const path = w.predict(p, 2, 8, 2), end = path.at(-1);
  p.held = false; p.vx = 2; p.vz = 8;
  for (let i = 0; i < path.length; i++) w.step(1 / 90);
  assert.ok(Math.hypot(p.x - end[0], p.z - end[1]) < 1e-6);
});

test('the figure eight holds, and the cloth has a limit', () => {
  const w = new World(), L = 12, k = Math.sqrt(KINDS.yarn.m * 18 / L);
  for (const [x, z, vx, vz] of FIGURE_EIGHT) w.add('yarn', x * L, z * L, { vx: vx * k, vz: vz * k, grow: 18 });
  run(w, 90);
  assert.equal(w.bodies.length, 3);
  assert.ok(w.bodies.every((b) => Math.hypot(b.x, b.z) < 14));
  for (let i = 0; i < 50; i++) w.add('pin', i, 50);
  assert.equal(w.bodies.length, MAX_BODIES);
});

test('beads orbit, get absorbed and never go NaN', () => {
  const w = new World(); w.add('sun', 0, 0);
  for (let i = 0; i < 300; i++) { const a = i, r = 4 + i % 20; const x = Math.cos(a) * r, z = Math.sin(a) * r; w.addBead(x, z, ...w.orbit(x, z)); }
  w.addBead(0.1, 5, 0, 0); run(w, 5);
  assert.ok(w.events.some((e) => e.type === 'bead'));
  assert.ok(w.alive.reduce((a, b) => a + b) > 280);
  assert.ok(w.bead.every(Number.isFinite));
});

import { FIGURE_EIGHT, PATTERNS } from '../src/patterns.js';

for (const p of PATTERNS) test(`pattern "${p.name}" keeps every body for three minutes`, () => {
  const w = new World(); w.addBead = () => {}; w.stepBeads = () => {};
  p.make(w); const n = w.bodies.length;
  run(w, 180);
  assert.equal(w.bodies.length, n, w.events.filter((e) => e.type !== 'lap').map((e) => `${e.type}: ${e.body?.kind} + ${e.other?.kind}`).join());
});

test('a runaway leaves the stage, a slow drifter takes the stage with it', () => {
  const after = (vx, s) => { const w = new World(); w.add('sun', 0, 0, { vx }); w.add('cotton', 0, 40); for (let t = 0; t < s; t += 1 / 60) { w.step(1 / 60); w.follow(1 / 60, 1 / 60); } return w; };
  assert.equal(after(25, 2).strayed(), false);
  assert.equal(after(25, 5).strayed(), true);
  assert.equal(after(3, 60).strayed(), false);
  assert.equal(new World().strayed(), false);
});
test('a system with its sun on stage never counts as strayed', () => {
  const w = new World(); w.add('sun', 0, 0); const p = w.add('pin', 90, 0);
  assert.equal(w.strayed(), false);
  w.bodies = [p]; assert.equal(w.strayed(), true); p.held = true; assert.equal(w.strayed(), false);
});
