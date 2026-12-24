import * as THREE from 'three';
import { material, THREADS } from './shaders.js';

// Every model here is built from code: no files, no stock primitives left bare.
const V = THREE.Vector3;
let seed = 7; // fixed, so the models look the same each visit
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const dir = () => { const z = rnd() * 2 - 1, a = rnd() * 6.2832, r = Math.sqrt(1 - z * z); return new V(r * Math.cos(a), z, r * Math.sin(a)); };

// Sweep a round thread along closed or open paths, merged in one mesh. `tone` picks a thread color.
function threads(paths, sides = 5) {
  const pos = [], nor = [], uv = [], tone = [], idx = [];
  for (const { pts, r, t = 0, closed } of paths) {
    const n = pts.length, base = pos.length / 3, ring = closed ? n + 1 : n; let len = 0;
    for (let i = 0; i < ring; i++) {
      const p = pts[i % n], tan = pts[closed ? (i + 1) % n : Math.min(i + 1, n - 1)].clone().sub(pts[closed ? (i - 1 + n) % n : Math.max(i - 1, 0)]).normalize();
      const up = p.lengthSq() > 0.01 ? p.clone().normalize() : new V(0, 1, 0), side = tan.clone().cross(up).normalize(), out = side.clone().cross(tan);
      if (i) len += p.distanceTo(pts[i - 1]);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * 6.2832, d = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a));
        const rr = typeof r === 'function' ? r(i / (ring - 1)) : r;
        pos.push(p.x + d.x * rr, p.y + d.y * rr, p.z + d.z * rr); nor.push(d.x, d.y, d.z); uv.push(len, j / sides); tone.push(t);
        if (i < ring - 1 && j < sides) { const k = base + i * (sides + 1) + j; idx.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1));
  g.setIndex(idx);
  return g;
}

const YARN = (() => {
  const paths = [];
  for (let k = 0; k < 16; k++) {
    const axis = dir(), u = axis.clone().cross(dir()).normalize(), v = axis.clone().cross(u), R = 0.85 + k * 0.008;
    const tone = k % 5 === 3 ? 1 : k % 7 === 5 ? 2 : 0;
    for (let j = -2; j <= 2; j++) {
      const d = j * 0.168 + (rnd() - 0.5) * 0.02, r = Math.sqrt(1 - d * d), pts = [];
      for (let i = 0; i < 40; i++) { const a = i / 40 * 6.2832; pts.push(new V().addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r).addScaledVector(axis, d).multiplyScalar(R)); }
      paths.push({ pts, r: 0.092, t: tone, closed: true });
    }
  }
  const tail = [];
  for (let i = 0; i < 22; i++) { const t = i / 21; tail.push(new V(Math.cos(t * 3.4) * (0.94 + t * 0.55), 0.1 + Math.sin(t * 5) * 0.2, Math.sin(t * 3.4) * (0.94 + t * 0.7))); }
  paths.push({ pts: tail, r: 0.075 });
  return threads(paths);
})();

const STRAND = (() => { // one tapered tuft of yarn, standing up from the origin
  const g = new THREE.ConeGeometry(0.075, 1, 4, 3, true); g.translate(0, 0.5, 0);
  return g;
})();
const POMPOM = (() => {
  const g = new THREE.InstancedBufferGeometry(); g.index = STRAND.index; g.attributes = { ...STRAND.attributes };
  const N = 1700, d = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996; d.set([r * Math.cos(a), y, r * Math.sin(a), rnd()], i * 4); }
  g.setAttribute('tuft', new THREE.InstancedBufferAttribute(d, 4));
  g.instanceCount = N;
  return g;
})();

const BALL = new THREE.SphereGeometry(1, 48, 32);

const RUFFLE = (() => { // a gathered ribbon: more cloth than circle, so it has to wave
  const g = new THREE.PlaneGeometry(1, 1, 360, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = (p.getX(i) + 0.5) * 6.2832, t = p.getY(i) + 0.5, r = 1.32 + t * 0.95;
    p.setXYZ(i, Math.cos(a) * r, Math.sin(a * 26) * 0.13 * t ** 0.8 + Math.sin(a * 7) * 0.05 * t, Math.sin(a) * r);
  }
  g.computeVertexNormals();
  return g;
})();

const BUTTON = (() => {
  const s = new THREE.Shape(); s.absarc(0, 0, 0.94, 0, Math.PI * 2);
  for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const h = new THREE.Path(); h.absarc(x * 0.2, y * 0.2, 0.11, 0, Math.PI * 2, true); s.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 40 });
  g.translate(0, 0, -0.08);
  return g;
})();
const BUTTON_RIM = new THREE.TorusGeometry(0.82, 0.13, 12, 56);
const BUTTON_THREAD = threads([[-1, 1], [1, 1]].flatMap(([sx, sy]) => [-0.03, 0.03].map((o) => ({
  pts: Array.from({ length: 9 }, (_, i) => { const t = i / 4 - 1; return new V(sx * t * 0.2 + o, sy * t * 0.2 + o * sx, 0.12 + 0.1 * (1 - t * t)); }), r: 0.04,
}))));

const SHAFT = (() => { const g = new THREE.CylinderGeometry(0.1, 0.012, 6, 10); g.translate(0, -3.6, 0); g.rotateZ(-Math.PI / 2); return g; })(); // points back along -x

const COTTON = (() => { // the outer skin of a pile of balls, with fluff on top
  const blobs = Array.from({ length: 16 }, () => [dir().multiplyScalar(0.36 + rnd() * 0.22), 0.36 + rnd() * 0.16]);
  const g = new THREE.SphereGeometry(1, 96, 64), p = g.attributes.position, d = new V();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize(); let sum = 0;
    for (const [c, r] of blobs) { const b = d.dot(c), q = b * b - c.lengthSq() + r * r; if (q > 0) sum += Math.exp((b + Math.sqrt(q)) * 14); }
    const R = Math.log(sum + Math.exp(0.45 * 14)) / 14; p.setXYZ(i, d.x * R, d.y * R, d.z * R);
  }
  g.computeVertexNormals();
  return g;
})();

const GROMMET = (() => {
  const prof = [[0.93, -0.5], [0.95, -0.1], [1.0, 0.1], [1.1, 0.2], [1.24, 0.19], [1.36, 0.1], [1.42, -0.03], [1.4, -0.1]];
  return new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(28), 80);
})();
const FRAY = threads(Array.from({ length: 34 }, () => {
  const a0 = rnd() * 6.2832, turn = 0.7 + rnd() * 1.2, deep = 0.7 + rnd() * 1.6, from = 0.98 + rnd() * 0.5;
  return { t: Math.floor(rnd() * 3), r: (t) => 0.03 * (1 - t * 0.7), pts: Array.from({ length: 16 }, (_, i) => {
    const t = i / 15, r = from * (1 - t * 0.82); return new V(Math.cos(a0 + t * turn) * r, 0.22 - deep * t * t, Math.sin(a0 + t * turn) * r);
  }) };
}), 4);

// --- Materials ----------------------------------------------------------------------------------
const COLORS = 'uniform vec3 uA, uB, uC;';
const TONE = 'attribute float tone; varying float vTone;';
const makers = {
  yarn: (u) => material({ uniforms: u, vertex: TONE, body: 'vTone = tone; w = modelMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * n;', head: `${COLORS} varying float vTone;`, frag: `
    vec3 base = vTone < .5 ? uA : vTone < 1.5 ? uB : uC;
    float ply = sin(vUv.x * 38. + vUv.y * 12.566);                 // the twist of the yarn
    base *= .84 + .16 * ply;
    base *= mix(.30, 1.12, smoothstep(.86, 1.03, length(vL)));      // darker between the strands
    gl_FragColor = finish(fabric(vP, normalize(n + .07 * ply * normalize(vP - cameraPosition).zxy), base, .8, .02), 1.);` }),
  tuft: (u) => material({ uniforms: { ...u, uLag: { value: new V() }, uHeat: { value: 1 } }, vertex: 'attribute vec4 tuft; uniform vec3 uLag; varying float vT;', side: THREE.DoubleSide, body: `
    float t = position.y; vT = t;
    vec3 d = tuft.xyz, a = normalize(cross(d, vec3(.31, .9, .17))), b = cross(d, a);
    float len = .5 + .17 * tuft.w;
    vec3 sway = uLag + .10 * vec3(sin(uClock * 1.7 + d.y * 5. + tuft.w * 6.), sin(uClock * 1.3 + d.x * 5.), cos(uClock * 1.5 + d.z * 5.));
    vec3 q = d * (.52 + t * len) + (a * p.x + b * p.z) * 1.15 + (sway - d * dot(sway, d)) * t * t * .5;
    w = modelMatrix * vec4(q, 1.); vN = mat3(modelMatrix) * normalize(d + a * p.x * 5. + b * p.z * 5.); vUv.x = tuft.w;`, head: `${COLORS} uniform float uHeat; varying float vT;`, frag: `
    vec3 v = normalize(cameraPosition - vP);
    vec3 c = mix(vec3(.55, .02, .002), vec3(1.3, .25, .008), smoothstep(.0, .55, vT));
    c = mix(c, vec3(1.7, .72, .10), smoothstep(.5, 1., vT) * (.45 + .55 * vUv.x));
    c = mix(c, vec3(1.9, 1.2, .5), step(.88, vUv.x) * .8 * vT);
    c *= .62 + .55 * max(0., dot(n, v)) + .22 * n.y;
    gl_FragColor = finish(c * uHeat * (.8 + vT * .75), 1.);` }),
  ember: (u) => material({ uniforms: u, frag: 'gl_FragColor = finish(vec3(.6, .03, .002), 1.);' }),
  felt: (u) => material({ uniforms: u, head: COLORS, frag: `
    float w = noise3(vL * 3.) * .10, y = vL.y + w - .05;
    float k = y * 4.2, s = fract(k), id = floor(k);
    vec3 base = mod(id, 3.) < .5 ? uB : mod(id, 3.) < 1.5 ? uA : uC;
    float seam = min(s, 1. - s) / 4.2, ang = atan(vL.z, vL.x), dash = abs(fract(ang * 9.) - .5);
    float st = smoothstep(.034, .022, abs(seam - .045)) * smoothstep(.34, .28, dash) * step(.5, s);
    float wool = noise3(vL * 26.) * .6 + noise3(vL * vec3(60., 90., 60.)) * .4;
    base *= .72 + .5 * wool; base *= .55 + .45 * smoothstep(0., .035, seam);
    base = mix(base, vec3(1., .92, .78), st);
    n = normalize(n + (vec3(noise3(vL * 22.), noise3(vL * 22. + 9.), noise3(vL * 22. + 19.)) - .5) * .55);
    gl_FragColor = finish(fabric(vP, n, base, 1.3, 0.), 1.);` }),
  ruffle: (u) => material({ uniforms: u, side: THREE.DoubleSide, head: COLORS, frag: `
    float t = vUv.y, a = vUv.x * 104.; vec2 c = vec2(fract(a) - .5, 0.);
    float edge = .93 + .07 * sqrt(max(0., 1. - 4. * c.x * c.x)); if (t > edge) discard;     // scalloped hem
    float hole = length(vec2(c.x * .9, (t - .80) * 4.6)); if (hole < .24) discard;          // eyelet lace
    vec2 d = vec2(fract(a * .5) - .5, t - .56); if (length(d * vec2(1., 9.)) < .27) discard;
    float rib = sin(t * 150.) * .06;
    vec3 base = mix(uC, vec3(1., .93, .84), smoothstep(.36, .42, t)); base = mix(base, uB, smoothstep(.10, .08, t));
    base *= .86 + rib + .1 * smoothstep(.24, .34, hole);
    gl_FragColor = finish(fabric(vP, n, base, .5, .06) * (.6 + .4 * smoothstep(0., .25, t)), 1.);` }),
  shell: (u) => material({ uniforms: u, head: COLORS, frag: `
    float f = noise3(vL * vec3(2.2, 2.2, 3.) + noise3(vL * 4.) * 1.4);
    vec3 v = normalize(cameraPosition - vP); float s = f * 9. + dot(n, v) * 3.;
    vec3 base = mix(uA, vec3(1., .95, .9), .42) * (.82 + .3 * f) + .10 * cos(s + vec3(0., 2.1, 4.2));  // mother of pearl
    gl_FragColor = finish(fabric(vP, n, base, .25, .75), 1.);` }),
  thread: (u) => material({ uniforms: u, head: COLORS, frag: 'gl_FragColor = finish(fabric(vP, n, uB * (.8 + .2 * sin(vUv.x * 90. + vUv.y * 6.28)), .5, 0.), 1.);' }),
  glass: (u) => material({ uniforms: u, head: COLORS, frag: `
    vec3 v = normalize(cameraPosition - vP), r = reflect(-v, n);
    float f = pow(1. - max(0., dot(n, v)), 2.);
    vec3 c = uA * uA * uA * (.35 + 1.5 * pow(max(0., dot(-n, WINDOW) * .5 + .5), 2.)) + uA * f * .28;     // light pools on the far side
    c += smoothstep(.80, .84, dot(r, WINDOW)) * smoothstep(.02, .05, abs(r.x - .36)) * 1.6;          // a window, with its bar
    gl_FragColor = finish(fabric(vP, n, uA * uA * .22, 0., .8) + c * .8, 1.);` }),
  metal: (u) => material({ uniforms: { ...u, uTint: { value: new V(1, 0.62, 0.24) } }, side: THREE.DoubleSide, head: 'uniform vec3 uTint;', frag: `
    vec3 v = normalize(cameraPosition - vP), r = reflect(-v, n);
    float s = .16 + .9 * smoothstep(-.1, .9, r.y) + 1.1 * smoothstep(.90, .98, dot(r, WINDOW)) - .45 * smoothstep(.1, .0, abs(r.y - .25));
    float brush = .9 + .2 * noise(vec2(atan(vL.z, vL.x) * 4., length(vL.xz) * 60.));
    gl_FragColor = finish(uTint * s * brush + fabric(vP, n, uTint * .25, 0., .7), 1.);` }),
  cotton: (u) => material({ uniforms: { ...u, uShell: { value: 0 } }, vertex: 'uniform float uShell;', head: 'uniform float uShell;', body: `
    p += n * uShell * .17 + uShell * uShell * .05 * vec3(sin(uClock * .9 + p.y * 4.), -.6, cos(uClock * .7 + p.x * 4.));
    w = modelMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * n;`, frag: `
    float tuft = noise3(vL * 7.) * .45 + noise3(vL * vec3(34., 26., 34.)) * .55;
    if (tuft < uShell * .74 + .02) discard;
    vec3 base = mix(vec3(.50, .47, .62), vec3(1., .98, .97), smoothstep(0., .75, uShell + (length(vL) - .75) * .8));
    gl_FragColor = finish(fabric(vP, n, base, .5, 0.) * .82 + base * .16, 1.);` }),
  dark: () => new THREE.MeshBasicMaterial({ color: 0x000000 }),
};

const color = (i) => ({ value: new THREE.Color(THREADS[i % THREADS.length]) });

/** Build the model for one kind. `root` is unit size: scale it by the body's radius. */
export function build(kind, [a, b, c]) {
  const u = { uA: color(a), uB: color(a === b ? a + 2 : b), uC: color(a === c ? a + 4 : c) };
  const root = new THREE.Group(), spin = new THREE.Group(), mats = [];
  root.add(spin);
  const add = (g, name, scale = 1, to = spin) => {
    const m = makers[name](u), mesh = new THREE.Mesh(g, m); mats.push(m);
    mesh.scale.setScalar(scale); mesh.frustumCulled = false; to.add(mesh); return mesh;
  };
  let tuft;
  if (kind === 'sun') { add(BALL, 'ember', 0.56); tuft = add(POMPOM, 'tuft').material; }
  if (kind === 'yarn') { add(BALL, 'thread', 0.89).material.uniforms.uB = { value: u.uA.value.clone().multiplyScalar(0.28) }; add(YARN, 'yarn'); }
  if (kind === 'ruffle') { add(BALL, 'felt'); const r = add(RUFFLE, 'ruffle', 1, root); r.rotation.set(0.34, 0, 0.16); }
  if (kind === 'button') { add(BUTTON, 'shell'); add(BUTTON_RIM, 'shell', 1).position.z = 0.09; add(BUTTON_THREAD, 'thread'); }
  if (kind === 'pin') { add(BALL, 'glass', 1.25); add(SHAFT, 'metal').material.uniforms.uTint = { value: new V(0.8, 0.78, 0.84) }; }
  if (kind === 'cotton') for (let i = 0; i < 12; i++) add(COTTON, 'cotton', 1.05).material.uniforms.uShell = { value: i / 11 }; // shells of fluff
  if (kind === 'eyelet') {
    add(GROMMET, 'metal'); add(FRAY, 'yarn');
    const d = add(new THREE.CircleGeometry(1.05, 48).rotateX(-Math.PI / 2), 'dark', 1, root); d.position.y = -1.6;
    const wall = add(new THREE.CylinderGeometry(0.95, 0.95, 1.6, 48, 1, true), 'dark', 1, root); wall.position.y = -0.95; wall.material.side = THREE.BackSide;
  }
  return { root, spin, tuft, u, dispose() { mats.forEach((m) => m.dispose()); } };
}

// --- Things that lie on the cloth: stitches and beads --------------------------------------------
const instanced = (g, n, attrs) => {
  const i = new THREE.InstancedBufferGeometry(); i.index = g.index; i.attributes = { ...g.attributes };
  for (const [name, size] of Object.entries(attrs)) i.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage));
  i.instanceCount = n;
  return i;
};

export const STITCH_LIFE = 13;
/** A pool of running stitches. spot: x, z, angle, born. look: thread color, thickness. */
export function makeStitches(n, chalk = false) {
  const g = instanced(new THREE.SphereGeometry(1, 7, 5), n, { spot: 4, look: 4 });
  g.attributes.spot.array.fill(-1e4);
  const m = material({
    vertex: 'attribute vec4 spot, look; varying vec3 vC;',
    body: `
      float age = uTime - spot.w, k = ${chalk ? 'look.w' : `look.w * smoothstep(0., .12, age) * smoothstep(${STITCH_LIFE}., ${STITCH_LIFE * 0.45}, age)`};
      if (k <= .001) { gl_Position = vec4(2., 2., 2., 1.); return; }
      vec2 d = vec2(cos(spot.z), sin(spot.z)), at = spot.xy + d * p.x * .30 * min(k * 1.6, 1.25);
      vec2 s = vec2(-d.y, d.x); float r = .085 * k; at += s * p.z * r;
      w = vec4(at.x, clothHeight(at) + .05 + p.y * r * 1.1 + ${chalk ? '.05' : '.05 * (1. - p.x * p.x)'}, at.y, 1.);
      vN = normalize(vec3(s.x * n.z, n.y, s.y * n.z)); vC = look.rgb; vUv = vec2(p.x, p.z);`,
    head: 'varying vec3 vC;',
    frag: chalk ? 'gl_FragColor = finish(vC * (1.05 + .3 * hash(floor(vP.xz * 14.))), 1.);'
      : 'float ply = .75 + .25 * sin((vUv.x * 3. + vUv.y) * 7.); gl_FragColor = finish(fabric(vP, n, vC * ply, .4, .05) + vC * .22, 1.);',
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return mesh;
}

export function makeBeads(n) {
  const g = instanced(new THREE.TorusGeometry(0.15, 0.095, 6, 9), n, { spot: 4, look: 4 });
  const m = material({
    vertex: 'attribute vec4 spot, look; varying vec3 vC;',
    body: `
      if (spot.w <= 0.) { gl_Position = vec4(2., 2., 2., 1.); return; }
      float a = look.w * 6.28 + uTime * (look.w - .5) * 5., b = look.w * 40. + spot.z * 1.5;
      mat3 r = mat3(cos(a), 0., -sin(a), 0., 1., 0., sin(a), 0., cos(a)) * mat3(1., 0., 0., 0., cos(b), sin(b), 0., -sin(b), cos(b));
      w = vec4(r * p * spot.w + vec3(spot.x, clothHeight(spot.xy) + .13 + spot.z, spot.y), 1.); vN = r * n; vC = look.rgb;`,
    head: 'varying vec3 vC;',
    frag: 'gl_FragColor = finish(fabric(vP, n, vC * .85, .5, 1.1) + vC * vC * .15, 1.);',
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return mesh;
}

/** Lint drifting in the light, to give the air some depth. */
export function makeLint(n = 170) {
  const g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([(rnd() - 0.5) * 90, 1.5 + rnd() * 24, (rnd() - 0.5) * 90], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uClock: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `uniform float uClock, uPx; varying float vA; void main() { vec3 p = position; float s = p.x * 7.;
      p += vec3(sin(uClock * .13 + s), sin(uClock * .17 + s * 2.), cos(uClock * .11 + s)) * 2.4;
      vec4 q = viewMatrix * modelMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q;
      float z = -q.z; gl_PointSize = uPx * (2.2 + abs(z - 42.) * .22) * 30. / z; vA = .30 / (1. + abs(z - 42.) * .10) * (.6 + .4 * sin(uClock * .5 + s)); }`,
    fragmentShader: 'varying float vA; void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(1., .74, .60, vA * smoothstep(.5, .3, d)); }',
  });
  const mesh = new THREE.Points(g, m); mesh.frustumCulled = false;
  return mesh;
}

export function makeElastic() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(g, material({ frag: 'gl_FragColor = finish(fabric(vP, n, vec3(.08, .55, .45) * (.75 + .25 * sin(vL.z * 120.)), .6, .1), 1.);' }));
  mesh.visible = mesh.frustumCulled = false;
  return mesh;
}

/** A little heap of beads, for the tray picture. */
export function beadPile() {
  const root = new THREE.Group(), g = new THREE.TorusGeometry(0.3, 0.18, 12, 28);
  [[-0.75, 0.1, 0], [0, -0.1, 0.5], [0.75, 0.05, 0.1], [-0.35, 0.65, 0], [0.42, 0.7, 0], [-0.4, -0.55, 0.8], [0.5, -0.6, 0.7], [0.02, 1.2, 0]].forEach((p, i) => {
    const m = new THREE.Mesh(g, makers.shell({ uA: color(i), uB: color(i), uC: color(i) })); m.position.set(...p); m.rotation.set(i * 1.3, i * 2.1, i); root.add(m);
  });
  return root;
}
