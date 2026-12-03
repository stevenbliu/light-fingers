// The four distraction minigames. The server scores raw inputs; this only draws and collects them.
import type { MgView } from '../engine/types.ts';
import { trick } from '../engine/content.ts';
import { sfx } from './audio.ts';
const MW = 620, MH = 150, HELP: Record<string, string> = { needle: 'Space or click: stop it in the zone', beat: 'Space or click: on the beat', arrows: 'Arrow keys, in order', pop: 'Click every chip' };
export class MiniGame {
  private c: CanvasRenderingContext2D; private id = 0; private t0 = 0; private stepT = 0; private i = -1; private sentStep = -1; private marks: { i: number; ok: boolean; t: number }[] = []; private flash = 0; private good = true;
  g: MgView | null = null;
  constructor(public cv: HTMLCanvasElement, private send: (i: number, x: number) => void) {
    cv.width = MW * 2; cv.height = MH * 2; this.c = cv.getContext('2d')!;
    cv.addEventListener('pointerdown', e => { if (!this.g) return; e.preventDefault(); const r = cv.getBoundingClientRect(); this.tap((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
    addEventListener('keydown', e => {
      const g = this.g; if (!g || e.repeat) return;
      const a = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].indexOf(e.key);
      if (g.kind === 'arrows' && a >= 0) { e.preventDefault(); this.input(a); }
      if ((g.kind === 'needle' || g.kind === 'beat') && e.key === ' ') { e.preventDefault(); this.press(); }
    });
  }
  set(g: MgView | null) {
    const now = performance.now(); this.g = g; this.cv.hidden = !g; if (!g) { this.i = -1; return; }
    if (g.id !== this.id) { this.id = g.id; this.t0 = now; this.i = -1; this.sentStep = -1; this.marks = []; }
    if (g.i !== this.i) { this.i = g.i; this.stepT = now; }
  }
  /** A press at (u, v) on the game (0..1 across and down), from the panel or from the tray in the 3D scene; null off the tray. */
  tap(u: number | null, v: number | null) {
    const g = this.g; if (!g) return false;
    if (g.kind === 'pop') { if (u === null || v === null) return false; const s = g.steps[g.i]; this.input(Math.hypot(u * MW - s.p * MW, v * MH - s.q * MH) <= s.w + 5 ? 1 : 0); } else if (g.kind !== 'arrows') this.press(); else return false;
    return true;
  }
  step(ok: boolean) { this.marks.push({ i: this.i, ok, t: performance.now() }); this.flash = 1; this.good = ok; ok ? sfx.ping() : sfx.noped(); }
  private needle(t: number) { const s = this.g!.steps[this.g!.i], u = ((t - this.t0) / s.q) % 2; return u < 1 ? u : 2 - u; }
  private press() { const t = performance.now(); this.input(this.g!.kind === 'needle' ? this.needle(t) : t - this.t0); }
  private input(x: number) { const g = this.g!; if (this.sentStep >= g.i) return; this.sentStep = g.i; this.send(g.i, x); }
  frame(t: number) {
    const g = this.g; if (!g) return; const c = this.c; c.setTransform(2, 0, 0, 2, 0, 0); c.clearRect(0, 0, MW, MH);
    c.fillStyle = '#0e3b2d'; c.beginPath(); c.roundRect(1, 1, MW - 2, MH - 2, 12); c.fill(); c.save(); c.clip(); c.strokeStyle = 'rgba(232,200,120,.13)'; c.lineWidth = 1; for (let k = -6; k < 40; k++) { c.beginPath(); c.moveTo(k * 18, 0); c.lineTo(k * 18 - 60, MH); c.stroke(); } c.restore(); c.beginPath(); c.roundRect(1, 1, MW - 2, MH - 2, 12); this.flash *= 0.9; c.strokeStyle = this.flash > 0.1 ? (this.good ? '#45e0c8' : '#ff5d6c') : '#7fb59c'; c.lineWidth = 1.5 + this.flash * 4; c.stroke();
    const tx = (s: string, x: number, y: number, z: number, col: string, al: CanvasTextAlign = 'left') => { c.font = `600 ${z}px Georgia, serif`; c.textAlign = al; c.textBaseline = 'middle'; c.fillStyle = col; c.fillText(s, x, y); };
    if (g.kind !== 'pop' || g.i === 0) { tx(trick(g.trick).name, 16, 18, 15, '#ffc94a'); tx(HELP[g.kind], MW - 16, 18, 14, '#b9d4c6', 'right'); }
    const el = t - this.t0, st = g.steps[g.i]; if (!st) return;
    for (let k = 0; k < g.n; k++) { const m = this.marks.find(q => q.i === k); c.fillStyle = m ? (m.ok ? '#45e0c8' : '#ff5d6c') : k === g.i ? '#e9e4d0' : '#33493f'; c.beginPath(); c.arc(MW / 2 + (k - (g.n - 1) / 2) * 20, MH - 13, 5, 0, 7); c.fill(); }
    if (g.kind === 'needle') {
      const x0 = 40, w = MW - 80; c.fillStyle = '#1c302a'; c.beginPath(); c.roundRect(x0, 52, w, 44, 8); c.fill(); c.fillStyle = '#2f8f7c'; c.fillRect(x0 + (st.p - st.w) * w, 52, st.w * 2 * w, 44); c.fillStyle = '#45e0c8'; c.fillRect(x0 + (st.p - st.w * 0.35) * w, 52, st.w * 0.7 * w, 44);
      const x = x0 + this.needle(t) * w; c.fillStyle = '#fff'; c.fillRect(x - 2, 42, 4, 64);
    }
    if (g.kind === 'beat') {
      const x0 = 110; c.strokeStyle = '#ffc94a'; c.lineWidth = 3; c.beginPath(); c.arc(x0, 76, 24, 0, 7); c.stroke(); c.strokeStyle = '#33493f'; c.lineWidth = 2; c.beginPath(); c.moveTo(x0 + 26, 76); c.lineTo(MW - 16, 76); c.stroke();
      g.steps.forEach((s, k) => { if (k < g.i) return; const x = x0 + (s.p - el) * 0.28; if (x < 20 || x > MW - 16) return; c.fillStyle = k === g.i ? '#45e0c8' : '#8fbfa6'; c.beginPath(); c.arc(x, 76, 15, 0, 7); c.fill(); });
    }
    if (g.kind === 'arrows') {
      g.steps.forEach((s, k) => { const x = MW / 2 + (k - (g.n - 1) / 2) * 74, on = k === g.i, m = this.marks.find(q => q.i === k); c.save(); c.translate(x, 72); c.rotate(s.p * Math.PI / 2); c.fillStyle = m ? (m.ok ? '#2f8f7c' : '#8f2f40') : on ? '#ffc94a' : '#44594f'; c.beginPath(); for (const [a, b] of [[0, -24], [20, 0], [8, 0], [8, 22], [-8, 22], [-8, 0], [-20, 0]]) c.lineTo(a, b); c.fill(); c.restore(); });
      c.fillStyle = '#ffc94a'; c.fillRect(40, 112, (MW - 80) * Math.max(0, 1 - (t - this.stepT) / st.limit), 5);
    }
    if (g.kind === 'pop') {
      const left = Math.max(0, 1 - (t - this.stepT) / st.limit), x = st.p * MW, y = st.q * MH; c.fillStyle = '#ffc94a'; c.beginPath(); c.arc(x, y, st.w, 0, 7); c.fill(); c.strokeStyle = '#8a5a00'; c.lineWidth = 2; c.setLineDash([6, 5]); c.beginPath(); c.arc(x, y, st.w - 5, 0, 7); c.stroke(); c.setLineDash([]); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, st.w + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); c.stroke();
    }
  }
}
