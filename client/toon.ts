// Option 2 for the table look (renderer comparison, public/compare.html): flat 2D.
// - a WebGL felt shader underneath (swirling paint, pixel steps, flashes),
// - a vector dealer whose arms are 2-bone IK chains and whose hands, hat and head ride damped springs,
// - cards that tween with overshoot and flip by squashing,
// - juice on the moments that matter: shake, flash, particles, pop text.
// Same View in, same coordinate frame (1280x720) as the 3D scene, so the two can be compared frame for frame.
import type { Card, Ev, View } from '../engine/types.ts';
import { SUITS, rankName } from '../engine/content.ts';

const W = 1280, H = 720, INK = '#1d1626', PAPER = '#fff8ec', GOLD = '#ffc94a', PINK = '#ff3b8a', TEAL = '#45e0c8';
const SEATC = ['#45e0c8', '#ffc94a', '#ff7ab0', '#a99bff'];
type C = CanvasRenderingContext2D;
type P = { x: number; y: number };

/** A damped spring toward a target: slightly bouncy, so things settle with a little overshoot. */
class Spring {
  x: number; y: number; vx = 0; vy = 0;
  constructor(p: P, public k = 170, public damp = 0.72) { this.x = p.x; this.y = p.y; }
  step(t: P, dt: number) {
    const c = 2 * Math.sqrt(this.k) * this.damp;
    this.vx += (this.k * (t.x - this.x) - c * this.vx) * dt; this.vy += (this.k * (t.y - this.y) - c * this.vy) * dt;
    this.x += this.vx * dt; this.y += this.vy * dt;
  }
  kick(vx: number, vy: number) { this.vx += vx; this.vy += vy; }
}
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp = (u: number) => u < 0 ? 0 : u > 1 ? 1 : u;
const ease = (u: number) => { u = clamp(u); return u * u * (3 - 2 * u); };
const back = (u: number) => { u = clamp(u); const s = 1.7; return 1 + (s + 1) * (u - 1) ** 3 + s * (u - 1) ** 2; }; // overshoot
const mix = (a: P, b: P, u: number): P => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) });

// ---- felt shader ----
const FRAG = `precision mediump float;
uniform vec2 res; uniform float t; uniform vec3 fc; uniform float fa;
void main() {
  vec2 px = floor(gl_FragCoord.xy / 3.0) * 3.0;            // chunky pixels
  vec2 uv = (px - 0.5 * res) / res.y; uv.y = -uv.y;
  float edge = -0.14 + 0.32 * uv.x * uv.x;                  // the table's far edge, curved
  vec2 w = uv * 2.2; float tt = t * 0.12;
  for (int i = 0; i < 4; i++) { float f = float(i); w += 0.32 * vec2(sin(w.y * 2.6 + tt + f), cos(w.x * 2.4 - tt * 1.3 + f * 1.7)); }
  float band = 0.5 + 0.5 * sin(length(w) * 3.4 - tt * 2.0);
  vec3 col;
  if (uv.y < edge) { // backdrop: deep velvet with soft folds
    float fold = 0.5 + 0.5 * sin(uv.x * 26.0 + sin(uv.y * 3.0 + tt) * 2.0);
    col = mix(vec3(0.16, 0.05, 0.10), vec3(0.30, 0.08, 0.16), fold * 0.6 + band * 0.2);
  } else {           // felt: two greens swirling
    col = mix(vec3(0.05, 0.27, 0.20), vec3(0.09, 0.40, 0.29), band);
    col *= 1.0 - 0.35 * smoothstep(0.0, 0.06, edge + 0.05 - uv.y + 0.05) * 0.0;
    col = mix(col, vec3(0.55, 0.32, 0.12), smoothstep(0.035, 0.0, abs(uv.y - edge - 0.018)));   // wooden rim
  }
  float v = 1.0 - 0.55 * dot(uv * vec2(0.8, 1.1), uv * vec2(0.8, 1.1));                       // vignette
  col *= v; col = mix(col, fc, fa * 0.55);
  col *= 0.94 + 0.06 * sin(gl_FragCoord.y * 1.6);                                              // faint scanlines
  gl_FragColor = vec4(col, 1.0);
}`;
class Felt {
  gl: WebGLRenderingContext; u: Record<string, WebGLUniformLocation | null> = {};
  constructor(public cv: HTMLCanvasElement) {
    const gl = cv.getContext('webgl', { antialias: false })!; this.gl = gl;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
    const p = gl.createProgram()!; gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['res', 't', 'fc', 'fa']) this.u[n] = gl.getUniformLocation(p, n);
  }
  draw(t: number, flash: number, fc: number[]) {
    const gl = this.gl; gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.uniform2f(this.u.res, this.cv.width, this.cv.height); gl.uniform1f(this.u.t, t / 1000); gl.uniform3f(this.u.fc, fc[0], fc[1], fc[2]); gl.uniform1f(this.u.fa, flash);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

// ---- drawing helpers ----
function rr(c: C, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function label(c: C, s: string, x: number, y: number, z: number, fill: string, stroke = INK, lw = 6) {
  c.font = `900 ${z}px "Arial Black", "Segoe UI Black", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineJoin = 'round'; c.strokeStyle = stroke; c.lineWidth = lw; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y);
}
/** A flat card: thick outline, offset shadow, big index. sx < 0 shows the back (a flip squashes through 0). */
function card(c: C, x: number, y: number, w: number, h: number, face: Card | null, rot = 0, sx = 1, opts: { glow?: string; dim?: boolean; lift?: number } = {}) {
  c.save(); c.translate(x, y - (opts.lift ?? 0)); c.rotate(rot);
  c.fillStyle = 'rgba(10,6,16,.35)'; rr(c, -w / 2 + 5, -h / 2 + 7, w, h, 9); c.fill(); // shadow stays unsquashed
  c.scale(Math.max(0.02, Math.abs(sx)), 1);
  const showFace = face && sx > 0;
  if (opts.glow) { c.shadowColor = opts.glow; c.shadowBlur = 22; }
  c.fillStyle = showFace ? PAPER : '#7a2340'; rr(c, -w / 2, -h / 2, w, h, 9); c.fill(); c.shadowBlur = 0;
  c.lineWidth = 3.5; c.strokeStyle = opts.glow ?? INK; c.stroke();
  if (showFace) {
    const red = face.s === 1 || face.s === 2, ink = red ? '#d8314f' : INK;
    c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `900 ${Math.round(h * 0.3)}px "Arial Black", system-ui, sans-serif`; c.fillText(rankName(face.r), 0, -h * 0.14);
    c.font = `${Math.round(h * 0.34)}px "Segoe UI Symbol", system-ui, sans-serif`; c.fillText(SUITS[face.s], 0, h * 0.2);
    if (face.fx === 'gilt') { c.strokeStyle = GOLD; c.lineWidth = 3; rr(c, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 6); c.stroke(); }
  } else {
    c.strokeStyle = '#f0b8c8'; c.lineWidth = 2; rr(c, -w / 2 + 6, -h / 2 + 6, w - 12, h - 12, 6); c.stroke();
    c.fillStyle = '#f0b8c8'; for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(0, i * h * 0.22, w * 0.11, 0, 7); c.fill(); }
  }
  if (opts.dim) { c.fillStyle = 'rgba(20,10,30,.55)'; rr(c, -w / 2, -h / 2, w, h, 9); c.fill(); }
  c.restore();
}
/** Two-bone IK: elbow position for an arm from s to target t, bending toward `side` (-1 left, 1 right). */
function elbow(s: P, t: P, l1: number, l2: number, side: number): [P, P] {
  let dx = t.x - s.x, dy = t.y - s.y; let d = Math.hypot(dx, dy); const max = l1 + l2 - 1;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; } const end = { x: s.x + dx, y: s.y + dy };
  const a = Math.atan2(dy, dx), cosA = clamp(((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d) + 1) / 2) * 2 - 1, b = Math.acos(cosA);
  return [{ x: s.x + l1 * Math.cos(a + side * b), y: s.y + l1 * Math.sin(a + side * b) }, end];
}

interface Fx { kind: 'pop' | 'bits' | 'fly'; t: number; ms: number; x: number; y: number; s?: string; c?: string; bits?: { x: number; y: number; vx: number; vy: number; r: number }[]; to?: P }

export class Toon {
  cv: HTMLCanvasElement; c: C; felt: Felt | null = null; names: string[] = [];
  v: View | null = null; at = 0; now = 0; last = 0;
  hands = [new Spring({ x: 560, y: 330 }, 150), new Spring({ x: 720, y: 330 }, 150)]; // dealer's left (screen left) and right
  head = new Spring({ x: 0, y: 0 }, 90, 0.5); hat = new Spring({ x: 0, y: 0 }, 120, 0.35); crew: Spring[] = [];
  flips = new Map<string, { t: number; from: Card | null; to: Card | null }>(); faces = new Map<string, Card | null>();
  flags: { key: string; t: number }[] = []; fx: Fx[] = []; shake = 0; flash = 0; flashC = rgb(PINK); mood = 0; moodT = 0; blink = 0; line = ''; lineT = -1e9;
  constructor(public root: HTMLElement) {
    const bg = document.createElement('canvas'); bg.style.cssText = 'position:absolute;inset:0;width:1280px;height:720px';
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:1280px;height:720px';
    root.append(bg, this.cv); this.c = this.cv.getContext('2d')!;
    try { this.felt = new Felt(bg); } catch (e) { console.warn('felt shader off', e); }
  }
  size(px: number, py: number) { for (const cv of this.root.querySelectorAll('canvas')) { cv.width = px; cv.height = py; } }
  set(v: View) { this.v = v; this.at = this.now; }
  // ---- where things sit ----
  slotP(i: number): P { const n = this.v?.slots.length ?? 5; return { x: W / 2 + (i - (n - 1) / 2) * 104, y: 322 }; }
  boardP(i: number): P { return { x: W / 2 + (i - 2) * 72, y: this.v?.phase === 'showdown' ? 222 : 452 }; }
  seatP(i: number): P { const n = this.v?.seats.length ?? 3; return { x: W / 2 + (i - (n - 1) / 2) * 340, y: 612 }; }
  playP(i: number): P { const s = this.seatP(i); return { x: s.x - 30 + (this.v?.seats[i].play ?? 0) * 60, y: s.y - 14 }; }
  rest(k: number): P { return { x: W / 2 + (k ? 330 : -330), y: 372 }; } // beside his row, not over it
  /** What the page should feel when the engine says something happened. */
  event(e: Ev) {
    const v = this.v; if (!v) return;
    if (e.t === 'cheat') {
      const key = e.s === 'board' ? 'b' + e.slot : e.s === 'muck' ? 'm' + e.slot : 's' + e.slot; this.flags.push({ key, t: this.now });
      this.shake = 16; this.flash = 1; this.flashC = rgb(PINK); this.mood = 1; this.moodT = this.now; this.say(['Hm?', 'Nothing to see.', 'Where were we?'][e.n % 3]);
      this.fx.push({ kind: 'pop', t: this.now, ms: 1900, x: W / 2, y: 120, s: 'MISSED IT!', c: PINK });
    }
    if (e.t === 'catch') {
      const ok = !!e.ok; this.flash = ok ? 0.9 : 0.5; this.flashC = rgb(ok ? TEAL : '#ff8a3b'); this.mood = ok ? -1 : 0.5; this.moodT = this.now;
      if (ok) { this.hat.kick(0, -900); this.head.kick(0, -260); this.burst(this.hands[1].x, this.hands[1].y, TEAL, 40); this.say('How dare— fine.'); }
      this.fx.push({ kind: 'pop', t: this.now, ms: 1500, x: this.seatP(e.seat).x, y: 520, s: ok ? 'CAUGHT HIM!' : 'WRONG CALL', c: ok ? TEAL : '#ff8a3b' });
    }
    if (e.t === 'swap' && (e.slot ?? -1) >= 0 && e.slot! < 100) { const a = this.slotP(e.slot!); this.fx.push({ kind: 'fly', t: this.now, ms: 520, x: a.x, y: a.y, to: this.seatP(e.seat), c: SEATC[e.seat] }); this.say('Was that there before?'); this.head.kick(140 * (e.seat - 1), 0); }
    if (e.t === 'board') this.head.kick(0, 120);
    if (e.t === 'result') { this.burst(W / 2, 300, v.won ? GOLD : PINK, 60); this.say(v.won ? 'Impossible.' : 'The House thanks you.'); }
  }
  say(s: string) { this.line = s; this.lineT = this.now; }
  burst(x: number, y: number, c: string, n: number) { this.fx.push({ kind: 'bits', t: this.now, ms: 1100, x, y, c, bits: Array.from({ length: n }, () => { const a = Math.random() * 6.28, s = 200 + Math.random() * 520; return { x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 260, r: 3 + Math.random() * 6 }; }) }); }
  /** Flip tracking: when what a spot shows changes, squash through the edge. */
  face(key: string, now: Card | null) {
    const was = this.faces.get(key); if (was === undefined) { this.faces.set(key, now); return { card: now, sx: now ? 1 : -1 }; }
    if ((was?.id ?? -1) !== (now?.id ?? -1)) { this.flips.set(key, { t: this.now, from: was, to: now }); this.faces.set(key, now); }
    const f = this.flips.get(key); if (!f) return { card: now, sx: now ? 1 : -1 };
    const u = (this.now - f.t) / 340; if (u >= 1) { this.flips.delete(key); return { card: now, sx: now ? 1 : -1 }; }
    const k = Math.cos(u * Math.PI); return u < 0.5 ? { card: f.from, sx: (f.from ? 1 : -1) * k } : { card: f.to, sx: (f.to ? 1 : -1) * -k };
  }
  // ---- per frame ----
  frame(t: number) {
    const dt = Math.min(0.05, (t - (this.last || t)) / 1000); this.last = t; this.now = t;
    const c = this.c, v = this.v, k = this.cv.width / W;
    this.shake *= 0.86; this.flash *= 0.93; if (this.now - this.moodT > 2600) this.mood *= 0.9;
    if (this.felt) this.felt.draw(t, this.flash, this.flashC);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake; c.setTransform(k, 0, 0, k, sx * k, sy * k);
    if (!v) return;
    const el = this.now - this.at, tl = v.tell, tu = tl ? clamp(1 - (tl.left - el) / tl.ms) : 0;
    // hand targets: rest, shuffle moves, tells
    const tg = [this.rest(0), this.rest(1)];
    const sw = v.swap; if (sw && (v.phase === 'shuffle' || v.phase === 'reveal')) { const u = clamp(1 - (sw.left - el) / sw.ms), a = this.slotP(sw.a), b = this.slotP(Math.max(0, Math.min(v.slots.length - 1, sw.b))); if (sw.kind === 'swap' || sw.kind === 'feint') { tg[0] = mix(a, b, ease(u)); tg[1] = mix(b, a, ease(u)); tg[0].y -= 40; tg[1].y -= 40; } else { tg[1] = { x: a.x, y: a.y - 30 }; } }
    let carry: P | null = null;
    if (tl && v.phase === 'live') {
      const lift = { x: W / 2 + 70, y: 250 }, cuff = { x: W / 2 + 40, y: 262 };
      const goal = tl.kind === 'cuff' ? this.slotP(tl.at) : tl.kind === 'board' ? this.boardP(tl.at) : tl.kind === 'muck' ? this.playP(tl.at) : { x: W / 2 + 6, y: 176 };
      if (tu < 0.3) tg[1] = mix(this.rest(1), lift, ease(tu / 0.3));
      else if (tl.kind === 'itch') { const w = Math.sin(this.now / 45) * 8; tg[1] = mix(lift, goal, ease((tu - 0.3) / 0.25)); tg[1].x += tu > 0.55 ? w : 0; }
      else { tg[0] = tu < 0.62 ? mix(this.rest(0), cuff, ease((tu - 0.3) / 0.2)) : mix(cuff, this.rest(0), ease((tu - 0.62) / 0.3)); tg[1] = tu < 0.62 ? mix(lift, { x: cuff.x + 24, y: cuff.y }, ease((tu - 0.3) / 0.2)) : mix({ x: cuff.x + 24, y: cuff.y }, goal, ease((tu - 0.62) / 0.38)); if (tu > 0.5) carry = tg[1]; }
    }
    this.hands.forEach((h, i) => h.step(tg[i], dt));
    // gaze: where his eyes go
    const gz = v.gaze, look = gz.to >= 0 && v.phase === 'live' ? this.seatP(gz.to) : tl ? tg[1] : { x: W / 2, y: 400 };
    const away = gz.kind === 'away' || gz.kind === 'lure';
    this.head.step({ x: clamp((look.x - W / 2) / 640 + 0.5) * 2 - 1, y: 0 }, dt); this.hat.step({ x: 0, y: 0 }, dt);
    this.dealer(c, look, away);
    this.table(c, v);
    // arms over the table, hands over the cards
    const sh = [{ x: W / 2 - 92, y: 238 }, { x: W / 2 + 92, y: 238 }];
    this.hands.forEach((h, i) => this.arm(c, sh[i], h, i ? 1 : -1, i === 1 && carry ? true : false));
    this.crewHands(c, v, el);
    this.effects(c);
    if (this.now - this.lineT < 2600) this.bubble(c, this.line);
  }
  dealer(c: C, look: P, away: boolean) {
    const hx = W / 2 + this.head.x * 26, hy = 150 + Math.sin(this.now / 900) * 3 + this.head.y * 0.04, m = this.mood;
    // body
    c.fillStyle = '#2a2035'; c.strokeStyle = INK; c.lineWidth = 4; c.beginPath(); c.moveTo(W / 2 - 150, 300); c.quadraticCurveTo(W / 2 - 140, 214, W / 2 - 60, 206); c.lineTo(W / 2 + 60, 206); c.quadraticCurveTo(W / 2 + 140, 214, W / 2 + 150, 300); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = PAPER; c.beginPath(); c.moveTo(W / 2 - 34, 208); c.lineTo(W / 2, 290); c.lineTo(W / 2 + 34, 208); c.fill(); c.stroke();
    c.fillStyle = '#d8314f'; c.beginPath(); c.moveTo(W / 2, 222); c.lineTo(W / 2 - 26, 208); c.lineTo(W / 2 - 26, 236); c.closePath(); c.moveTo(W / 2, 222); c.lineTo(W / 2 + 26, 208); c.lineTo(W / 2 + 26, 236); c.closePath(); c.fill(); c.stroke();
    // head
    c.save(); c.translate(hx, hy); c.rotate(this.head.x * 0.08 + (away ? 0.06 : 0));
    c.fillStyle = '#f2c9a4'; c.beginPath(); c.ellipse(0, 0, 58, 64, 0, 0, 7); c.fill(); c.stroke();
    // eyes follow the look target; blink now and then; wide when caught, smug when he got away with it
    const ex = clamp((look.x - hx) / 500 + 0.5) * 12 - 6, ey = clamp((look.y - hy) / 400 + 0.5) * 8 - 3;
    if (this.now > this.blink + 3800 + (this.blink % 1700)) this.blink = this.now; const bl = this.now - this.blink < 120;
    const eh = m < -0.3 ? 15 : m > 0.3 ? 5 : 11;
    for (const s of [-1, 1]) {
      c.fillStyle = PAPER; c.beginPath(); c.ellipse(s * 22, -10, 14, bl ? 1.5 : eh, 0, 0, 7); c.fill(); c.stroke();
      if (!bl) { c.fillStyle = INK; c.beginPath(); c.arc(s * 22 + ex, -10 + ey * (eh / 11), 5, 0, 7); c.fill(); }
      c.lineWidth = 5; c.beginPath(); c.moveTo(s * 10, -30 - (m < -0.3 ? 10 : 0) + (m > 0.3 ? 4 : 0) * s); c.lineTo(s * 36, -32 - (m < -0.3 ? 10 : 0) - (m > 0.3 ? 6 : 0)); c.stroke(); c.lineWidth = 4;
    }
    c.fillStyle = '#e8a888'; c.beginPath(); c.ellipse(0, 10, 10, 12, 0, 0, 7); c.fill(); c.stroke(); // nose
    // mustache: curls up when smug, droops when caught
    const curl = m > 0.3 ? -16 : m < -0.3 ? 14 : -4 + Math.sin(this.now / 400) * 2;
    c.fillStyle = INK; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(0, 22); c.quadraticCurveTo(s * 22, 14, s * 44, 26 + curl); c.quadraticCurveTo(s * 26, 34, 0, 30); c.fill(); }
    // hat on its own spring: it jumps when he is caught
    c.translate(0, -56 + Math.min(0, this.hat.y * 0.06)); c.rotate(this.hat.y * -0.0004);
    c.fillStyle = '#2a2035'; rr(c, -62, -8, 124, 16, 8); c.fill(); c.stroke(); rr(c, -40, -84, 80, 80, 10); c.fill(); c.stroke();
    c.fillStyle = '#d8314f'; c.fillRect(-40, -26, 80, 14); c.strokeRect(-40, -26, 80, 14);
    c.restore();
  }
  table(c: C, v: View) {
    const live = ['live', 'showdown'].includes(v.phase), flagged = (key: string) => this.flags.some(f => f.key === key && this.now - f.t < 4500);
    // his row
    v.slots.forEach((s, i) => {
      const p = this.slotP(i); let { x, y } = p; const sw = v.swap; let lift = 0;
      if (sw && (sw.kind === 'swap' || sw.kind === 'feint') && (sw.a === i || sw.b === i)) { const u = clamp(1 - (sw.left - (this.now - this.at)) / sw.ms), o = this.slotP(sw.a === i ? sw.b : sw.a), k = sw.kind === 'feint' ? Math.sin(u * Math.PI) * 0.5 : ease(u); x = lerp(p.x, o.x, k); lift = Math.sin(clamp(u) * Math.PI) * 50; }
      const f = this.face('s' + i, s.face), his = v.phase === 'reveal' && s.his, dec = (v.phase === 'reveal' || v.phase === 'showdown') && s.his === false;
      const pulse = 0.5 + 0.5 * Math.sin(this.now / 160);
      card(c, x, y, 76, 106, f.card, Math.sin(this.now / 700 + i) * 0.03, f.sx, { glow: flagged('s' + i) ? PINK : his ? `rgba(255,201,74,${0.6 + 0.4 * pulse})` : undefined, dim: dec, lift });
      if (flagged('s' + i)) this.bang(c, x + 38, y - 53);
    });
    // board
    v.board.forEach((b, i) => {
      const p = this.boardP(i), f = this.face('b' + i, b), used = v.phase === 'showdown' && !!b && !!v.house?.used.includes(b.id);
      card(c, p.x, p.y, 58, 82, f.card, 0, f.sx, { glow: flagged('b' + i) ? PINK : used ? GOLD : undefined, lift: used ? 12 + Math.sin(this.now / 200 + i) * 3 : 0 });
      if (flagged('b' + i)) this.bang(c, p.x + 29, p.y - 41);
    });
    // seats
    v.seats.forEach((s, i) => {
      const p = this.seatP(i); c.fillStyle = 'rgba(20,10,30,.55)'; rr(c, p.x - 120, p.y - 66, 240, 118, 18); c.fill(); c.lineWidth = 3; c.strokeStyle = SEATC[i]; c.stroke();
      label(c, (this.names[i] ?? 'Seat ' + (i + 1)) + (i === v.you ? ' (you)' : ''), p.x, p.y + 36, 17, SEATC[i], INK, 4);
      s.hand.forEach((h, k) => { const f = this.face('h' + i + '.' + k, h), play = k === s.play; card(c, p.x - 30 + k * 60, p.y - 14, 52, 72, f.card, (k - 0.5) * 0.12, f.sx, { lift: play ? 14 : 0, dim: !play && live, glow: flagged('m' + i) && play ? PINK : undefined }); if (flagged('m' + i) && play) this.bang(c, p.x - 30 + k * 60 + 26, p.y - 64); });
    });
    // showdown result
    if (v.phase === 'showdown' && v.house && v.crew) {
      const u = back((this.now - this.at) / 400 + 1);
      label(c, v.house.hand + '  ' + v.house.total, W / 2, 168 + 0 * u, 26, PAPER);
      label(c, v.crew.hand + '  ' + v.crew.total, W / 2, 520, 26, TEAL);
      if (v.won !== null) label(c, v.won ? 'CREW WINS' : 'HOUSE WINS', W / 2, 370, 54, v.won ? GOLD : PINK, INK, 10);
    }
  }
  bang(c: C, x: number, y: number) { const s = 1 + 0.15 * Math.sin(this.now / 90); c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = PINK; c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 15, 0, 7); c.fill(); c.stroke(); label(c, '!', 0, 1, 20, PAPER, INK, 3); c.restore(); }
  arm(c: C, s: P, h: Spring, side: number, carry: boolean) {
    const [e, end] = elbow(s, h, 150, 140, side > 0 ? -1 : 1);
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = INK; c.lineWidth = 34; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(e.x, e.y); c.lineTo(end.x, end.y); c.stroke();
    c.strokeStyle = '#2a2035'; c.lineWidth = 27; c.stroke();
    const a = Math.atan2(end.y - e.y, end.x - e.x);
    c.save(); c.translate(end.x, end.y); c.rotate(a - Math.PI / 2);
    c.fillStyle = PAPER; c.strokeStyle = INK; c.lineWidth = 4; rr(c, -17, -14, 34, 14, 5); c.fill(); c.stroke(); // cuff
    if (carry) card(c, 4, 30, 30, 42, null, 0.3, -1);
    c.fillStyle = PAPER; c.beginPath(); c.ellipse(0, 18, 19, 21, 0, 0, 7); c.fill(); c.stroke(); // white glove
    for (let f = -1.5; f <= 1.5; f++) { c.beginPath(); c.ellipse(f * 9, 38, 5.5, 9, 0, 0, 7); c.fill(); c.stroke(); }
    c.restore();
  }
  crewHands(c: C, v: View, el: number) {
    v.seats.forEach((s, i) => {
      if (!this.crew[i]) this.crew[i] = new Spring(this.seatP(i), 220, 0.65);
      const r = s.reach, home = this.seatP(i), goal = r ? (r.slot >= 100 ? this.boardP(r.slot - 100) : this.slotP(r.slot)) : home;
      const p = r ? mix(home, goal, ease(r.p + el / 2000)) : home; this.crew[i].step(p, 1 / 60);
      if (!r && Math.hypot(this.crew[i].x - home.x, this.crew[i].y - home.y) < 20) return;
      const h = this.crew[i]; c.strokeStyle = INK; c.lineWidth = 18; c.lineCap = 'round'; c.beginPath(); c.moveTo(home.x, home.y + 60); c.quadraticCurveTo(home.x, h.y + 60, h.x, h.y + 18); c.stroke();
      c.strokeStyle = SEATC[i]; c.lineWidth = 12; c.stroke(); c.fillStyle = SEATC[i]; c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.arc(h.x, h.y, 15, 0, 7); c.fill(); c.stroke();
    });
  }
  effects(c: C) {
    this.fx = this.fx.filter(f => this.now - f.t < f.ms);
    for (const f of this.fx) {
      const u = (this.now - f.t) / f.ms;
      if (f.kind === 'pop') { const s = back(u * 4) * (u > 0.8 ? 1 - (u - 0.8) * 5 : 1), wob = Math.sin(this.now / 40) * (1 - u) * 0.06; c.save(); c.translate(f.x, f.y); c.rotate(wob); c.scale(s, s); label(c, f.s!, 0, 0, 52, f.c!, INK, 10); c.restore(); }
      if (f.kind === 'bits') { const dt = (this.now - f.t) / 1000; c.fillStyle = f.c!; for (const b of f.bits!) { const x = b.x + b.vx * dt, y = b.y + b.vy * dt + 700 * dt * dt; c.globalAlpha = 1 - u; c.beginPath(); c.arc(x, y, b.r * (1 - u * 0.5), 0, 7); c.fill(); } c.globalAlpha = 1; }
      if (f.kind === 'fly') { const k = back(u), x = lerp(f.x, f.to!.x, k), y = lerp(f.y, f.to!.y, k) - Math.sin(u * Math.PI) * 140; card(c, x, y, 50, 70, null, u * 6.28, -1, { glow: f.c }); }
    }
  }
  bubble(c: C, s: string) {
    const u = back((this.now - this.lineT) / 260), x = W / 2 + 190, y = 96; c.save(); c.translate(x, y); c.scale(u, u);
    c.font = '700 20px Georgia, serif'; const w = c.measureText(s).width + 36;
    c.fillStyle = PAPER; c.strokeStyle = INK; c.lineWidth = 4; rr(c, -w / 2, -24, w, 48, 16); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-w / 2 + 20, 18); c.lineTo(-w / 2 - 6, 40); c.lineTo(-w / 2 + 40, 22); c.fill(); c.stroke();
    c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, 1); c.restore();
  }
}
