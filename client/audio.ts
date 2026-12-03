// Procedural sound only.
let ctx: AudioContext | null = null, out: GainNode, muted = localStorage.getItem('lf-mute') === '1', timer = 0, step = 0, tense = 0;
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; localStorage.setItem('lf-mute', muted ? '1' : '0'); if (ctx) out.gain.value = muted ? 0 : 0.5; return muted; }
export function tension(k: number) { tense = k; }
export function unlock() {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = muted ? 0 : 0.5; out.connect(ctx.destination);
  const bass = [55, 55, 65.4, 73.4, 49, 49, 55, 58.3]; // a slow lounge walk that tightens while hands are on the table
  const tick = () => { if (ctx && !document.hidden) { tone(bass[step % 8], 0.5, 'triangle', 0.1); if (step % 2) noise(0.04, 6000, 0.03); if (step % 8 === 4) tone(220 * (tense ? 1.06 : 1), 1.2, 'sine', 0.03); step++; } timer = window.setTimeout(tick, tense ? 330 : 520); };
  window.clearTimeout(timer); tick();
}
export function tone(f: number, d: number, type: OscillatorType = 'sine', g = 0.2, to = f, at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
  a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + 0.008); a.gain.exponentialRampToValueAtTime(0.0008, t + d); o.connect(a).connect(out); o.start(t); o.stop(t + d + 0.02);
}
export function noise(d: number, f: number, g: number, at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * d), ctx.sampleRate), x = b.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length);
  const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), a = ctx.createGain(); s.buffer = b; q.type = 'bandpass'; q.frequency.value = f; a.gain.value = g; s.connect(q).connect(a).connect(out); s.start(t);
}
export const sfx = {
  swap: () => noise(0.18, 1800, 0.35), flip: () => noise(0.07, 3000, 0.3), reach: () => tone(180, 0.3, 'sine', 0.12, 260),
  steal: () => { noise(0.1, 2600, 0.4); [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.15, f, i * 0.06)); },
  caught: () => { tone(220, 0.9, 'sawtooth', 0.2, 55); noise(0.4, 400, 0.6); tone(233, 0.9, 'square', 0.06, 60); },
  fooled: () => { tone(660, 0.16, 'triangle', 0.12, 880); }, noped: () => tone(170, 0.3, 'square', 0.06, 130), look: () => tone(95, 0.16, 'sine', 0.12),
  secret: () => { tone(880, 0.5, 'sine', 0.12, 1320); tone(1320, 0.6, 'sine', 0.07, 1760, 0.1); },
  ping: () => tone(1200, 0.12, 'sine', 0.1), win: () => { for (let i = 0; i < 14; i++) tone(400 * 2 ** (i / 7), 0.22, 'triangle', 0.11, 420 * 2 ** (i / 7), i * 0.06); for (let i = 0; i < 18; i++) noise(0.05, 5000 + Math.random() * 3000, 0.25, i * 0.05); },
  lose: () => [330, 311, 294, 220].forEach((f, i) => tone(f, 0.5, 'triangle', 0.14, f * 0.97, i * 0.2)),
  crank: () => { for (let i = 0; i < 6; i++) noise(0.04, 1200, 0.5, i * 0.09); }, pull: (r: number) => { for (let i = 0; i <= 2 + r * 2; i++) tone(440 * 1.122 ** (i * 2), 0.35, r > 1 ? 'sawtooth' : 'triangle', 0.09, 440 * 1.122 ** (i * 2), i * 0.07); },
  /** Showdown count: a chip clink that climbs with each card, a thump for the bonus, a ring for the multiplier. */
  count: (k: number, side: number) => { const f = (side ? 300 : 520) * 2 ** (k / 12); tone(f, 0.12, 'triangle', 0.13, f * 1.02); noise(0.03, 5200, 0.12); },
  bonus: () => { tone(110, 0.25, 'sine', 0.25, 70); noise(0.08, 900, 0.3); }, mult: () => { tone(660, 0.5, 'triangle', 0.12, 990); tone(990, 0.6, 'sine', 0.08, 1320, 0.05); },
  tick: () => tone(900, 0.04, 'square', 0.04), click: () => noise(0.03, 2500, 0.3),
};
