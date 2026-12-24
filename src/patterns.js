import { KINDS } from './physics.js';

// Ready-made arrangements. Each one fills an empty World.
export const FIGURE_EIGHT = [ // the three-body orbit found by Moore, Chenciner and Montgomery
  [-0.97000436, 0.24308753, 0.466203685, 0.43236573],
  [0.97000436, -0.24308753, 0.466203685, 0.43236573],
  [0, 0, -0.93240737, -0.86473146],
];
const put = (w, kind, r, angle, opts) => {
  const b = w.add(kind, Math.cos(angle) * r, Math.sin(angle) * r, opts);
  [b.vx, b.vz] = w.orbit(b.x, b.z, b);
  return b;
};
const halo = (w, n, from, to) => {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.2832, r = from + (to - from) * Math.sqrt(Math.random());
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    // rings of color, a little blurred at the borders
    const ring = [5, 0, 4, 6, 3, 1][Math.min(5, Math.floor((r - from) / (to - from) * 6 + Math.random() * 0.5))];
    w.addBead(x, z, ...w.orbit(x, z), Math.random() * 8, Math.random() < 0.1 ? 2 : ring);
  }
};

export const PATTERNS = [
  { name: 'Little system', icon: '<circle cx="24" cy="24" r="10"/><circle cx="24" cy="24" r="19"/><circle class="dot" cx="24" cy="24" r="4"/>', make(w) {
    w.add('sun', 0, 0, { thread: 0 });
    put(w, 'yarn', 7.8, 0.6, { thread: 1 });
    put(w, 'yarn', 13, 3.6, { thread: 3 });
    const g = put(w, 'ruffle', 24, 5.2, { thread: 2 });
    const m = w.add('button', g.x + 3, g.z, { thread: 4 });
    [m.vx, m.vz] = w.orbit(m.x, m.z, m);
  } },
  { name: 'Two suns', icon: '<ellipse cx="24" cy="24" rx="20" ry="13"/><circle class="dot" cx="18" cy="24" r="4"/><circle class="dot" cx="30" cy="24" r="4"/>', make(w) {
    const v = Math.sqrt(1000 / 13);
    w.add('sun', -3.25, 0, { vz: -v, thread: 0 }); w.add('sun', 3.25, 0, { vz: v, thread: 3 });
    for (const [r, a, kind, thread] of [[19, 1, 'yarn', 1], [32, 4, 'ruffle', 2]]) {
      const s = Math.sqrt(2000 / r);
      w.add(kind, Math.cos(a) * r, Math.sin(a) * r, { vx: -Math.sin(a) * s, vz: Math.cos(a) * s, thread });
    }
  } },
  { name: 'Figure eight', icon: '<path d="M24 24C32 10 44 14 44 24s-12 14-20 0S4 14 4 24s12 14 20 0Z"/>', make(w) {
    const L = 12, k = Math.sqrt(KINDS.yarn.m * 18 / L);
    FIGURE_EIGHT.forEach(([x, z, vx, vz], i) => w.add('yarn', x * L, z * L, { vx: vx * k, vz: vz * k, grow: 18, thread: i + 1 }));
  } },
  { name: 'Bead halo', icon: '<circle cx="24" cy="24" r="9"/><circle cx="24" cy="24" r="14"/><circle cx="24" cy="24" r="19"/><circle class="hole" cx="24" cy="24" r="4"/>', make(w) {
    w.add('eyelet', 0, 0);
    halo(w, 1500, 7, 24);
    put(w, 'yarn', 29, 2, { thread: 2 });
  } },
  { name: 'Bare cloth', icon: '<rect x="8" y="8" width="32" height="32" rx="2"/>', make() {} },
];
