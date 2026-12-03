// Canvas look: everything is engraved like a banknote; bright ink only where something matters.
import type { Card, Score, SwapView, View } from '../engine/types.ts';
import { FX_TEXT, SUITS, rankName } from '../engine/content.ts';
import { boss, SLEEVE, BOARD } from '../engine/powers.ts';
import { isStill, settings, suitInk, type Quality } from './settings.ts';
export const W = 1280, H = 720, CW = 88, CH = 124, ROW = 306, BY = 414, BK = 0.6;
export const boardX = (i: number) => W / 2 + (i - 2) * 66;
export const SEAT = ['#45e0c8', '#ffc94a', '#ff7ab0', '#a99bff'];
/** Calm motion (no shake, bursts or sway): the player's setting, or the system's. Live: changes with the setting. */
export let still = isStill();
export function setStill(b: boolean) { still = b; }
type C = CanvasRenderingContext2D;
interface Bit { x: number; y: number; vx: number; vy: number; a: number; c: string; life: number }
interface Fly { x0: number; y0: number; x1: number; y1: number; t: number; card: Card | null }
export const ease = (u: number) => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);

export function rose(c: C, x: number, y: number, R: number, k: number, color: string, rot = 0, layers = 4, amp = 0.22) {
  c.strokeStyle = color; c.lineWidth = 0.8;
  for (let l = 0; l < layers; l++) {
    c.beginPath(); const s = 1 - l * 0.16;
    for (let i = 0; i <= 110; i++) { const a = i / 110 * Math.PI * 2, r = R * s * (1 - amp + amp * Math.cos(k * a + l * 0.8)); const px = x + r * Math.cos(a + rot), py = y + r * Math.sin(a + rot); i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.stroke();
  }
}
export function rr(c: C, x: number, y: number, w: number, h: number, r: number) { c.beginPath(); c.roundRect(x, y, w, h, r); }
export function text(c: C, s: string, x: number, y: number, z: number, color: string, al: CanvasTextAlign = 'center', f = 'Georgia, serif') { c.font = `600 ${z}px ${f}`; c.textAlign = al; c.textBaseline = 'middle'; c.fillStyle = color; c.fillText(s, x, y); }

const cache = new Map<string, HTMLCanvasElement>();
export function art(card: Card | null) {
  const key = card ? `${card.r}.${card.s}.${card.fx}.${card.up ?? 0}.${settings.four ? 4 : 2}` : 'back'; let cv = cache.get(key); if (cv) return cv;
  cv = document.createElement('canvas'); cv.width = CW * 3; cv.height = CH * 3; const c = cv.getContext('2d')!; c.scale(3, 3); cache.set(key, cv);
  if (!card) {
    c.fillStyle = '#12352b'; rr(c, 1, 1, CW - 2, CH - 2, 8); c.fill(); c.strokeStyle = '#7fb59c'; c.lineWidth = 1.2; c.stroke(); rr(c, 5, 5, CW - 10, CH - 10, 5); c.lineWidth = 0.5; c.stroke();
    c.save(); rr(c, 5, 5, CW - 10, CH - 10, 5); c.clip(); c.strokeStyle = '#2c6a55'; c.lineWidth = 0.6;
    for (let j = -2; j < 22; j++) { c.beginPath(); for (let x = 0; x <= CW; x += 2) c.lineTo(x, j * 7 + 4 * Math.sin(x * 0.16 + j)); c.stroke(); }
    c.restore(); rose(c, CW / 2, CH / 2, 30, 9, '#8fd0b2', 0, 5); rose(c, CW / 2, CH / 2, 13, 5, '#d8f0dc', 0, 2);
    return cv;
  }
  const ink = suitInk(card.s), paper = card.fx === 'gilt' ? '#ffe08a' : card.fx === 'curse' ? '#d9b9d8' : card.fx === 'echo' ? '#bfeee6' : '#f1ecd9';
  c.fillStyle = paper; rr(c, 1, 1, CW - 2, CH - 2, 8); c.fill(); c.strokeStyle = ink; c.lineWidth = 1.2; c.stroke(); rr(c, 4, 4, CW - 8, CH - 8, 5); c.lineWidth = 0.4; c.stroke();
  const face = card.r > 10; rose(c, CW / 2, CH / 2 + 4, face ? 35 : 30, face ? card.r + 4 : card.r + 2, ink + (face ? '99' : '55'), 0, face ? 6 : 4);
  c.fillStyle = paper; c.beginPath(); c.arc(CW / 2, CH / 2 + 4, 21, 0, 7); c.fill();
  text(c, SUITS[card.s], CW / 2, CH / 2 + 5, 38, ink, 'center', 'Arial, sans-serif');
  text(c, rankName(card.r), 8, 18, 25, ink, 'left'); text(c, SUITS[card.s], 17, 38, 17, ink, 'center', 'Arial, sans-serif');
  c.save(); c.translate(CW, CH); c.rotate(Math.PI); text(c, rankName(card.r), 8, 18, 25, ink, 'left'); text(c, SUITS[card.s], 17, 38, 17, ink, 'center', 'Arial, sans-serif'); c.restore();
  if (card.fx) { c.fillStyle = ink; rr(c, 34, 8, 47, 18, 4); c.fill(); text(c, FX_TEXT[card.fx], 57.5, 17.5, 12.5, paper); }
  if (card.up) { c.fillStyle = '#1d6b4f'; rr(c, 8, CH - 25, 34, 18, 4); c.fill(); text(c, '+' + card.up, 25, CH - 15.5, 13, '#eafff5'); }
  return cv;
}

/** One beat of the showdown count. side 0 crew, 1 house. at/dur: count-clock ms. */
/** seat, win: Hold'em, whose hand this is and whether it beats his. m: the combo multiplier. */
export interface Beat { side: 0 | 1; kind: 'card' | 'bonus' | 'mult' | 'combo' | 'verdict'; id: number; pts: number; at: number; dur: number; seat?: number; win?: boolean; m?: number }
/** What the count has shown so far. stage per side: 0 nothing, 1 counting cards, 2 hand bonus in, 3 multiplier in (total shown). */
export interface Tally { key: string; crew: number; house: number; cs: number; hs: number; i: number; n: number; done: boolean; rate: number; lifted: number }
const pts = (c: Card) => c.r * (c.fx === 'echo' ? 2 : 1) + (c.up ?? 0);
const back = (u: number) => { const k = 1.9; u = Math.min(1, Math.max(0, u)); return 1 + (k + 1) * (u - 1) ** 3 + k * (u - 1) ** 2; }; // overshoot
export const COUNT = { card: 340, bonus: 620, mult: 700, lead: 700, gap: 450 };
const BOSS_PETALS = ['veil', 'auditor', 'hawk', 'metronome', 'magpie', 'whisper', 'juggler', 'collector', 'bouncer'];
export class Scene {
  v: View | null = null; names: string[] = []; hover = -1; line = ''; lineT = 0;
  protected c: C; protected bits: Bit[] = []; protected flies: Fly[] = []; protected bubbles: { seat: number; s: string; t: number; good: boolean | null }[] = [];
  protected flip: number[] = []; protected faces: (Card | null)[] = []; protected eye = { x: W / 2, y: ROW }; protected shake = 0; protected flash = 0; protected flashC = '#fff';
  protected sw: (SwapView & { t: number }) | null = null; protected hands = [{ x: 420, y: 205 }, { x: 860, y: 205 }]; protected last = 0; protected dark = 0;
  constructor(protected cv: HTMLCanvasElement) { this.c = cv.getContext('2d')!; }
  // ---- showdown count: crew cards one by one, hand bonus, multiplier; then the House the same way; then the verdict ----
  protected cnt: { key: string; beats: Beat[]; t: number; rate: number; last: number; end: number; fired: number } | null = null;
  tally: Tally | null = null;
  /** Called once per beat as the count reaches it (sound, effects). */
  onBeat: ((b: Beat, v: View) => void) | null = null;
  /** Speed the count up (x4); a second call jumps to the end. False when there is nothing left to count. */
  hurry() { const c = this.cnt; if (!c || c.t >= c.end) return false; if (c.rate < 2) c.rate = 4; else c.t = c.end; return true; }
  counting() { const c = this.cnt; return !!c && this.v?.phase === 'showdown' && c.t < c.end; }
  private plan(v: View) {
    const beats: Beat[] = []; let at = COUNT.lead; const find = (id: number) => [...v.board, ...v.slots.map(s => s.face), ...v.sleeve, ...v.seats.flatMap(s => s.hand)].find(c => c?.id === id) ?? null;
    if (v.rules === 'holdem' && v.hands && v.house && v.combo) { // his hand sets the bar, then each player, then the crew combo
      const one = (side: 0 | 1, s: Score, seat?: number, win?: boolean) => {
        for (const id of s.used) { const c = find(id); beats.push({ side, kind: 'card', id, pts: c ? pts(c) : 0, at, dur: COUNT.card, seat }); at += COUNT.card * (side ? 1 : 0.8); }
        beats.push({ side, kind: 'bonus', id: -1, pts: s.bonus, at, dur: COUNT.bonus, seat }); at += COUNT.bonus * 0.8;
        beats.push({ side, kind: 'mult', id: -1, pts: s.total, at, dur: COUNT.mult, seat, win }); at += COUNT.mult;
      };
      one(1, v.house); at += COUNT.gap;
      v.hands.forEach((s, i) => { one(0, s, i, s.str > v.house!.str); at += COUNT.gap / 2; });
      if (v.won) { beats.push({ side: 0, kind: 'combo', id: -1, pts: v.crew?.total ?? 0, at, dur: COUNT.mult, m: v.combo.mult }); at += COUNT.mult + 200; }
      beats.push({ side: v.won ? 0 : 1, kind: 'verdict', id: -1, pts: 0, at, dur: 900 });
      return { beats, end: at + 1 };
    }
    ([[0, v.crew], [1, v.house]] as const).forEach(([side, s], k) => {
      if (!s) return; if (k) at += COUNT.gap;
      for (const id of s.used) { const c = find(id); beats.push({ side, kind: 'card', id, pts: c ? pts(c) : 0, at, dur: COUNT.card }); at += COUNT.card; }
      beats.push({ side, kind: 'bonus', id: -1, pts: s.bonus, at, dur: COUNT.bonus }); at += COUNT.bonus;
      beats.push({ side, kind: 'mult', id: -1, pts: s.total, at, dur: COUNT.mult }); at += COUNT.mult;
    });
    beats.push({ side: v.won ? 0 : 1, kind: 'verdict', id: -1, pts: 0, at, dur: 900 });
    return { beats, end: at + 1 };
  }
  protected countStep(t: number) {
    const v = this.v; if (!v || v.phase !== 'showdown' || !v.crew || !v.house) { this.tally = null; if (v?.phase !== 'showdown') this.cnt = null; return; }
    const key = `${v.level}.${v.rnd}`;
    if (this.cnt?.key !== key) { const b = this.plan(v); this.cnt = { key, beats: b.beats, end: b.end, t: 0, rate: 1, last: t, fired: 0 }; }
    const c = this.cnt; c.t = Math.min(c.end, c.t + Math.max(0, Math.min(2000, t - c.last)) * c.rate); c.last = t;
    while (c.fired < c.beats.length && c.beats[c.fired].at <= c.t) { const b = c.beats[c.fired++]; this.onBeat?.(b, v); }
    let crew = 0, house = 0, cs = 0, hs = 0, lifted = 0, bank = 0; const on = c.beats.slice(0, c.fired);
    if (v.rules === 'holdem') for (const b of on) { // players add up: a hand counts while shown, then stays only if it beat him
      if (b.side === 1) { if (b.kind === 'card') { lifted++; house += b.pts; hs = 1; } if (b.kind === 'bonus') { house += b.pts; hs = 2; } if (b.kind === 'mult') { house = b.pts; hs = 3; } continue; }
      if (b.kind === 'card') { lifted++; crew += b.pts; cs = Math.max(cs, 1); } if (b.kind === 'bonus') { crew += b.pts; cs = Math.max(cs, 2); }
      if (b.kind === 'mult') { bank += b.win ? b.pts : 0; crew = bank; cs = 3; } if (b.kind === 'combo') { crew = b.pts; cs = 3; }
    } else for (const b of on) { const side = b.side === 0; if (b.kind === 'card') { lifted++; if (side) { crew += b.pts; cs = 1; } else { house += b.pts; hs = 1; } } if (b.kind === 'bonus') { if (side) { crew += b.pts; cs = 2; } else { house += b.pts; hs = 2; } } if (b.kind === 'mult') { if (side) { crew = b.pts; cs = 3; } else { house = b.pts; hs = 3; } } }
    this.tally = { key, crew, house, cs, hs, i: c.fired, n: c.beats.length, done: c.t >= c.end, rate: c.rate, lifted };
  }
  /** Count-clock age of the newest card beat for this card (-1 before it is counted). */
  protected beatAge(id: number) { const c = this.cnt; if (!c || this.v?.phase !== 'showdown') return -1; let a = -1; for (let k = 0; k < c.fired; k++) { const b = c.beats[k]; if (b.kind === 'card' && b.id === id) a = c.t - b.at; } return a; }
  counted(id: number) { return this.beatAge(id) >= 0; }
  /** Screen lift (px) for a counted card: a quick hop, then it hovers a little. */
  protected liftPx(id: number) { const a = this.beatAge(id); if (a < 0) return 0; const u = a / 520; return u < 0.35 ? Math.sin(u / 0.35 * Math.PI / 2) * 22 : 6 + 16 * (1 - ease((u - 0.35) / 0.65)); }
  /** Where a card sits on screen at the showdown (his row, his sleeve, the board, a crewmate's played card). */
  protected cardSpot(id: number) {
    const v = this.v!; const b = v.board.findIndex(c => c?.id === id); if (b >= 0) return { x: boardX(b), y: 206, w: CW * BK, h: CH * BK };
    const s = v.slots.findIndex(q => q.face?.id === id); if (s >= 0) return { x: this.slotX(s), y: ROW, w: CW, h: CH };
    const q = v.sleeve.findIndex(c => c.id === id); if (q >= 0) return { x: 1180 + q * 14, y: ROW + q * 10, w: CW, h: CH };
    for (let i = 0; i < v.seats.length; i++) { const k = v.seats[i].hand.findIndex(c => c.id === id); if (k >= 0) return { x: this.seatX(i) - 110 + k * 46 + 21, y: 492 + 29.5 - 8, w: 42, h: 59 }; }
    return null;
  }
  /** The count drawn over the table: the card being counted glows and its points pop up from it. */
  protected countFx(c: C, t: number) {
    const k = this.cnt, v = this.v; if (!k || !v || v.phase !== 'showdown') return; void t;
    for (let i = 0; i < k.fired; i++) {
      const b = k.beats[i], age = k.t - b.at;
      if (b.kind === 'mult' && b.seat !== undefined && age < 1800) { // Hold'em: each hand lands as a score, or is beaten
        const x = this.seatX(b.seat), u = age / 1800, z = 26 * back(Math.min(1, age / 300)); c.globalAlpha = u > 0.75 ? (1 - u) / 0.25 : 1;
        if (b.win) { c.lineWidth = 5; c.strokeStyle = '#0b1411'; c.font = `700 ${z}px Georgia, serif`; c.textAlign = 'center'; c.strokeText('+' + b.pts, x, 438 - ease(u) * 20); text(c, '+' + b.pts, x, 438 - ease(u) * 20, z, '#ffc94a'); }
        else { c.strokeStyle = '#ff5d6c'; c.lineWidth = 6; c.beginPath(); c.moveTo(x - 40, 480); c.lineTo(x + 40, 556); c.moveTo(x + 40, 480); c.lineTo(x - 40, 556); c.stroke(); text(c, 'beaten', x, 438, z * 0.75, '#ff8a98'); }
        c.globalAlpha = 1; continue;
      }
      if (b.kind === 'combo' && age < 2200) { const u = age / 2200, z = 64 * back(Math.min(1, age / 380)); c.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1; c.lineWidth = 8; c.strokeStyle = '#0b1411'; c.font = `700 ${z}px Georgia, serif`; c.textAlign = 'center'; c.strokeText('×' + b.m, W / 2, 330); text(c, '×' + b.m, W / 2, 330, z, '#ffc94a'); text(c, 'crew combo', W / 2, 372, 20, '#e8dcb0'); c.globalAlpha = 1; continue; }
      if (b.kind !== 'card' || age > 1100) continue; const p = this.cardSpot(b.id); if (!p) continue;
      const u = age / 1100, col = b.side ? '#ff9a7a' : '#7cf0dc', lift = this.liftPx(b.id) * (p.w < 50 ? 1 : 0);
      if (age < b.dur * 1.4) { c.globalAlpha = 1 - age / (b.dur * 1.4); c.strokeStyle = col; c.lineWidth = 4; rr(c, p.x - p.w / 2 - 5, p.y - p.h / 2 - 5 - lift, p.w + 10, p.h + 10, 9); c.stroke(); c.globalAlpha = 1; }
      const z = 30 * (u < 0.15 ? 0.6 + 0.4 * ease(u / 0.15) * 1.25 : 1.1 - 0.1 * ease((u - 0.15) / 0.2)); c.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1;
      c.lineWidth = 5; c.strokeStyle = '#0b1411'; c.font = `700 ${z}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; const y = p.y - p.h / 2 - 22 - lift - ease(u) * 34; c.strokeText('+' + b.pts, p.x, y); text(c, '+' + b.pts, p.x, y, z, col, 'center'); c.globalAlpha = 1;
    }
  }
  armed = false; // Switcheroo waiting for a target
  give = -1; // Hold'em: which of your cards he gets if you swap
  canPick() { const v = this.v; if (!v || v.phase !== 'live') return false; const m = v.seats[v.you]; return m.powers.includes('pick') && m.off !== 'pick' && !v.spent.includes('pick'); }
  slotX(i: number, n = this.v?.slots.length ?? 5) { if (i === SLEEVE) return 1192; const d = Math.min(132, 980 / n); return W / 2 + (i - (n - 1) / 2) * d; }
  seatX(i: number, n = this.v?.seats.length ?? 3) { return W / 2 + (i - (n - 1) / 2) * Math.min(290, 1200 / n); }
  /** Spots he changed behind your back: slot, BOARD + i, or -10 - seat for a crew card. Drawn as a pulsing alarm for a few seconds. */
  flags: { slot: number; t: number; ms: number }[] = [];
  flag(slot: number, ms = 4500) { this.flags = this.flags.filter(f => f.slot !== slot); this.flags.push({ slot, t: performance.now(), ms }); }
  protected flags2d(c: C, t: number) {
    const v = this.v; if (!v || !['live', 'showdown'].includes(v.phase)) { this.flags = []; return; }
    this.flags = this.flags.filter(f => t - f.t < f.ms);
    for (const f of this.flags) {
      let x: number, y: number, w = CW, h = CH; if (f.slot <= -10) { const i = -10 - f.slot, s = v.seats[i]; if (!s) continue; x = this.seatX(i) - 110 + (v.rules === 'holdem' ? s.hand.reduce((b, q, j) => q.r < s.hand[b].r ? j : b, 0) : s.play) * 46 + 21; y = 512 - 8; w = 42; h = 59; } else { const p = this.spotAt(f.slot); x = p.x; y = p.y; if (f.slot >= BOARD) { w *= BK; h *= BK; } }
      const u = (t - f.t) / f.ms, a = u < 0.8 ? 1 : (1 - u) / 0.2, pulse = 0.5 + 0.5 * Math.sin(t * 0.018);
      c.globalAlpha = a; c.strokeStyle = '#ff3b8a'; c.lineWidth = 3 + 3 * pulse; rr(c, x - w / 2 - 6, y - h / 2 - 6, w + 12, h + 12, 8); c.stroke();
      c.fillStyle = '#ff3b8a'; c.beginPath(); c.arc(x + w / 2 + 4, y - h / 2 - 4, 13 + 2 * pulse, 0, 7); c.fill(); text(c, '!', x + w / 2 + 4, y - h / 2 - 3, 19, '#fff', 'center', 'Arial, sans-serif'); c.globalAlpha = 1;
    }
  }
  /** Where a reach target sits on screen: his row, the board or his sleeve. */
  spotAt(slot: number) { return slot >= BOARD ? { x: boardX(slot - BOARD), y: this.v?.phase === 'showdown' ? 206 : BY } : { x: this.slotX(slot), y: slot === SLEEVE ? ROW + 60 : ROW }; }
  /** Index of the card in your own hand under a point, or -1. */
  handAt(x: number, y: number) { const v = this.v; if (!v) return -1; const sx = this.seatX(v.you); for (let k = 0; k < v.seats[v.you].hand.length; k++) { const px = sx - 110 + k * 46; if (x >= px && x <= px + 42 && y >= 492 && y <= 562) return k; } return -1; }
  slotAt(x: number, y: number) { const v = this.v; if (v?.phase === 'live') for (let i = 0; i < 5; i++) if (v.board[i] && Math.abs(x - boardX(i)) < CW * BK / 2 + 3 && Math.abs(y - BY) < CH * BK / 2 + 4) return BOARD + i; if (this.canPick() && Math.abs(x - 1192) < 62 && Math.abs(y - ROW - 60) < 62) return SLEEVE; const n = this.v?.slots.length ?? 0; for (let i = 0; i < n; i++) if (Math.abs(x - this.slotX(i)) < CW / 2 + 4 && Math.abs(y - ROW) < CH / 2 + 8) return i; return -1; }
  say(s: string) { this.line = s; this.lineT = performance.now(); }
  bubble(seat: number, s: string, good: boolean | null = null) { this.bubbles = this.bubbles.filter(b => b.seat !== seat); this.bubbles.push({ seat, s, t: performance.now(), good }); }
  fly(slot: number, seat: number, card: Card | null) { this.flies.push({ x0: this.slotX(slot), y0: ROW, x1: this.seatX(seat), y1: 520, t: performance.now(), card }); this.burst(this.slotX(slot), ROW, SEAT[seat], 14); }
  /** Draw the minigame canvas inside the scene (3D: a tray on the felt). False: keep the DOM panel. */
  mgAttach(_cv: HTMLCanvasElement) { return false; }
  /** Where a screen-layout point lands on the minigame tray (0..1 across and down), or null. */
  mgHit(_x: number, _y: number): { u: number; v: number } | null { return null; }
  setQuality(_q: Quality) { /* the flat table has one quality */ }
  refreshCards() { /* the flat table redraws its cards every frame */ }
  hit(color: string, k: number) { this.flash = 1; this.flashC = color; if (!still) this.shake = k; }
  blackout() { this.dark = 1; }
  burst(x: number, y: number, c: string, n: number, up = 5) { if (still) return; for (let i = 0; i < n; i++) this.bits.push({ x, y, vx: (Math.random() - 0.5) * 9, vy: -Math.random() * up - 1, a: Math.random() * 6, c, life: 1 }); }
  chips(n: number) { for (let i = 0; i < n; i++) setTimeout(() => this.burst(200 + Math.random() * 880, 420, Math.random() < 0.6 ? '#ffc94a' : '#45e0c8', 3, 9), i * 22); }
  set(v: View) {
    if (v.swap && v.swap.n !== this.sw?.n) this.sw = { ...v.swap, t: performance.now() - (v.swap.ms - v.swap.left) };
    if (v.phase !== 'shuffle' && v.phase !== 'live') this.sw = null;
    if (!this.v || v.slots.length !== this.v.slots.length || v.rnd !== this.v.rnd || v.level !== this.v.level || v.tick < this.v.tick) { this.flip = v.slots.map(() => 0); this.faces = v.slots.map(() => null); }
    this.v = v;
  }
  frame(t: number) {
    const c = this.c, dt = Math.min(50, t - this.last) / 16.7; this.last = t; const v = this.v;
    const k = this.cv.width / W; c.setTransform(k, 0, 0, k, 0, 0); c.fillStyle = '#0b1411'; c.fillRect(0, 0, W, H);
    this.shake *= 0.86 ** dt; this.flash *= 0.9 ** dt; this.dark *= 0.985 ** dt;
    c.save(); c.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    this.room(c, t); this.croupier(c, t, dt);
    if (v) { this.cone(c, t); this.cards(c, t, dt); this.croupierHands(c, t, dt); this.secret(c, t); this.sleeve(c, t); this.board2d(c); this.seats(c); this.reaches(c); this.flying(c, t); this.flags2d(c, t); }
    this.countStep(t); if (v) this.countFx(c, t); this.parts(c, dt); this.talk(c, t);
    if (this.dark > 0.05) { c.fillStyle = `rgba(0,0,0,${this.dark * 0.72})`; c.fillRect(-20, -20, W + 40, H + 40); }
    if (this.flash > 0.03) { c.globalAlpha = this.flash * (still ? 0.08 : 0.2); c.fillStyle = this.flashC; c.fillRect(-20, -20, W + 40, H + 40); c.globalAlpha = 1; }
    c.restore();
  }
  protected room(c: C, t: number) {
    c.lineWidth = 0.7; for (let j = 0; j < 30; j++) { c.strokeStyle = j < 8 ? '#15251f' : '#1a2e27'; c.beginPath(); for (let x = 0; x <= W; x += 16) c.lineTo(x, j * 25 + 10 * Math.sin(x * 0.012 + j * 0.6 + t * 0.00015) + 5 * Math.sin(x * 0.03 - j)); c.stroke(); }
    const g = c.createRadialGradient(W / 2, 250, 60, W / 2, 330, 720); g.addColorStop(0, 'rgba(90,170,130,.20)'); g.addColorStop(0.6, 'rgba(20,50,40,.05)'); g.addColorStop(1, 'rgba(0,0,0,.65)'); c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.strokeStyle = '#3c6b58'; c.lineWidth = 1.4; c.fillStyle = 'rgba(16,48,38,.75)'; c.beginPath(); c.ellipse(W / 2, 400, 640, 220, 0, 0, 7); c.fill(); c.stroke(); c.lineWidth = 0.6; for (let i = 1; i < 4; i++) { c.beginPath(); c.ellipse(W / 2, 400, 640 - i * 7, 220 - i * 5, 0, 0, 7); c.stroke(); }
  }
  protected target() {
    const g = this.v?.gaze; if (!g || this.v!.phase !== 'live') return { x: W / 2, y: ROW };
    return g.to < 0 ? { x: W / 2, y: ROW } : { x: this.seatX(g.to), y: 520 };
  }
  protected croupier(c: C, t: number, dt: number) {
    const v = this.v, g = v?.gaze, live = v?.phase === 'live', tg = this.target();
    const sp = 1 - 0.8 ** dt; this.eye.x += (tg.x - this.eye.x) * sp; this.eye.y += (tg.y - this.eye.y) * sp;
    const lure = live && g!.kind === 'lure', away = live && g!.kind === 'away', heat = v?.heat ?? 0;
    const b = boss(v?.boss ?? null), ink = b ? b.ink : heat > 12 ? '#d7708a' : heat > 5 ? '#c9b77b' : '#86b59f';
    c.strokeStyle = ink; c.lineWidth = 1;
    for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(W / 2, 36 - i * 3, 190 - i * 5, 16, 0, Math.PI * 0.02, Math.PI * 0.98); c.stroke(); }
    for (let i = 0; i < 7; i++) { c.beginPath(); c.moveTo(W / 2 - 110 + i * 3, 0); c.lineTo(W / 2 - 100 + i * 3, 30); c.moveTo(W / 2 + 110 - i * 3, 0); c.lineTo(W / 2 + 100 - i * 3, 30); c.stroke(); }
    for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(W / 2 - 60 - i * 3, 190 + i); c.quadraticCurveTo(W / 2, 172 + i * 5 + Math.sin(t * 0.0012 + i) * 1.5, W / 2 + 60 + i * 3, 190 + i); c.stroke(); }
    const eyes = b?.id === 'hawk' ? [-1, 1, -2.1, 2.1] : [-1, 1], petals = b ? 6 + BOSS_PETALS.indexOf(b.id) * 2 : 14;
    for (const q of eyes) {
      const s = Math.sign(q), ex = W / 2 + q * 92, ey = 106, wide = away || lure ? 1.06 : 1;
      rose(c, ex, ey, 58 * wide, petals, ink, t * 0.00008 * s, 5, 0.16);
      c.fillStyle = '#0b1411'; c.beginPath(); c.ellipse(ex, ey, 31, 24 * wide, 0, 0, 7); c.fill(); c.strokeStyle = '#e9e4d0'; c.lineWidth = 1.4; c.stroke();
      const dx = this.eye.x - ex, dy = this.eye.y - ey, d = Math.hypot(dx, dy) || 1; let px = ex + dx / d * 17, py = ey + dy / d * 11;
      if (lure) px += Math.sin(t * 0.045) * (Math.sin(t * 0.006) > 0.1 ? 4.5 : 0.5);
      const ic = live ? (g!.kind === 'look' ? '#ff5d6c' : g!.kind === 'moving' ? '#e9e4d0' : '#45e0c8') : '#ffc94a';
      rose(c, px, py, 11, 8, ic, -t * 0.001, 3); c.fillStyle = ic; c.beginPath(); c.arc(px, py, 4, 0, 7); c.fill();
      c.strokeStyle = ink; c.lineWidth = 2; const br = away || lure ? -8 : Math.min(9, heat); c.beginPath(); c.moveTo(ex - 42 * s, ey - 44 - br * 0.4); c.lineTo(ex + 42 * s, ey - 50 - br * 0.2); c.stroke();
    }
  }
  protected cone(c: C, t: number) {
    const v = this.v!; if (v.phase !== 'live') return; const g = v.gaze; if (g.kind === 'moving') return;
    const col = g.kind === 'look' ? '255,93,108' : '69,224,200', a = g.kind === 'lure' && Math.sin(t * 0.05) > 0.6 ? 0.04 : 0.13;
    const wd = g.to < 0 ? 470 : 110, y = g.to < 0 ? ROW + 70 : 560; const gr = c.createLinearGradient(0, 120, 0, y); gr.addColorStop(0, `rgba(${col},${a * 1.4})`); gr.addColorStop(1, `rgba(${col},${a * 0.35})`); c.fillStyle = gr;
    c.beginPath(); c.moveTo(W / 2 - 80, 120); c.lineTo(W / 2 + 80, 120); c.lineTo(this.eye.x + wd, y); c.lineTo(this.eye.x - wd, y); c.fill();
    if (g.kind === 'away' && v.away > 0) { c.strokeStyle = '#45e0c8'; c.lineWidth = 6; c.beginPath(); c.arc(this.eye.x, 500, 0.1, 0, 7); c.stroke(); c.lineWidth = 5; c.beginPath(); c.moveTo(W / 2 - 150, 198); c.lineTo(W / 2 - 150 + 300 * Math.min(1, v.away / 4500), 198); c.stroke(); }
  }
  protected moving() { const s = this.sw; return s && (s.kind === 'swap' || s.kind === 'feint') ? s : null; }
  protected pos(i: number, t: number) {
    const s = this.moving(), x = this.slotX(i); if (!s || (i !== s.a && i !== s.b)) return { x, y: ROW, z: 0 };
    const u = (t - s.t) / s.ms; if (u >= 1 || u < 0) return { x, y: ROW, z: 0 };
    const o = this.slotX(i === s.a ? s.b : s.a), p = s.kind === 'feint' ? 0.46 * Math.sin(Math.PI * ease(u)) : ease(u);
    return { x: x + (o - x) * p, y: ROW + (i === s.a ? -1 : 1) * Math.sin(Math.PI * Math.min(1, p)) * 62, z: i === s.a ? 2 : 1 };
  }
  protected cards(c: C, t: number, dt: number) {
    const v = this.v!, n = v.slots.length, order = [...Array(n).keys()].map(i => ({ i, ...this.pos(i, t) })).sort((a, b) => a.z - b.z);
    for (const { i, x, y } of order) {
      const s = v.slots[i]; if (s.taken) { c.strokeStyle = '#3f6a59'; c.lineWidth = 1; c.setLineDash([4, 5]); rr(c, x - CW / 2, y - CH / 2, CW, CH, 8); c.stroke(); c.setLineDash([]); continue; }
      const face = s.face ?? (v.peek?.slot === i ? v.peek.card : null), want = face ? 1 : 0; if (face) this.faces[i] = face;
      this.flip[i] = (this.flip[i] ?? 0) + (want - (this.flip[i] ?? 0)) * (1 - 0.82 ** dt); const f = this.flip[i], sx = Math.max(0.03, Math.abs(Math.cos(f * Math.PI)));
      const hot = v.phase === 'live' && this.hover === i, win = face && this.counted(face.id), up = hot ? -6 : face ? -this.liftPx(face.id) : 0;
      c.fillStyle = 'rgba(0,0,0,.35)'; rr(c, x - CW / 2 * sx + 4, y - CH / 2 + 8, CW * sx, CH, 8); c.fill();
      c.drawImage(art(f > 0.5 ? this.faces[i] : null), x - CW / 2 * sx, y - CH / 2 + up, CW * sx, CH);
      if (hot || win || s.only) { c.strokeStyle = win ? '#ffc94a' : s.only ? SEAT[v.you] : '#fff'; c.lineWidth = win || s.only ? 3 : 2; rr(c, x - CW / 2 - 2, y - CH / 2 - 2 + up, CW + 4, CH + 4, 10); c.stroke(); }
      if (this.armed && v.phase === 'live') { c.strokeStyle = '#ffc94a'; c.lineWidth = 2 + Math.sin(t * 0.01); rr(c, x - CW / 2 - 3, y - CH / 2 - 3, CW + 6, CH + 6, 10); c.stroke(); }
      if (s.only) text(c, 'only you', x, y - CH / 2 - 16, 15, SEAT[v.you]);
      if (s.covered) { this.hand(c, x, y - 34, '#d8e6d8', Math.PI / 2, 1.5); text(c, 'covered', x, y + 40, 14, '#ffc94a'); }
      if (v.phase === 'live') text(c, String(i + 1), x, y + CH / 2 + 14, 14, '#8fb3a2');
      const ps = v.pings.filter(p => p.slot === i); ps.forEach((p, k) => {
        const px = x + (k - (ps.length - 1) / 2) * 27, py = y - CH / 2 + 4; c.fillStyle = SEAT[p.seat]; c.beginPath(); c.arc(px, py, 13, 0, 7); c.fill();
        text(c, p.mark === 1 ? '★' : p.mark === 2 ? '✕' : SUITS[p.mark - 3], px, py + 1, 17, '#0b1411', 'center', 'Arial, sans-serif');
      });
    }
    if (this.canPick()) { const hot = this.hover === SLEEVE, y = ROW + 60; c.fillStyle = '#1a2923'; c.strokeStyle = hot ? '#fff' : '#c9b77b'; c.lineWidth = hot ? 3 : 1.5; rr(c, 1140, y - 46, 104, 92, 14); c.fill(); c.stroke(); for (let k = 0; k < 8; k++) { c.beginPath(); c.moveTo(1146, y - 38 + k * 11); c.lineTo(1238, y - 38 + k * 11); c.lineWidth = 0.5; c.stroke(); } text(c, 'his sleeve', 1192, y, 17, '#ffc94a'); text(c, 'hold to pick', 1192, y + 62, 14, '#b9d4c6'); }
    if (v.sleeve.length) { text(c, 'up his sleeve', 1180, ROW - 78, 15, '#ffc94a'); v.sleeve.forEach((s, k) => { const l = this.liftPx(s.id); c.drawImage(art(s), 1180 - CW / 2 + k * 14, ROW - CH / 2 + k * 10 - l, CW, CH); if (this.counted(s.id)) { c.strokeStyle = '#ffc94a'; c.lineWidth = 3; rr(c, 1178 - CW / 2 + k * 14, ROW - CH / 2 - 2 + k * 10, CW + 4, CH + 4, 10); c.stroke(); } }); }
  }
  protected croupierHands(c: C, t: number, dt: number) {
    const s = this.sw, u = s ? (t - s.t) / s.ms : 2, on = s && s.kind !== 'sleeve' && u < 1;
    let tg = [{ x: 380 + Math.sin(t * 0.001) * 6, y: 208 }, { x: 900 - Math.sin(t * 0.0011) * 6, y: 208 }];
    if (on && this.moving()) { const a = this.pos(s.a, t), b = this.pos(s.b, t); tg = (a.x < b.x ? [a, b] : [b, a]).map(p => ({ x: p.x, y: p.y - 48 })); }
    else if (on) { const x = this.slotX(s.a), k = x > W / 2 ? 1 : 0; tg[k] = { x: x + Math.sin(u * Math.PI * 2) * 10, y: ROW - 60 + 34 * Math.sin(u * Math.PI) }; }
    this.hands.forEach((h, i) => {
      const k = 1 - 0.6 ** dt; h.x += (tg[i].x - h.x) * k; h.y += (tg[i].y - h.y) * k; const sx = i ? W / 2 + 150 : W / 2 - 150;
      c.strokeStyle = '#86b59f'; c.lineWidth = 1; for (let q = -4; q <= 4; q++) { c.beginPath(); c.moveTo(sx + q * 9, 150); c.quadraticCurveTo(sx + (h.x - sx) * 0.3 + q * 6, h.y - 20, h.x + q * 3.2, h.y); c.stroke(); }
      this.hand(c, h.x, h.y + 4, '#d8e6d8', Math.PI / 2, 1);
    });
  }
  /** What only you can see: a palmed card or a lifted corner. */
  protected secret(c: C, t: number) {
    const s = this.sw; if (!s || (s.kind !== 'palm' && s.kind !== 'glimpse')) return; const u = (t - s.t) / (s.ms + 500); if (u > 1) return;
    const x = this.slotX(s.a), g = s.kind === 'glimpse', col = g ? '#45e0c8' : '#ff5da2';
    c.strokeStyle = col; c.lineWidth = 4; rr(c, x - CW / 2 - 4, ROW - CH / 2 - 4, CW + 8, CH + 8, 10); c.stroke();
    rose(c, x + CW / 2 - 6, ROW - CH / 2 + 6, 20 + 16 * Math.sin(u * 9), 6, col, t * 0.004, 3);
    if (g) { c.fillStyle = '#f1ecd9'; c.beginPath(); c.moveTo(x + CW / 2 - 44, ROW - CH / 2); c.lineTo(x + CW / 2, ROW - CH / 2); c.lineTo(x + CW / 2, ROW - CH / 2 + 50); c.closePath(); c.fill(); text(c, s.r !== undefined ? rankName(s.r) : SUITS[s.s!], x + CW / 2 - 13, ROW - CH / 2 + 15, 21, suitInk(s.s ?? 0), 'center', s.r !== undefined ? 'Georgia, serif' : 'Arial, sans-serif'); }
    if (!g) return; // a palm is told by his hands alone (scene3d); the pink outline only says you were the one who saw it
    const m = g ? (s.r !== undefined ? `only you saw: it is ${rankName(s.r) === 'A' || s.r === 8 ? 'an' : 'a'} ${rankName(s.r)}` : `only you saw: it is a ${['spade', 'heart', 'diamond', 'club'][s.s!]}`) : 'only you saw: he swapped in a low card';
    c.font = '600 17px Georgia, serif'; const w = c.measureText(m).width + 24, mx = Math.max(w / 2 + 8, Math.min(W - w / 2 - 8, x)); c.fillStyle = col; rr(c, mx - w / 2, ROW + CH / 2 + 10, w, 32, 8); c.fill(); text(c, m, mx, ROW + CH / 2 + 27, 17, '#14091a');
  }
  protected hand(c: C, x: number, y: number, col: string, rot: number, k: number) {
    c.save(); c.translate(x, y); c.rotate(rot); c.scale(k, k); c.fillStyle = '#10201a'; c.strokeStyle = col; c.lineWidth = 1.5; c.beginPath(); c.ellipse(0, 0, 14, 13, 0, 0, 7); c.fill(); c.stroke();
    for (let f = -1.5; f <= 1.5; f++) { c.save(); c.rotate(f * 0.2); c.beginPath(); c.roundRect(8, f * 6.5 - 3, 22 - Math.abs(f) * 3, 6, 3); c.fill(); c.stroke(); c.restore(); }
    c.lineWidth = 0.6; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(0, 0, 3 + i * 3, 0, 7); c.stroke(); } c.restore();
  }
  protected sleeve(c: C, t: number) {
    const s = this.sw; if (!s || s.kind !== 'sleeve') return; const u = (t - s.t) / s.ms; if (u > 1.05) return;
    const k = u < 0.18 ? ease(u / 0.18) : u > 0.82 ? ease((1 - u) / 0.18) : 1, x0 = this.slotX(s.a) - CW / 2 - 14, x1 = this.slotX(s.b) + CW / 2 + 14, y1 = ROW - CH / 2 - 20 + (CH + 44) * k;
    c.fillStyle = '#1a2923'; c.beginPath(); c.moveTo(W / 2 - 120, 150); c.lineTo(W / 2 + 120, 150); c.lineTo(x1, Math.min(y1 - 41, ROW - CH / 2 - 16)); c.lineTo(x1, y1 - 40); c.quadraticCurveTo(x1, y1, x1 - 24, y1); c.lineTo(x0 + 24, y1); c.quadraticCurveTo(x0, y1, x0, y1 - 40); c.lineTo(x0, Math.min(y1 - 41, ROW - CH / 2 - 16)); c.closePath(); c.fill(); c.strokeStyle = '#c9b77b'; c.lineWidth = 1.5; c.stroke();
    c.save(); c.clip(); c.strokeStyle = '#3d5a4d'; c.lineWidth = 0.8; for (let i = 0; i < 30; i++) { c.beginPath(); c.moveTo(W / 2 - 120 + i * 8, 150); c.lineTo(x0 + (x1 - x0) * i / 30, y1); c.stroke(); } c.restore();
    if (k > 0.8) text(c, `his sleeve hides ${s.a + 1} and ${s.b + 1}`, (x0 + x1) / 2, ROW + 10, 18, '#ffc94a');
  }
  protected board2d(c: C) {
    const v = this.v!; if (!['live', 'showdown'].includes(v.phase)) return;
    v.board.forEach((cd, i) => { const x = boardX(i), y = v.phase === 'showdown' ? 206 : BY, w = CW * BK, h = CH * BK; c.drawImage(art(cd), x - w / 2, y - h / 2 - (this.hover === BOARD + i ? 6 : cd ? this.liftPx(cd.id) : 0), w, h); if (cd && this.counted(cd.id)) { c.strokeStyle = '#ffc94a'; c.lineWidth = 2; rr(c, x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4, 6); c.stroke(); } });
  }
  protected seats(c: C) {
    const v = this.v!; v.seats.forEach((s, i) => {
      const x = this.seatX(i), y = 520, col = SEAT[i], looked = v.phase === 'live' && v.gaze.to === i && v.gaze.kind === 'look';
      c.fillStyle = looked ? 'rgba(90,20,32,.9)' : 'rgba(9,20,16,.88)'; rr(c, x - 122, y - 56, 244, 118, 10); c.fill(); c.strokeStyle = looked ? '#ff5d6c' : col; c.lineWidth = i === v.you ? 2.6 : 1; c.stroke();
      text(c, i === v.you ? 'You' : this.names[i] ?? '', x - 110, y - 38, 17, col, 'left'); if (s.powers.length) text(c, '\u25C6'.repeat(s.powers.length), x + 100 - s.suits.length * 27, y - 37, 11, '#ffc94a', 'right', 'Arial, sans-serif');
      s.suits.forEach((q, k) => { const nailed = q === v.locked; const px = x + 106 - k * 27; c.fillStyle = s.lifts ? '#f1ecd9' : '#4a5a52'; c.beginPath(); c.arc(px, y - 38, 12.5, 0, 7); c.fill(); text(c, SUITS[q], px, y - 37, 18, !s.lifts ? '#1a2923' : q === 1 || q === 2 ? '#a5213f' : '#173c31', 'center', 'Arial, sans-serif'); if (nailed) { c.strokeStyle = '#ff5d6c'; c.lineWidth = 3; c.beginPath(); c.moveTo(px - 10, y - 48); c.lineTo(px + 10, y - 28); c.stroke(); } });
      const st = s.cuffed ? 'cuffed' : s.mg ? `distracting ${s.mg.hits}/${s.mg.n}` : s.reach ? 'swapping' : s.watch ? 'watching him' : v.phase === 'live' && s.ready ? 'done' : v.phase === 'live' && !s.lifts ? 'swapped' : '';
      if (s.watch) { const ex = x + 70, ey = y - 38; c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); c.ellipse(ex, ey, 15, 8, 0, 0, 7); c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(ex + 4 * Math.sin(performance.now() * 0.004), ey, 4, 0, 7); c.fill(); } if (st) text(c, st, x - 110, y + 52, 14, s.cuffed ? '#ff8a98' : '#b9d4c6', 'left');
      if (!s.hand.length) text(c, s.ready ? 'ready' : `${s.tricks} tricks`, x, y + 6, 17, '#9dbbac');
      const he = v.rules === 'holdem'; if (he && v.hands?.[i] && s.hand.length) text(c, v.hands[i].hand, x + 110, y + 28, 14, col, 'right');
      s.hand.forEach((cd, k) => { const play = he ? !(i === v.you && k === this.give) : k === s.play, px = x - 110 + k * 46, py = y - 20 - (play ? 8 : 0) - this.liftPx(cd.id), win = this.counted(cd.id); c.globalAlpha = play || he || !s.hand.length ? 1 : 0.62; c.drawImage(art(cd), px, py, 42, 59); c.globalAlpha = 1; if (he && !play && !win) { c.setLineDash([5, 4]); c.strokeStyle = '#ffc94a'; c.lineWidth = 2.5; rr(c, px - 1, py - 1, 44, 61, 5); c.stroke(); c.setLineDash([]); } if ((play && !he) || win) { c.strokeStyle = win ? '#ffc94a' : col; c.lineWidth = 2.5; rr(c, px - 1, py - 1, 44, 61, 5); c.stroke(); } });
      for (let k = 0; k < Math.min(5, Math.round(s.suspicion)); k++) { c.strokeStyle = '#ff8a98'; c.lineWidth = 1.3; c.beginPath(); c.ellipse(x + 106 - k * 17, y + 50, 7, 4, 0, 0, 7); c.stroke(); c.fillStyle = '#ff8a98'; c.beginPath(); c.arc(x + 106 - k * 17, y + 50, 2, 0, 7); c.fill(); }
      const tags = [s.shield && 'rubber hand', s.quick && 'oiled', s.ghost && 'copy'].filter(Boolean) as string[]; tags.forEach((q, k) => text(c, q, x + 110, y - 12 + k * 15, 12, '#ffc94a', 'right'));
    });
  }
  protected reaches(c: C) {
    this.v!.seats.forEach((s, i) => {
      if (!s.reach) return; const x0 = this.seatX(i), y0 = 464, sl = s.reach.slot === SLEEVE, sp = this.spotAt(s.reach.slot), x1 = sp.x, cy = sp.y, y1 = sl ? ROW + 80 : sp.y + 30, p = 0.25 + 0.75 * ease(s.reach.p), x = x0 + (x1 - x0) * p, y = y0 + (y1 - y0) * p, rot = Math.atan2(y1 - y0, x1 - x0);
      c.strokeStyle = SEAT[i]; c.lineWidth = 1.2; for (let q = -3; q <= 3; q++) { c.beginPath(); c.moveTo(x0 + q * 8, y0); c.lineTo(x - Math.cos(rot) * 12 + q * 3 * Math.abs(Math.sin(rot)), y - Math.sin(rot) * 12); c.stroke(); }
      this.hand(c, x, y, SEAT[i], rot, 1);
      c.lineWidth = 5; c.strokeStyle = SEAT[i]; c.beginPath(); c.arc(x1, cy, 70, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * s.reach.p); c.stroke();
      if (s.reach.exposed > 0.02) { c.strokeStyle = '#ff3b50'; c.lineWidth = 5; c.beginPath(); c.arc(x1, cy, 78, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, s.reach.exposed)); c.stroke(); if (i === this.v!.you) text(c, s.reach.exposed > 0.5 ? 'Let go' : 'He sees you', x1, cy + CH / 2 + 34, 18 + s.reach.exposed * 6, '#ff6b7b'); }
    });
  }
  protected flying(c: C, t: number) { this.flies = this.flies.filter(f => t - f.t < 620); for (const f of this.flies) { const u = ease((t - f.t) / 600), x = f.x0 + (f.x1 - f.x0) * u, y = f.y0 + (f.y1 - f.y0) * u - Math.sin(u * 3.14) * 60, sx = Math.max(0.05, Math.abs(Math.cos(u * Math.PI))); c.drawImage(art(u > 0.5 ? f.card : null), x - CW / 2 * sx, y - CH / 2, CW * sx, CH); } }
  protected parts(c: C, dt: number) { this.bits = this.bits.filter(b => b.life > 0 && b.y < H + 20); if (this.bits.length > 500) this.bits.splice(0, 100); for (const b of this.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 0.3 * dt; b.a += 0.14 * dt; b.life -= 0.008 * dt; c.strokeStyle = b.c; c.lineWidth = 1.6; c.beginPath(); c.ellipse(b.x, b.y, 8, 8 * Math.abs(Math.cos(b.a)) + 0.7, 0, 0, 7); c.stroke(); } }
  protected talk(c: C, t: number) {
    if (this.line && t - this.lineT < 3200) { c.font = '600 18px Georgia, serif'; const w = c.measureText(this.line).width + 34; c.fillStyle = '#f1ecd9'; rr(c, W / 2 + 180, 130, w, 40, 8); c.fill(); text(c, this.line, W / 2 + 197, 151, 18, '#22372e', 'left'); }
    this.bubbles = this.bubbles.filter(b => t - b.t < 2000);
    for (const b of this.bubbles) { const x = this.seatX(b.seat), y = 440 - Math.min(1, (t - b.t) / 150) * 4; c.font = '600 16px Georgia, serif'; const w = c.measureText(b.s).width + 28; c.fillStyle = b.good === null ? '#f1ecd9' : b.good ? '#bff3e6' : '#ffc6cd'; rr(c, x - w / 2, y - 17, w, 34, 8); c.fill(); text(c, b.s, x, y, 16, '#1b2a23'); }
  }
}
