import * as THREE from 'three';

// Glow, film curve, vignette and a little grain.
const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pass = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv; ${frag}`, uniforms, depthTest: false, depthWrite: false });
const LEVELS = 5;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    this.down = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, opts));
    this.up = Array.from({ length: LEVELS - 1 }, () => new THREE.WebGLRenderTarget(1, 1, opts));
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.cam = new THREE.Camera();
    const tex = () => ({ value: null });
    this.shrink = pass(`uniform sampler2D a; uniform vec2 px; uniform float first; void main() {
      vec3 c = texture2D(a, vUv).rgb * 4.;
      c += texture2D(a, vUv + px).rgb + texture2D(a, vUv - px).rgb + texture2D(a, vUv + px * vec2(1,-1)).rgb + texture2D(a, vUv + px * vec2(-1,1)).rgb;
      c = min(c / 8., 12.); if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.75, 1.7, l); }
      gl_FragColor = vec4(c, 1.); }`, { a: tex(), px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.grow = pass(`uniform sampler2D a, b; uniform vec2 px; void main() {
      vec3 c = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) c += texture2D(a, vUv + px * vec2(x, y)).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.);
      gl_FragColor = vec4(c / 16. + texture2D(b, vUv).rgb, 1.); }`, { a: tex(), b: tex(), px: { value: new THREE.Vector2() } });
    this.last = pass(`uniform sampler2D a, b; uniform float t, aspect, flash; void main() {
      vec2 q = vUv - .5; vec3 c = texture2D(a, vUv).rgb + texture2D(b, vUv).rgb * .15;
      c *= 1. - .85 * smoothstep(.25, .95, length(q * vec2(min(aspect, 1.6), 1.) * .85));
      c *= 1. + vec3(5., 3., 2.) * flash;
      float m = max(c.r, max(c.g, c.b)), k = 1. - exp(-m * 1.5); c = mix(c * (k / max(m, 1e-4)), vec3(k), smoothstep(1.2, 5., m) * .55);
      c = c * c * (3. - 2. * c) * .30 + c * .70;
      c += (fract(sin(dot(gl_FragCoord.xy + t, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .012;
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`, { a: tex(), b: tex(), t: { value: 0 }, aspect: { value: 1 }, flash: { value: 0 } });
  }

  size(w, h) {
    this.main.setSize(w, h);
    this.down.forEach((r, i) => r.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    this.up.forEach((r, i) => r.setSize(this.down[i].width, this.down[i].height));
    this.last.uniforms.aspect.value = w / h;
  }

  draw(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.quad, this.cam); }

  render(scene, camera, time, flash) {
    this.renderer.setRenderTarget(this.main); this.renderer.render(scene, camera);
    let src = this.main;
    const s = this.shrink.uniforms, g = this.grow.uniforms, l = this.last.uniforms;
    this.down.forEach((r, i) => { s.a.value = src.texture; s.px.value.set(1 / src.width, 1 / src.height); s.first.value = i ? 0 : 1; this.draw(this.shrink, r); src = r; });
    for (let i = LEVELS - 2; i >= 0; i--) { g.a.value = src.texture; g.b.value = this.down[i].texture; g.px.value.set(1 / src.width, 1 / src.height); this.draw(this.grow, this.up[i]); src = this.up[i]; }
    l.a.value = this.main.texture; l.b.value = src.texture; l.t.value = time % 10; l.flash.value = flash;
    this.draw(this.last, null);
  }
}
