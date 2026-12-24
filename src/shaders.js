import * as THREE from 'three';
import { MAX_BODIES, MAX_RIPPLES } from './physics.js';

export const MAX_LAMPS = 6;
export const THREADS = ['#ffb02e', '#5fc9b4', '#fff0d2', '#4f7dff', '#ff8f8a', '#c7d64f', '#e9a6d8'];

// One set of uniforms shared by every material, updated once per frame.
const vec4s = (n) => Array.from({ length: n }, () => new THREE.Vector4());
export const shared = {
  uTime: { value: 0 }, // seconds in the sky: stops when time is paused
  uClock: { value: 0 }, // real seconds
  uN: { value: 0 },
  uWell: { value: vec4s(MAX_BODIES) }, // x, z, depth, width
  uBall: { value: vec4s(MAX_BODIES) }, // x, z, radius, 1 = eyelet
  uRings: { value: 0 },
  uRipple: { value: vec4s(MAX_RIPPLES) }, // x, z, strength, age
  uLamps: { value: 0 },
  uLamp: { value: vec4s(MAX_LAMPS) }, // position, strength
  uDirect: { value: 0 }, // 1 when drawing tray pictures, which skip post-processing
};

// World.height() in physics.js has the same formula: change both together.
export const CLOTH = /* glsl */`
uniform int uN, uRings;
uniform vec4 uWell[${MAX_BODIES}], uRipple[${MAX_RIPPLES}];
float clothHeight(vec2 p) {
  float h = 0.;
  for (int i = 0; i < uN; i++) { vec2 d = p - uWell[i].xy; h -= uWell[i].z / (1. + dot(d, d) / (uWell[i].w * uWell[i].w)); }
  for (int i = 0; i < uRings; i++) {
    vec4 q = uRipple[i]; float d = length(p - q.xy), u = d - 17. * q.w;
    h += q.z * exp(-1.25 * q.w - u * u / 6.) * cos(1.5 * u) / (1. + .04 * d);
  }
  return h;
}`;

const NOISE = /* glsl */`
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float noise3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i), hash3(i+vec3(1,0,0)), f.x), mix(hash3(i+vec3(0,1,0)), hash3(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(hash3(i+vec3(0,0,1)), hash3(i+vec3(1,0,1)), f.x), mix(hash3(i+vec3(0,1,1)), hash3(i+vec3(1,1,1)), f.x), f.y), f.z); }`;

// Soft fabric light: a window overhead, red light bounced off the velvet, and every sun on the cloth.
const LIGHT = /* glsl */`
uniform int uLamps; uniform vec4 uLamp[${MAX_LAMPS}]; uniform float uDirect;
const vec3 WINDOW = vec3(.36, .82, .44);
const vec3 LAMP = vec3(1., .55, .22);
vec3 fabric(vec3 p, vec3 n, vec3 base, float fuzz, float gloss) {
  vec3 v = normalize(cameraPosition - p);
  vec3 l = mix(vec3(.34, .05, .10), vec3(.36, .33, .42), n.y * .5 + .5);
  l += vec3(1., .93, .86) * .95 * max(0., (dot(n, WINDOW) + .25) / 1.25);
  float s = pow(max(0., dot(n, normalize(WINDOW + v))), 60.) * .9;
  for (int i = 0; i < uLamps; i++) {
    vec3 d = uLamp[i].xyz - p; float q = dot(d, d); d /= sqrt(q);
    float f = uLamp[i].w / (1. + q * .022);
    l += LAMP * f * max(0., (dot(n, d) + .3) / 1.3);
    s += pow(max(0., dot(n, normalize(d + v))), 40.) * f * .5;
  }
  float rim = pow(1. - max(0., dot(n, v)), 3.);
  return base * l + (base * .5 + .12) * rim * fuzz * (.5 + l * .5) + s * gloss;
}
vec4 finish(vec3 c, float a) {
  if (uDirect > .5) { float m = max(c.r, max(c.g, c.b)), k = 1. - exp(-m * 1.5); c = mix(c * (k / max(m, 1e-4)), vec3(k), smoothstep(1.2, 5., m) * .55); }
  return vec4(c, a);
}`;

export const material = ({ vertex = '', body = '', head = '', frag, uniforms = {}, ...rest }) => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...uniforms },
  vertexShader: `${CLOTH}${NOISE}
    uniform float uTime, uClock; varying vec3 vP, vN, vL; varying vec2 vUv; ${vertex}
    void main() {
      vec3 p = position, n = normal; vec4 w; vUv = uv; vL = position;
      ${body || 'w = modelMatrix * vec4(p, 1.); vN = mat3(modelMatrix) * n;'}
      vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `${NOISE}${LIGHT}
    uniform float uTime, uClock; varying vec3 vP, vN, vL; varying vec2 vUv; ${head}
    void main() {
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      ${frag}
      #include <colorspace_fragment>
    }`,
  ...rest,
});

// --- The velvet ---------------------------------------------------------------------------------
export function makeCloth() {
  // Fine in the middle, coarse at the edge.
  const N = 280, R = 125, pos = new Float32Array((N + 1) ** 2 * 3), idx = [];
  const warp = (t) => R * (0.36 * t + 0.64 * t * t * t);
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k += 3) {
    pos[k] = warp(i / N * 2 - 1); pos[k + 2] = warp(j / N * 2 - 1);
    if (i < N && j < N) { const a = j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    uniforms: { ...shared, uKey: { value: new THREE.Vector4() } },
    vertexShader: `${CLOTH} varying vec3 vP;
      void main() { vec4 w = modelMatrix * vec4(position, 1.); w.y = clothHeight(w.xz); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${CLOTH}${NOISE}${LIGHT} varying vec3 vP;
      uniform vec4 uBall[${MAX_BODIES}], uKey; // uKey: the brightest sun, the one that casts shadows
      const float L = 4.6;
      void main() {
        vec2 p = vP.xz, g = vec2(0.), q = p; float shade = 1., contact = 1., hole = 0.;
        vec2 kd = p - uKey.xy; float kl = length(kd); kd /= max(kl, .001);
        for (int i = 0; i < uN; i++) {
          vec2 d = p - uWell[i].xy; float s2 = uWell[i].w * uWell[i].w, r2 = dot(d, d), f = 1. / (1. + r2 / s2);
          g += 2. * uWell[i].z * d / s2 * f * f;
          q += d * f * clamp(uWell[i].z * .22, -.35, 1.1);        // the quilting is drawn in toward weight
          vec4 b = uBall[i];
          if (b.w > .5) { if (r2 < b.z * b.z * .9) discard; hole = max(hole, smoothstep(b.z * 3.2, b.z, sqrt(r2))); continue; }
          contact *= 1. - .62 * exp(-r2 / (b.z * b.z * .75));
          vec2 o = b.xy - uKey.xy; float bl = length(o);
          if (uKey.w > 0. && bl > uKey.z + .5) {
            float t = dot(p - b.xy, o / bl), side = length(b.xy - uKey.xy - kd * dot(o, kd)), soft = b.z * (.25 + max(t, 0.) * .09);
            shade *= 1. - .78 * smoothstep(-b.z, b.z * .4, t) * smoothstep(b.z + soft, b.z - soft, side) * exp(-max(t, 0.) / (b.z * 9.)) * step(0., dot(kd, o));
          }
        }
        for (int i = 0; i < uRings; i++) {
          vec4 r = uRipple[i]; vec2 d = p - r.xy; float l = length(d) + .001, u = l - 17. * r.w;
          g += d / l * r.z * exp(-1.25 * r.w - u * u / 6.) * (-u / 3. * cos(1.5 * u) - 1.5 * sin(1.5 * u)) / (1. + .04 * l);
        }
        float far = length(vP - cameraPosition), px = length(fwidth(p));
        // diamond quilting: two sets of seams, each pulled tight by running stitches
        vec2 e = vec2(q.x + q.y, q.x - q.y) / L, c = fract(e) - .5, a = abs(c) * L * .7071;
        vec2 pinch = exp(-a * 1.5) * sign(c);
        vec2 puff = .34 * (pinch.x * vec2(1, 1) + pinch.y * vec2(1, -1));
        // nap: the pile leans in brushed patches and catches light differently
        float lean = noise(p * .19 + 7.) * .6 + noise(p * .8 + noise(p * .4) * 3.) * .4;
        float pile = noise(p * 23.) * .6 + hash(floor(p * 60.)) * .4; pile = mix(pile, .5, smoothstep(.01, .09, px));
        vec3 n = normalize(vec3(-g.x + puff.x + (lean - .5) * .5, 1., -g.y + puff.y + (pile - .5) * .35));
        vec3 v = normalize(cameraPosition - vP);
        vec3 deep = vec3(.060, .0015, .014), glow = vec3(.50, .008, .040);
        float ndv = max(0., dot(n, v)), sheen = pow(1. - ndv, 2.2) * (.55 + .9 * lean);
        vec3 light = vec3(.30, .26, .36) + vec3(.9, .82, .8) * max(0., dot(n, WINDOW)) * .52;
        for (int i = 0; i < uLamps; i++) {
          vec3 d = uLamp[i].xyz - vP; float r = dot(d, d); d /= sqrt(r);
          float s = i == 0 ? shade : 1.;
          light += LAMP * 1.25 * uLamp[i].w * s * (max(0., (dot(n, d) + .35) / 1.35)) / (1. + r * .0125);
        }
        vec3 col = mix(deep, glow, .30 + .35 * lean + .12 * pile) * light + glow * light * sheen * .75;
        col *= contact * (1. - .55 * max(pinch.x * sign(c.x), pinch.y * sign(c.y)) * .7);
        // stitches along the seams
        vec2 al = fract(e.yx * 9.) - .5;
        vec2 st = smoothstep(.085 + px, .055 - px * .2, a) * smoothstep(.33, .27, abs(al));
        float thread = max(st.x, st.y) * smoothstep(.32, .1, px);
        vec2 tw = abs(al) * 2.;
        col = mix(col, vec3(.62, .060, .075) * light * (.80 - .2 * max(st.x * tw.x, st.y * tw.y)), thread * .9);
        col *= 1. - hole * .85; col *= mix(1., .62, smoothstep(-1., -8., vP.y)) * (1. + .10 * clamp(vP.y, 0., 3.));   // folds are darker, crests lighter
        float edge = smoothstep(38., 112., length(p - vec2(cameraPosition.x, cameraPosition.z) * .35));
        col = mix(col, vec3(.030, .003, .012), edge);
        gl_FragColor = finish(col, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  return mesh;
}
