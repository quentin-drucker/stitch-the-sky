// A music box and a sewing room, all synthesized.
let ac, out, wet, noise, muted = false, lastPluck = 0;
const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: any two notes sound good together
export const note = (i) => 196 * 2 ** (Math.floor(i / 5) + SCALE[((i % 5) + 5) % 5] / 12);

/** Browsers only allow sound after a click, so this is called from one. */
export function wake() {
  if (ac) { if (ac.state === 'suspended' && !document.hidden) ac.resume(); return; }
  ac = new AudioContext();
  out = ac.createGain(); out.gain.value = muted ? 0 : 0.8;
  const comp = ac.createDynamicsCompressor(); out.connect(comp).connect(ac.destination);
  const n = ac.sampleRate, room = ac.createBuffer(2, n * 2.6, n);
  for (let c = 0; c < 2; c++) { const d = room.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.4; }
  const verb = ac.createConvolver(); verb.buffer = room; wet = ac.createGain(); wet.gain.value = 0.5; wet.connect(verb).connect(out);
  noise = ac.createBuffer(1, n * 2, n); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function mute(m) { muted = m; if (ac) out.gain.setTargetAtTime(m ? 0 : 0.8, ac.currentTime, 0.05); }
export function sleep(s) { if (ac) s ? ac.suspend() : ac.resume(); }

const ready = () => ac && ac.state === 'running';
function chain(vol, pan = 0, send = 0.6) {
  const g = ac.createGain(), p = ac.createStereoPanner(), w = ac.createGain();
  g.gain.value = 0; p.pan.value = Math.max(-0.9, Math.min(0.9, pan)); w.gain.value = send;
  g.connect(p); p.connect(out); p.connect(w); w.connect(wet);
  return { g, hit(at, decay) { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, at + decay); } };
}
function tone(f, f2, vol, decay, { type = 'sine', pan, send, at = 0 } = {}) {
  if (!ready()) return;
  const t = ac.currentTime + at, c = chain(vol, pan, send), o = ac.createOscillator();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + decay * 0.7);
  o.connect(c.g); c.hit(t, decay); o.start(t); o.stop(t + decay);
}
function brush(freq, freq2, vol, decay, q = 1, pan = 0) {
  if (!ready()) return;
  const t = ac.currentTime, c = chain(vol, pan, 0.3), s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noise; s.loop = true; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(freq2, t + decay);
  s.connect(f).connect(c.g); c.hit(t, decay); s.start(t, Math.random()); s.stop(t + decay);
}

/** One tine of the music box. */
export function pluck(i, vol = 0.2, pan = 0, at = 0) {
  if (!ready()) return;
  const now = performance.now(); if (!at && now - lastPluck < 45) return; lastPluck = now;
  const f = note(i);
  tone(f, f, vol, 1.9, { pan, at }); tone(f * 2, f * 2, vol * 0.32, 0.9, { pan, at }); tone(f * 5.4, f * 5.4, vol * 0.12, 0.16, { pan, at });
}
export const place = (pan) => { tone(210, 90, 0.35, 0.22, { pan }); brush(1800, 500, 0.12, 0.12, 1, pan); };
export const fling = (power, pan) => { brush(500, 2600, 0.10 + 0.2 * power, 0.3, 2.5, pan); tone(140, 420, 0.12 * power, 0.2, { type: 'triangle', pan }); };
export const thump = (size, pan) => { tone(130 - 50 * size, 34, 0.35 + 0.4 * size, 0.35 + 0.5 * size, { pan }); brush(900, 160, 0.2 + 0.25 * size, 0.18 + 0.3 * size, 0.8, pan); };
export const gulp = (pan) => { tone(620, 38, 0.32, 0.75, { pan }); brush(1600, 90, 0.2, 0.6, 3, pan); };
export const boing = (pan) => { tone(170, 330, 0.22, 0.28, { pan, type: 'triangle' }); };
export const tick = (pan) => tone(1900 + Math.random() * 1600, 1500, 0.035, 0.06, { pan });
export const shake = () => { brush(240, 2400, 0.5, 0.8, 0.9); tone(90, 40, 0.4, 0.7); };
export const rip = () => { brush(3200, 120, 0.6, 1.4, 0.7); tone(180, 26, 0.7, 2.2); };

// A soft hum that climbs while a body is being wound bigger.
let hum;
export function winding(level) { // 0..1, or null to stop
  if (level === null) { if (hum) { hum.g.gain.setTargetAtTime(0, ac.currentTime, 0.04); hum.o.stop(ac.currentTime + 0.3); hum = null; } return; }
  if (!ready()) return;
  if (!hum) { const c = chain(0, 0, 0.4), o = ac.createOscillator(); o.type = 'triangle'; o.connect(c.g); o.start(); c.g.gain.setTargetAtTime(0.07, ac.currentTime, 0.1); hum = { g: c.g, o }; }
  hum.o.frequency.setTargetAtTime(110 * 2 ** (level * 1.6), ac.currentTime, 0.03);
}
