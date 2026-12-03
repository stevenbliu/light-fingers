// Authoritative rules. Deterministic: seed + actions in, per-seat views out. No clock, no I/O.
import type { Action, Card, Ev, Fx, Gaze, MgKind, MgStep, Phase, Score, SwapView, Tell, View } from './types.ts';
import { ODDS, PITY, TRICKS, trick } from './content.ts';
import { COMBO, poker, score } from './score.ts';
export { COMBO };
import { BOARD, BOSSES, POWERS, POWER_MAX, SLEEVE, power } from './powers.ts';
export { SAYS } from './content.ts';
export { score, poker } from './score.ts';

export const DT = 50, LEVELS = 6, ROUNDS = 3, REROLL = 6;
export const TARGETS = [100, 195, 290, 390, 495, 610]; // per level, scaled by crew size in target()
/** A boss level asks for more points, sized so each boss is the hard level of its pair (measured with test bots: see TODO E7). */
export const BOSS_T: Record<string, number> = { metronome: 1.4, shark: 1.2, whisper: 1.3, hawk: 1.2, bouncer: 1.15, juggler: 1.15, veil: 1.15, magpie: 1.15, auditor: 1.05, collector: 1.05 };
export const TSCALE = [1, 0.8, 0.85, 0.85, 1.3]; // target by crew size: more hands, more jobs covered
export const BET = [1, 1.5, 2], BET_LOSS = [0, 0.5, 1], BET_CHIPS = [0, 0.1, 0.25];
const TIER = [0, 1, 3, 4, 6, 7];
export const DECOYS = [2, 2, 2, 3, 3, 3, 4, 4];
const SWAPS = [4, 5, 6, 7, 8, 9, 10, 11], SWAP_MS = [950, 860, 780, 700, 640, 590, 540, 500];
const REACH = [1300, 1350, 1400, 1450, 1500, 1550, 1600, 1650];
const CHEATS = [1, 1, 2, 2, 3, 3, 4, 4], ITCHES = [0, 0, 1, 1, 2, 2, 3, 3];
const GRACE = 500; // visible ms before he is sure: covers reaction time and lag
const SIDE = 0.6;  // looking at another seat, he still half-sees a hand on the table
/** Rules: 'crew' = one played card per player into one crew hand (old); 'holdem' = each player's 2 cards + board vs his 2 + board, crew combo multiplier. */
export type Rules = 'crew' | 'holdem';
export let RULES: Rules = 'crew';
export function setRules(r: Rules) { RULES = r; }
/** Hold'em tuning, set by bots: target scale for its bigger points, and how much of the 'good swaps' share the deal rig allows. */
export let HOLDEM_T = 2.2, HOLDEM_RIG = 1; export const HOLDEM_T4 = 1.2; // 4 players: four hands and an 8-card combo
export function tune(t: number, rig: number) { HOLDEM_T = t; HOLDEM_RIG = rig; }
export const STREET_MS = [16000, 12000, 12000];
const COUGH_CD = 5000, HAND_MAX = 5, AWAY_MAX = 4500, MARKS = 4, CRY_CD = 2500;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
interface Move { kind: 'swap' | 'feint' | 'palm' | 'glimpse' | 'touch'; a: number; b: number; ms: number; blind: number[]; seer: number; what: 'r' | 's' }
interface Mg { id: number; trick: string; kind: MgKind; i: number; hits: number; miss: number; steps: MgStep[]; el: number; stepEl: number }
interface Cheat { street: number; at: number; kind: Tell['kind'] }
interface Seat {
  hand: Card[]; play: number; watch: boolean; suits: number[]; lifts: number; extra: number; suspicion: number; cuffed: number; ready: boolean; vote: number;
  give: number; powers: string[]; offers: string[]; rerolls: number; spent: Set<string>; played: number; cry: number;
  reach: { slot: number; ms: number; need: number; seen: number } | null; mg: Mg | null;
  vice: string | null; buzz: number; used: boolean; stare: number; tricks: string[]; pull: string | null; opened: boolean; cough: number;
  quick: boolean; shield: boolean; ghost: boolean; peek: { slot: number; card: Card } | null; pings: { slot: number; mark: number; at: number }[];
}
import { BAR_MS, BUZZ_MAX, HAMMERED, MENU, TIPSY, VICES, vice } from './vices.ts';
export { VICES };
export class Game {
  rules: Rules = RULES; get holdem() { return this.rules === 'holdem'; }
  phase: Phase = 'stake'; left = 0; total = 0; level = 0; rnd = 0; score = 0; chips = 0; bet = 0; points = 0; earned = 0; heat = 0; marker = false; bosses: (string | null)[] = []; locked = -1; private juggle = 0; private dealt = 0; pity = 0; tick = 0;
  seats: Seat[] = []; slots: Card[] = []; his: boolean[] = []; board: Card[] = []; shown = 0; street = 0; sleeve: Card[] = []; deck: Card[] = []; covered: Record<number, number> = {};
  moves: Move[] = []; move: { m: Move; left: number; n: number; s?: SwapView['kind']; r?: number; su?: number } | null = null; swapN = 0;
  cheats: Cheat[] = []; tell: (Tell & { real: boolean; card?: Card }) | null = null; private tellN = 0; private swaps: { seat: number; k: number; slot: number; took: Card; gave: Card }[] = [];
  gaze: Gaze = { to: -1, kind: 'look' }; gLeft = 1000; next: Gaze = { to: -1, kind: 'look' }; used: Record<string, number> = {};
  menu: string[] = []; smoke: { seat: number; left: number }[] = []; private secrets: { id: number; junk: boolean; seer: number }[] = [];
  ev: Ev[] = []; evN = 0; won: boolean | null = null; final: { house: Score; crew: Score } | null = null;
  log = { swaps: 0, decoys: 0, fumbles: 0, junk: 0, curses: 0, caught: 0, cheats: 0, catches: 0, cries: 0, deterred: 0, mgs: 0, steps: 0, hits: 0, wins: 0, rounds: 0, palms: 0, picks: 0, board: 0 };
  private r: () => number; private rot = 0; private nextMs = 1000; private wait = 0; private mgN = 0; private palmId = -1;
  constructor(seed: number, n: number, rules: Rules = RULES) {
    this.rules = rules; this.r = rng(seed);
    for (let i = 0; i < n; i++) this.seats.push({ hand: [], play: 0, give: -1, watch: false, suits: [], lifts: 0, extra: 0, suspicion: 0, cuffed: 0, ready: false, vote: -1, powers: [], offers: [], rerolls: 0, spent: new Set(), played: 0, cry: 0, reach: null, mg: null, vice: null, buzz: 0, used: false, stare: 0, tricks: [], pull: null, opened: false, cough: 0, quick: false, shield: false, ghost: false, peek: null, pings: [] });
    this.rot = this.int(0, 11);
    for (const s of this.seats) { const a = this.int(0, 3); s.tricks.push(TRICKS[a].id, TRICKS[(a + this.int(1, 3)) % 4].id); }
    const bs = this.mix(BOSSES.map(b => b.id)); this.bosses = [null, bs[0], null, bs[1], null, bs[2]];
    this.enter('intro', 7000);
  }
  get tier() { return Math.min(7, TIER[this.level] + (this.rnd === 2 && this.level > 0 ? 1 : 0)); }
  get boss() { return this.bosses[this.level]; }
  perStreet() { return this.seats.length <= 2 ? 2 : 1; }
  get hole() { return this.holdem ? 2 : Math.max(2, Math.min(4, this.seats.length)); }
  target() { return Math.round((this.holdem ? HOLDEM_T * (this.seats.length >= 4 ? HOLDEM_T4 : 1) : 1) * TARGETS[this.level] * TSCALE[Math.min(4, this.seats.length)] * (this.boss ? BOSS_T[this.boss] ?? 1.1 : 1) / 5) * 5; }
  off(i: number) { return this.boss === 'auditor' ? this.seats[i].powers.at(-1) ?? null : null; }
  has(i: number, id: string) { return this.seats[i].powers.includes(id) && this.off(i) !== id; }
  on(i: number, id: string) { return this.seats[i].vice === id; }
  /** Buzz makes vices work better. */
  kick(i: number) { const b = this.seats[i].buzz; return b >= HAMMERED ? 1.5 : b >= TIPSY ? 1.25 : 1; }
  private suspect(i: number, n: number) { if (!this.on(i, 'shades')) this.seats[i].suspicion += n; }
  private team(id: string, not = -1) { return this.seats.filter((_, i) => i !== not && this.has(i, id)).length; }
  private int(a: number, b: number) { return a + Math.floor(this.r() * (b - a + 1)); }
  private mix<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = this.int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  private emit(t: string, seat: number, x: Partial<Ev> = {}) { this.ev.push({ n: ++this.evN, t, seat, ...x }); if (this.ev.length > 14) this.ev.shift(); }
  private enter(p: Phase, ms: number) { this.phase = p; this.left = this.total = ms; for (const s of this.seats) s.ready = false; if (p !== 'bar') this.menu = []; this.emit('phase', -1, { s: p }); }

  // ---- hands ----
  /** The card a seat gives away in a swap: the lowest one it is not playing. */
  spare(i: number) { const s = this.seats[i]; if (this.holdem && s.give >= 0 && s.hand[s.give]) return s.give; let k = -1; s.hand.forEach((c, j) => { if ((this.holdem || j !== s.play) && (k < 0 || c.r + (c.up ?? 0) < s.hand[k].r + (s.hand[k].up ?? 0))) k = j; }); return k; }
  houseCards() { return [...this.slots.filter((_, i) => this.his[i]), ...(this.holdem ? [] : this.sleeve)]; } // Hold'em: the palmed card no longer counts
  crewCards() { return this.holdem ? this.seats.flatMap(s => s.hand) : this.seats.flatMap(s => s.hand[s.play] ? [s.hand[s.play]] : []); }
  /** Hold'em: one player's hand (their cards + board). */
  seatScore(i: number, board = this.board) { const own = this.seats[i].hand; return score([...own, ...board], true, own, 1.3 ** this.team('closer'), this.boss === 'auditor' ? 0.8 : 1); }
  /** Hold'em: the crew combo from every hole card, no board. */
  combo() { const p = poker(this.crewCards()); return { hand: p.hand, cls: p.cls, mult: COMBO[p.cls], used: p.used.map(c => c.id) }; }
  /** Strongest crew hand (old: the crew hand; Hold'em: the best player). */
  crewStr(board = this.board) { return this.holdem ? Math.max(...this.seats.map(s => poker([...s.hand, ...board]).str)) : poker([...this.crewCards(), ...board]).str; }
  houseScore(board = this.board) { const own = this.houseCards(); return score([...own, ...board], false, own); }
  crewScore(board = this.board, judge = true): Score {
    if (this.holdem) { // winners' points summed, times the combo; shown hand = the best player. judge = false: everyone counts (live, never compares with his hidden hand)
      const h = judge ? poker([...this.houseCards(), ...board]).str : -1, ss = this.seats.map((_, i) => this.seatScore(i, board)), top = ss.reduce((a, b) => b.str > a.str ? b : a), m = this.combo().mult;
      const won = ss.filter(x => x.str > h || x.str === h && this.team('jinx') > 0), tot = won.reduce((a, x) => a + x.total, 0);
      return { ...top, mult: Math.round(top.mult * m * 100) / 100, total: Math.round(tot * m) };
    }
    const own = this.crewCards(); return score([...own, ...board], true, own, 1.3 ** this.team('closer'), this.boss === 'auditor' ? 0.8 : 1); }
  /** Best the crew could do if everyone played their best card: used to rig the deal. */
  private best(hands: Card[][], house: Card[], board: Card[]) {
    const h = poker([...house, ...board]).str;
    if (this.holdem) return Math.max(...hands.map(x => poker([...x, ...board]).str)) - h; let c = 0; const pick = (i: number, got: Card[]) => { if (i === hands.length) { c = Math.max(c, poker([...got, ...board]).str); return; } for (const x of hands[i]) pick(i + 1, [...got, x]); }; pick(0, []); return c - h;
  }

  // ---- dealing ----
  private newDeck() { const d: Card[] = []; for (let s = 0; s < 4; s++) for (let r = 2; r <= 14; r++) d.push({ id: 0, r, s, fx: '' }); this.mix(d); d.forEach((c, i) => c.id = this.dealt * 60 + i + 1); return d; }
  private deal() {
    this.dealt++;
    const r = this.tier, k = this.seats.length, H = this.hole, D = DECOYS[r], per = 2;
    // the House rigs the deal: he is ahead, and one good swap (early) or only two (late) turns it round
    let best: { house: Card[]; decoys: Card[]; crew: Card[]; board: Card[]; deck: Card[] } | null = null, err = 1e9;
    for (let t = 0; t < 70; t++) {
      const d = this.newDeck(), board = d.splice(0, 5), house = d.splice(0, H), decoys = d.splice(0, D), crew = d.splice(0, per * k), hands = Array.from({ length: k }, (_, i) => crew.slice(i * per, i * per + per));
      const gap = this.best(hands, house, board); if (gap >= 0) continue;
      let wins = 0; for (let i = 0; i < k; i++) for (let j = 0; j < per; j++) for (let q = 0; q < H; q++) { const hs = hands.map(x => [...x]), hh = [...house]; [hs[i][j], hh[q]] = [hh[q], hs[i][j]]; if (this.best(hs, hh, board) > 0) wins++; }
      const opts = k * per * H, frac = (r < 2 ? [0.15, 1] : r < 4 ? [0.05, 0.2] : r < 6 ? [0.03, 0.1] : [0, 0.05]).map(x => this.holdem ? x * HOLDEM_RIG : x), want = [Math.round(frac[0] * opts), Math.max(Math.round(frac[0] * opts), Math.round(frac[1] * opts))], e = wins < want[0] ? want[0] - wins : wins > want[1] ? wins - want[1] : 0;
      if (e < err) { err = e; best = { house, decoys, crew, board, deck: d }; } if (!e) break;
    }
    if (!best) { const d = this.newDeck(); best = { board: d.splice(0, 5), house: d.splice(0, H), decoys: d.splice(0, D), crew: d.splice(0, per * k), deck: d }; }
    const fx: Fx[] = r === 0 ? [] : r < 2 ? ['gilt'] : r < 4 ? ['gilt', 'curse'] : r < 6 ? ['gilt', 'echo', 'curse'] : ['gilt', 'echo', 'curse', 'curse'];
    this.mix([...best.house, ...best.decoys]).slice(0, fx.length).forEach((c, i) => { c.fx = fx[i]; });
    const row = this.mix([...best.house.map(c => ({ c, h: true })), ...best.decoys.map(c => ({ c, h: false }))]);
    this.slots = row.map(x => x.c); this.his = row.map(x => x.h); this.board = best.board; this.shown = 0; this.street = 0; this.deck = best.deck; this.sleeve = []; this.palmId = -1; this.swaps = []; this.tell = null;
    this.seats.forEach((s, i) => {
      s.hand = best!.crew.slice(i * per, (i + 1) * per); s.reach = null; s.mg = null; s.peek = null; s.pings = []; s.cough = 0; s.watch = false; s.cry = 0;
      s.extra = (this.has(i, 'lift') ? 1 : 0) + (this.has(i, 'hog') ? 1 : 0); s.lifts = this.perStreet() + s.extra; s.played = 0; s.spent.delete('recycle'); s.spent.delete('encore'); s.spent.delete('clean'); s.suits = [];
      if (this.has(i, 'draw') && this.deck.length) s.hand.push(this.deck.splice(this.int(0, this.deck.length - 1), 1)[0]);
      for (const c of s.hand) this.dress(i, c);
      if (this.has(i, 'echo')) { const hi = s.hand.reduce((a, c) => c.r > a.r ? c : a); if (!hi.fx) hi.fx = 'echo'; }
      if (this.has(i, 'jinx')) this.heat++;
      s.play = s.hand.reduce((m, c, j) => c.r > s.hand[m].r ? j : m, 0);
    });
    this.locked = this.boss === 'collector' ? this.int(0, 3) : -1; this.juggle = 5000;
    this.used = {}; this.won = null; this.final = null; this.covered = {}; this.smoke = []; this.secrets = [];
    const n = this.slots.length;
    if (k > 1 && r >= 1) for (const i of this.mix(this.slots.map((_, j) => j)).slice(0, this.boss === 'veil' ? Math.ceil(n / 2) : r < 4 ? 1 : 2)) { this.covered[i] = this.int(0, k - 1); this.secrets.push({ id: this.slots[i].id, junk: false, seer: this.covered[i] }); }
    this.plan(n, k); this.planCheats();
  }
  private dress(i: number, c: Card) { if (this.has(i, 'strong')) c.up = (c.up ?? 0) + 4; }
  private plan(n: number, k: number) {
    const r = this.tier, ms = SWAP_MS[r]; this.moves = [];
    for (let i = 0; i < SWAPS[r]; i++) {
      const a = this.int(0, n - 1); let b = this.int(0, n - 2); if (b >= a) b++;
      const blind: number[] = [], feint = r >= 2 && this.r() < 0.1 + r * 0.02;
      if (k > 1 && this.r() < (r === 0 ? 0 : 0.22 + r * 0.03) + (this.boss === 'veil' ? 0.35 : 0)) { const keep = this.rot++ % k; for (let q = 0; q < k; q++) if (q !== keep && this.r() < 0.8 && !this.has(q, 'sharp')) blind.push(q); } // never everyone
      this.moves.push({ kind: feint ? 'feint' : 'swap', a, b, ms, blind, seer: -1, what: 'r' });
    }
    if (r >= 1 && k > 1 && !this.moves.some(m => m.blind.length)) { const q = this.rot++ % k; if (!this.has(q, 'sharp')) this.moves[1].blind = [q]; }
    const put = (kind: Move['kind'], lo: number, hi: number) => this.moves.splice(Math.min(this.moves.length, this.int(lo, hi)), 0, { kind, a: -1, b: -1, ms: Math.max(700, ms), blind: [], seer: this.rot++ % k, what: this.r() < 0.5 ? 'r' : 's' });
    const L = this.moves.length; // touches that mean something, hidden among ones that do not
    if (k > 1) { if (r >= 1) put('palm', 1, L - 1); if (r >= 1 || this.r() < 0.5) put('glimpse', 2, L); if (r >= 4) put('glimpse', 2, L); if (r >= 2) put('touch', 1, L); if (r >= 5) put('touch', 1, L); }
  }
  /** When and how he cheats this round. Fake itches look like cheats and are not. */
  private planCheats() {
    const r = this.tier, n = Math.max(r ? 1 : 0, Math.round(CHEATS[r] * this.seats.length / 3)) * (this.boss === 'shark' ? 2 : 1), out: Cheat[] = []; // more hands to watch him, more cheats
    const at = (street: number) => Math.round(STREET_MS[street] * (0.25 + this.r() * 0.6));
    for (let i = 0; i < n; i++) { const street = this.int(0, 2), x = this.r(); out.push({ street, at: at(street), kind: street < 2 && x < 0.3 ? 'board' : r >= 3 && x > 0.8 ? 'muck' : 'cuff' }); }
    for (let i = 0; i < ITCHES[r]; i++) { const street = this.int(0, 2); out.push({ street, at: at(street), kind: 'itch' }); }
    this.cheats = out.sort((a, b) => a.street - b.street || b.at - a.at);
  }
  private begin(m: Move) {
    const mv: NonNullable<Game['move']> = { m, left: m.ms, n: ++this.swapN };
    if (m.kind === 'palm') {
      const live = this.slots.map((c, i) => ({ c, i })).filter(x => this.his[x.i]);
      const top = live.filter(x => x.c.fx !== 'curse').sort((x, y) => y.c.r * (y.c.fx ? 1.5 : 1) - x.c.r * (x.c.fx ? 1.5 : 1))[0] ?? live[0]; m.a = m.b = top.i;
      const lowAt = this.deck.reduce((b, c, i) => c.r < this.deck[b].r ? i : b, 0), low = this.deck.splice(lowAt, 1)[0];
      this.sleeve.push(top.c); this.slots[top.i] = low; this.palmId = low.id; this.secrets.push({ id: low.id, junk: true, seer: m.seer }); this.log.palms++;
    } else if (m.kind === 'glimpse') { m.a = m.b = this.int(0, this.slots.length - 1); const c = this.slots[m.a]; this.secrets.push({ id: c.id, junk: false, seer: m.seer }); if (m.what === 'r') mv.r = c.r; else mv.su = c.s; }
    else if (m.kind === 'touch') m.a = m.b = this.int(0, this.slots.length - 1);
    this.move = mv;
  }
  private swapSlots(a: number, b: number) { [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]]; [this.his[a], this.his[b]] = [this.his[b], this.his[a]]; }

  // ---- gaze ----
  private look(to: number, ms: number) { this.next = { to, kind: 'look' }; this.gaze = { to, kind: 'moving' }; this.gLeft = 300; this.nextMs = ms; }
  private pickLook() {
    if (this.r() < 0.35 + Math.min(0.25, this.heat * 0.02)) return this.look(-1, this.int(700, 1200 + this.heat * 50));
    const w = this.seats.map(s => 1 + s.suspicion * 1.2 + (s.cuffed ? -0.6 : 0)); let x = this.r() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < w.length - 1 && (x -= w[i]) > 0) i++;
    this.look(i, this.int(700, 1500));
  }
  sees(seat: number, board = false) { if (this.smoke.some(q => Math.abs(q.seat - seat) <= 1)) return 0; const g = this.gaze; return g.kind === 'lure' ? 1 : g.kind !== 'look' ? 0 : board || g.to === seat || g.to === -1 ? 1 : this.boss === 'hawk' ? 1 : SIDE; }
  grace(i: number) { return (GRACE - (this.boss === 'hawk' ? 190 : 0)) * (this.has(i, 'soft') ? 1.6 : 1) * (this.on(i, 'whiskey') ? 1 + 0.6 * this.kick(i) : 1); }
  private ease(i: number) { return (this.has(i, 'easy') ? 1.3 : 1) * 1.2 ** this.team('coach', i) * 0.8 ** this.team('hog', i); }
  /** 0..1: how hard he is to fool now. */
  hard() { return Math.min(1, this.tier * 0.055 + this.heat * 0.04); }
  trickMs(id: string, i = -1) { const t = trick(id); return t.kind === 'distract' ? Math.round(t.ms * (1 - 0.4 * this.hard()) * Math.max(0.5, 0.8 ** (this.used[id] ?? 0)) * (i < 0 ? 1 : (this.has(i, 'show') ? 1.3 : 1) * (this.has(i, 'loud') ? 1.6 : 1) * (this.on(i, 'friend') ? 1 + 0.5 * this.kick(i) : 1) * (id === 'cough' && this.has(i, 'lungs') ? 2 : 1))) : 0; }

  // ---- actions ----
  act(seat: number, a: Action): boolean {
    const s = this.seats[seat]; if (!s || !a || typeof a !== 'object') return false;
    const ok = (n: unknown, lo: number, hi: number): n is number => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
    switch (a.t) {
      case 'stake': if (this.phase !== 'stake' || !ok(a.i, 0, 2)) return false; s.vote = a.i; s.ready = true; return true;
      case 'ready': if (!['intro', 'shop', 'stake', 'bar', 'live', 'showdown', 'capsule'].includes(this.phase) || s.reach || s.mg) return false;
        if (this.phase === 'capsule' && !s.opened) this.open(seat);
        s.ready = this.phase === 'live' ? !s.ready : true; return true;
      case 'play': if (this.holdem) return false; if (!['reveal', 'shuffle', 'live'].includes(this.phase) || !ok(a.i, 0, s.hand.length - 1) || s.reach) return false; s.play = a.i; return true;
      case 'watch': if (this.phase !== 'live' || s.mg || s.reach) return false; s.watch = !s.watch; s.ready = false; this.emit('watch', seat, { ok: s.watch }); return true;
      case 'catch': return this.callOut(seat);
      case 'ping': if (this.phase !== 'live' || !ok(a.slot, 0, this.slots.length - 1) || !ok(a.mark, 0, 6) || this.smoke.length) return false;
        s.pings = s.pings.filter(p => p.slot !== a.slot); if (a.mark) { s.pings.push({ slot: a.slot, mark: a.mark, at: this.tick }); if (s.pings.length > MARKS) s.pings.shift(); } return true;
      case 'reach': {
        if (this.phase !== 'live' || s.cuffed || s.reach || s.mg || this.spare(seat) < 0) return false;
        const speed = (s.quick ? 0.55 : 1) * (this.has(seat, 'quick') ? 0.8 : 1);
        if (a.slot === SLEEVE) {
          if (!this.has(seat, 'pick') || s.spent.has('pick') || this.seats.some(o => o.reach?.slot === SLEEVE)) return false;
          s.reach = { slot: SLEEVE, ms: 0, need: Math.round(REACH[this.tier] * 1.4 * speed), seen: 0 };
        } else {
          const board = ok(a.slot, BOARD, BOARD + this.shown - 1); if (s.lifts < 1 || !board && !ok(a.slot, 0, this.slots.length - 1) || !board && this.busy(a.slot) || this.seats.some(o => o.reach?.slot === a.slot)) return false;
          s.reach = { slot: a.slot, ms: 0, need: Math.round(REACH[this.tier] * (board ? 1.3 : 1) * speed), seen: 0 };
        }
        if (this.holdem) s.give = ok(a.give, 0, s.hand.length - 1) ? a.give! : -1;
        s.ready = false; s.watch = false; this.emit('reach', seat, { slot: a.slot }); return true;
      }
      case 'release': if (!s.reach) return false; s.reach = null; return true;
      case 'trick': {
        if (this.phase !== 'live' || s.reach || s.mg || s.vice === 'steak' || !Number.isInteger(a.i)) return false;
        if (this.boss === 'bouncer' && (a.i === -1 || s.played >= 2)) return false;
        if (a.i === -1) { if (s.cough > 0) return false; s.cough = COUGH_CD; s.watch = false; this.play(seat, 'cough'); return true; }
        const id = s.tricks[a.i]; if (!id) return false;
        const k = trick(id).kind;
        if (k === 'peek' && !s.pings.length) return false;
        if ((k === 'quick' && s.quick) || (k === 'decoy' && s.shield) || (k === 'ghost' && s.ghost) || (k === 'cool' && !this.heat)) return false;
        if (this.has(seat, 'encore') && !s.spent.has('encore')) s.spent.add('encore'); else s.tricks.splice(a.i, 1);
        s.played++; s.watch = false; this.play(seat, id); return true;
      }
      case 'mg': if (!s.mg || a.i !== s.mg.i || typeof a.x !== 'number' || !Number.isFinite(a.x)) return false; this.mgStep(seat, a.x); return true;
      case 'buy': {
        if (this.phase !== 'shop' || s.ready || !ok(a.i, 0, s.offers.length - 1)) return false;
        const id = s.offers[a.i], cost = power(id).cost; if (this.chips < cost || s.powers.includes(id) || s.powers.length >= POWER_MAX) return false;
        this.chips -= cost; s.powers.push(id); s.offers.splice(a.i, 1); this.emit('buy', seat, { s: id }); return true;
      }
      case 'order': {
        if (this.phase !== 'bar' || s.ready || s.vice || typeof a.id !== 'string' || !this.menu.includes(a.id)) return false;
        const q = vice(a.id); if (this.chips < q.cost) return false;
        this.chips -= q.cost; this.menu = this.menu.filter(x => x !== a.id); s.vice = a.id; s.used = false; s.stare = 0; s.buzz = Math.max(0, Math.min(BUZZ_MAX, s.buzz + q.buzz));
        if (a.id === 'parrot') this.heat++;
        if (a.id === 'mustache') { s.suspicion = 0; s.cuffed = 0; }
        s.ready = true; this.emit('order', seat, { s: a.id }); if (this.seats.every(o => o.ready)) this.left = Math.min(this.left, 2800); return true;
      }
      case 'puff': if (this.phase !== 'live' || s.vice !== 'cigar' || s.used || s.mg) return false;
        s.used = true; s.ready = false; this.smoke.push({ seat, left: Math.round(3500 * this.kick(seat)) }); this.emit('puff', seat); return true;
      case 'reroll': if (this.phase !== 'shop' || s.ready || this.chips < REROLL * (s.rerolls + 1)) return false;
        this.chips -= REROLL * ++s.rerolls; this.stock(seat); return true;
      case 'power': return this.usePower(seat, a);
      case 'open': if (this.phase !== 'capsule' || s.opened) return false; this.open(seat); return true;
    }
    return false;
  }
  private busy(slot: number) { return !!this.move && (this.move.m.a === slot || this.move.m.b === slot); }
  private stock(i: number) { const s = this.seats[i]; s.offers = this.mix(POWERS.filter(p => !s.powers.includes(p.id) && !(['sharp', 'eagle', 'snitch'].includes(p.id) && this.seats.length < 2))).slice(0, 4).map(p => p.id); }
  private usePower(i: number, a: { id: string; slot?: number }): boolean {
    const s = this.seats[i], k = this.spare(i); if (typeof a.id !== 'string' || !this.has(i, a.id) || s.spent.has(a.id) || this.phase !== 'live' || s.reach || s.mg || k < 0) return false;
    if (a.id === 'recycle') { const c = this.deck.splice(this.int(0, this.deck.length - 1), 1)[0]; if (!c) return false; const old = s.hand[k]; delete old.up; this.deck.push(old); this.dress(i, c); s.hand[k] = c; }
    else if (a.id === 'swap') {
      const q = a.slot; if (!Number.isInteger(q) || !this.slots[q!] || this.busy(q!) || this.seats.some(o => o.reach?.slot === q)) return false;
      const mine = s.hand[k], got = this.slots[q!]; delete mine.up; this.slots[q!] = mine; this.dress(i, got); s.hand[k] = got; s.peek = null;
    } else return false;
    s.spent.add(a.id); s.ready = false; this.emit('power', i, { s: a.id, slot: a.slot }); return true;
  }
  /** Catch: right during a real tell undoes the cheat and rattles him; wrong costs. */
  private callOut(i: number) {
    const s = this.seats[i]; if (this.phase !== 'live' || s.mg || s.reach || s.cry > 0) return false;
    const t = this.tell, sn = 1 + this.team('snitch');
    if (t?.real) {
      this.tell = null; if (t.card) this.deck.push(t.card); this.log.catches++;
      const pay = Math.round((6 + 2 * this.tier) * sn * (this.boss === 'shark' ? 0.5 : 1)); this.chips += pay; const shark = this.boss === 'shark'; if (!shark) this.heat = Math.max(0, this.heat - 1);
      this.gaze = { to: i, kind: 'away' }; this.gLeft = shark ? 1000 : Math.min(AWAY_MAX * 1.5, 2500 * sn); // the Shark is barely rattled
      this.emit('catch', i, { ok: true, v: pay, s: t.kind }); return true;
    }
    s.cry = CRY_CD; this.log.cries++; this.heat++; this.suspect(i, 1); this.emit('catch', i, { ok: false }); this.look(i, 1500); return true;
  }
  private play(seat: number, id: string) {
    const t = trick(id), s = this.seats[seat]; s.ready = false;
    if (t.kind === 'distract') {
      const jit = this.on(seat, 'espresso') ? 0.75 : 1, h = Math.min(1.2, this.hard() + (this.boss === 'metronome' ? 0.6 : 0)), e = this.ease(seat), steps: MgStep[] = []; let due = 800; const gap = Math.round(620 - 130 * h);
      for (let i = 0; i < t.steps!; i++) {
        if (t.mg === 'needle') steps.push({ p: 0.2 + this.r() * 0.6, q: Math.round(1250 - 400 * h), w: (0.12 - 0.055 * h) * e * jit, limit: 2600 });
        if (t.mg === 'beat') { steps.push({ p: due, q: 0, w: Math.round((210 - 80 * h) * e * jit), limit: 0 }); due += this.r() < 0.3 ? Math.round(gap * 1.5) : gap; }
        if (t.mg === 'arrows') steps.push({ p: this.int(0, 3), q: 0, w: 0, limit: Math.round((1500 - 550 * h) * e) });
        if (t.mg === 'pop') steps.push({ p: 0.08 + this.r() * 0.84, q: 0.22 + this.r() * 0.56, w: (26 - 8 * h) * Math.min(1.4, e), limit: Math.round((1700 - 550 * h) * e) });
      }
      s.mg = { id: ++this.mgN, trick: id, kind: t.mg!, i: 0, hits: 0, miss: 0, steps, el: 0, stepEl: 0 }; this.log.mgs++;
      this.emit('mg', seat, { s: id }); return;
    }
    if (t.kind === 'quick') s.quick = true;
    if (t.kind === 'decoy') s.shield = true;
    if (t.kind === 'ghost') s.ghost = true;
    if (t.kind === 'cool') this.heat = Math.max(0, this.heat - t.ms);
    if (t.kind === 'peek') { const p = s.pings.at(-1)!; s.peek = { slot: p.slot, card: this.slots[p.slot] }; }
    this.emit('trick', seat, { s: id, ok: true });
  }
  /** Quality of one step, 0 = miss. */
  private judge(m: Mg, x: number) {
    const st = m.steps[m.i];
    if (m.kind === 'needle') { const d = Math.abs(x - st.p); return d > st.w ? 0 : 1 - 0.5 * d / st.w; }
    if (m.kind === 'beat') { const d = Math.abs(x - st.p); return d > st.w || x > m.el + 400 ? 0 : 1 - 0.5 * d / st.w; }
    if (m.kind === 'arrows') return x === st.p ? 1 - 0.4 * Math.min(1, m.stepEl / st.limit) : 0;
    return x === 1 ? 1 - 0.4 * Math.min(1, m.stepEl / st.limit) : 0;
  }
  private mgStep(seat: number, x: number) {
    const s = this.seats[seat], m = s.mg!, q = this.judge(m, x); this.log.steps++;
    if (q > 0) {
      m.hits++; m.miss = 0; this.log.hits++; const pair = this.seats.some((o, j) => j !== seat && o.mg) && this.seats.some((o, j) => o.mg && this.has(j, 'duet')), gain = this.trickMs(m.trick, seat) / m.steps.length * q * (pair ? 1.5 : 1);
      const base = this.gaze.kind === 'away' ? this.gLeft : 300; this.gaze = { to: seat, kind: 'away' }; this.gLeft = Math.min(AWAY_MAX, base + gain);
    } else { m.miss++; if (this.gaze.kind === 'away') this.gLeft = Math.max(150, this.gLeft - 600); }
    this.emit('step', seat, { ok: q > 0, v: Math.round(q * 100), s: m.kind });
    m.i++; m.stepEl = 0;
    if (m.miss >= 2 || m.i >= m.steps.length) this.mgEnd(seat);
  }
  private mgEnd(seat: number) {
    const s = this.seats[seat], m = s.mg!; s.mg = null; this.used[m.trick] = (this.used[m.trick] ?? 0) + 1;
    const ok = m.hits * 2 >= m.steps.length; this.emit('trick', seat, { s: m.trick, ok, v: m.hits });
    if (ok || this.gaze.kind === 'away') return;
    if (this.tier >= 3 && this.r() < 0.2 + this.tier * 0.04) { this.gaze = { to: seat, kind: 'lure' }; this.gLeft = this.int(1600, 2600); }
    else this.look(-1, 1100 + this.heat * 40);
  }
  private open(seat: number) {
    const s = this.seats[seat]; let x = this.r(), k = 0; while (k < 3 && (x -= ODDS[k]) > 0) k++;
    if (this.pity + 1 >= PITY && k < 2) k = this.r() < 0.8 ? 2 : 3;
    this.pity = k >= 2 ? 0 : this.pity + 1;
    const pool = TRICKS.filter(t => t.rarity === k), id = pool[this.int(0, pool.length - 1)].id;
    s.opened = true; s.pull = id; s.tricks.push(id); if (s.tricks.length > HAND_MAX) s.tricks.shift();
    // a helping of the basics, so nobody runs dry
    if (s.tricks.filter(q => trick(q).kind === 'distract').length < 2 && s.tricks.length < HAND_MAX) s.tricks.push(TRICKS[this.int(0, 3)].id);
    this.emit('pull', seat, { s: id, v: k });
  }

  // ---- time ----
  step() {
    this.tick++; this.left -= DT;
    const all = this.seats.every(s => s.ready);
    switch (this.phase) {
      case 'intro': if (this.left <= 0 || all) this.enter('stake', 20000); break;
      case 'shop': if (this.left <= 0 || all) this.nextLevel(); break;
      case 'stake': if (this.left <= 0 || all) this.openBar(); break;
      case 'bar': if (this.left <= 0 || all && !this.seats.some(s => s.vice)) this.startRound(); else if (all) this.left = Math.min(this.left, 2800); break;
      case 'reveal': if (this.left <= 0) { this.enter('shuffle', this.moves.reduce((a, m) => a + m.ms + 150, 900)); this.wait = 900; } break;
      case 'shuffle': this.stepShuffle(); break;
      case 'live': this.stepLive(); if (this.left <= 0 || (all && !this.tell && !this.seats.some(s => s.reach || s.mg))) this.nextStreet(); break;
      case 'showdown': if (this.left <= 0 || all) this.settle(); break;
      case 'capsule': if (this.left <= 0 || all) {
        this.seats.forEach((s, i) => { if (!s.opened) this.open(i); });
        this.rnd++; this.nextRound(); this.enter('stake', 20000);
      } break;
    }
  }
  private nextRound() { this.points = this.earned = 0; for (const s of this.seats) { s.vote = -1; s.vice = null; s.used = false; s.buzz = Math.max(0, s.buzz - 1); if (s.cuffed) s.cuffed--; } }
  private nextLevel() {
    this.level++; this.rnd = 0; this.score = 0; this.heat = Math.floor(this.heat / 2); this.nextRound();
    for (const s of this.seats) { s.suspicion = 0; s.cuffed = 0; s.spent.clear(); }
    this.enter('intro', this.boss ? 11000 : 7000);
  }
  private openBar() {
    if (this.chips < Math.min(...VICES.map(q => q.cost))) return this.startRound();
    this.enter('bar', BAR_MS); this.menu = this.mix(VICES.map(q => q.id)).slice(0, MENU);
  }
  protected startRound() {
    const c = [0, 0, 0]; for (const s of this.seats) if (s.vote >= 0) c[s.vote]++;
    let best = 0; for (let i = 1; i < 3; i++) if (c[i] > c[best]) best = i;
    this.bet = best;
    this.deal(); this.enter('reveal', 8000 + this.slots.length * 300);
  }
  private stepShuffle() {
    if (this.move) {
      this.move.left -= DT;
      if (this.move.left <= 0) { const { m } = this.move; if (m.kind === 'swap') this.swapSlots(m.a, m.b); this.move = null; this.wait = 150; }
      return;
    }
    if ((this.wait -= DT) > 0) return;
    const m = this.moves.shift(); if (m) return this.begin(m);
    this.enter('live', STREET_MS[0]); this.street = 0; this.shown = 3; this.emit('board', -1, { v: 3 }); this.gaze = { to: -1, kind: 'look' }; this.gLeft = 2000;
  }
  private nextStreet() {
    if (this.tell) this.finishTell();
    for (const s of this.seats) { s.reach = null; s.mg = null; }
    if (this.street >= 2) return this.showdown();
    if (this.street === 1 && this.boss === 'magpie') this.magpie();
    this.street++; this.shown++; this.left = this.total = STREET_MS[this.street];
    for (const s of this.seats) { s.ready = false; s.lifts = this.perStreet(); }
    this.emit('board', -1, { v: this.shown });
  }
  private magpie() {
    const last = this.swaps.at(-1); if (!last) return;
    if (this.gaze.kind === 'away') return this.emit('missed', -1);
    const s = this.seats[last.seat], at = last.slot >= BOARD ? this.board : this.slots, q = last.slot >= BOARD ? last.slot - BOARD : last.slot;
    if (s.hand[last.k] !== last.took || at[q] !== last.gave) return;
    s.hand[last.k] = last.gave; at[q] = last.took; delete last.took.up; this.swaps.pop(); this.emit('snatch', last.seat, { slot: last.slot });
  }
  private stepLive() {
    if ((this.gLeft -= DT) <= 0) {
      if (this.gaze.kind === 'moving') { this.gaze = this.next; this.gLeft = this.nextMs; }
      else if (this.gaze.kind === 'away') this.look(-1, this.int(500, 900));
      else this.pickLook();
    }
    this.smoke = this.smoke.filter(q => (q.left -= DT) > 0);
    this.stepCheat();
    this.seats.forEach((s, i) => {
      if (s.cry > 0) s.cry -= DT;
      if (s.used) return;
      if (s.vice === 'parrot' && this.street === 0 && this.left <= STREET_MS[0] - 4000) this.squawk(i);
      if (s.vice === 'mustache' && this.gaze.kind === 'look' && this.gaze.to === i && (s.stare += DT) >= 3000 * this.kick(i)) { s.used = true; s.suspicion += 2; this.emit('peel', i); }
    });
    if (this.boss === 'whisper') for (const s of this.seats) s.pings = s.pings.filter(p => this.tick - p.at < 80);
    if (this.boss === 'juggler') this.stepJuggle();
    if (this.boss === 'magpie' && this.street === 1 && this.left === 3000 && this.swaps.length) this.emit('warn', -1);
    for (let i = 0; i < this.seats.length; i++) {
      const s = this.seats[i]; if (s.cough > 0) s.cough -= DT;
      const m = s.mg;
      if (m) { m.el += DT; m.stepEl += DT; const st = m.steps[m.i]; if (m.kind === 'beat' ? m.el > st.p + st.w + 450 : m.stepEl > st.limit + 300) this.mgStep(i, NaN); continue; }
      const r = s.reach; if (!r) continue;
      const onBoard = r.slot >= BOARD, k = this.sees(i, onBoard) * this.seats.reduce((q, o, j) => q * (j !== i && !o.reach && this.has(j, 'lookout') ? 0.8 : 1) * (j !== i && this.has(j, 'loud') ? 1.12 : 1), 1); r.seen = Math.max(0, r.seen + (k ? DT * k : -DT / 3));
      if (r.seen >= this.grace(i)) { this.caught(i); continue; }
      if ((r.ms += DT) < r.need) continue;
      s.reach = null; s.quick = false; this.land(i, r.slot);
    }
  }
  /** A swap goes through: his card for the seat's spare. */
  private land(i: number, slot: number) {
    const s = this.seats[i], k = this.spare(i); if (k < 0) return;
    if (slot === SLEEVE) {
      s.spent.add('pick'); this.log.picks++; this.heat++; this.suspect(i, 1); const got = this.sleeve.pop();
      if (!got) return this.emit('empty', i);
      const gave = s.hand[k]; delete gave.up; this.sleeve.push(gave); if (this.has(i, 'polish')) got.up = (got.up ?? 0) + 6; s.hand[k] = got; this.emit('swap', i, { slot: SLEEVE, ok: true }); return;
    }
    let q = slot >= BOARD ? slot - BOARD : slot; const onBoard = slot >= BOARD, row = onBoard ? this.board : this.slots;
    if (!onBoard && s.buzz >= HAMMERED && this.r() < 0.25) { // too drunk: the hand lands next door
      const near = [q - 1, q + 1].filter(x => this.slots[x] && !this.busy(x) && !this.seats.some(o => o.reach?.slot === x));
      if (near.length) { q = near[this.int(0, near.length - 1)]; slot = q; this.emit('stumble', i, { slot }); }
    }
    const c = row[q];
    if (c.s === this.locked) { this.heat++; this.log.fumbles++; this.emit('fumble', i, { slot, ok: true }); if (this.gaze.kind !== 'away') this.look(-1, 900); return; }
    const gave = s.hand[k]; delete gave.up; row[q] = gave; s.hand[k] = c; s.lifts--; this.suspect(i, 1);
    this.swaps.push({ seat: i, k, slot, took: c, gave });
    for (const o of this.seats) o.pings = o.pings.filter(p => onBoard || p.slot !== slot);
    if (this.has(i, 'polish')) c.up = (c.up ?? 0) + 6;
    if (this.has(i, 'gild') && !s.spent.has('gild') && c.fx !== 'curse') { s.spent.add('gild'); c.fx = 'gilt'; }
    this.seats.forEach((o, j) => { if (j !== i && this.has(j, 'relay')) o.quick = true; });
    // he feels what he lost: a face card or an ace, a suit that does not match, a card off the board
    let h = 1; if (s.ghost) { s.ghost = false; h = 0; } else if (this.has(i, 'clean') && !s.spent.has('clean')) { s.spent.add('clean'); h = 0; }
    if (c.r >= 12) h++; if (c.s !== gave.s && !this.has(i, 'suit') && !this.on(i, 'steak')) h++; if (onBoard) h++;
    this.heat += h;
    this.log.swaps++; if (onBoard) this.log.board++; else if (!this.his[q]) this.log.decoys++; if (c.fx === 'curse') this.log.curses++; if (c.id === this.palmId) this.log.junk++;
    this.emit('swap', i, { slot, ok: true, v: h });
  }
  // ---- his cheating ----
  private stepCheat() {
    if (this.tell) { if ((this.tell.left -= DT) <= 0) this.finishTell(); return; }
    const c = this.cheats[0]; if (!c || c.street !== this.street || this.left > c.at) { if (c && c.street < this.street) this.cheats.shift(); return; }
    if (c.kind !== 'itch' && this.seats.some(s => s.watch) && !(this.boss === 'shark' && this.r() < 0.45)) { c.at -= 1500; if (c.at < 1500) { this.cheats.shift(); this.log.deterred++; this.emit('deterred', -1); } return; }
    this.cheats.shift();
    const ms = Math.round(Math.max(700, 1300 - 75 * this.tier) * (this.boss === 'shark' ? 0.7 : 1) * (this.team('eagle') ? 1.5 : 1));
    let at = -1, card: Card | undefined;
    const house = this.houseCards(), full = this.board, better = (swap: (x: Card) => number) => { let b = -1, v = -1; this.deck.forEach((x, j) => { const s = swap(x); if (s > v) { v = s; b = j; } }); return b; };
    if (c.kind === 'cuff') { // his weakest card in the row out, the deck's best for him in
      let bv = -1; this.slots.forEach((x, i) => { if (!this.his[i]) return; const j = better(y => poker([...house.filter(z => z !== x), y, ...full]).str); const v = poker([...house.filter(z => z !== x), this.deck[j], ...full]).str; if (v > bv) { bv = v; at = i; card = this.deck[j]; } });
    } else if (c.kind === 'board') {
      if (this.shown >= 5) c.kind = 'cuff';
      else { at = this.int(this.shown, 4); const j = better(y => poker([...house, ...full.map((z, i) => i === at ? y : z)]).str - this.crewStr(full.map((z, i) => i === at ? y : z)) * 0.5); card = this.deck[j]; }
      if (c.kind === 'cuff') return this.cheats.unshift(c);
    } else if (c.kind === 'muck') {
      at = this.holdem ? this.seats.reduce((b, s, i) => poker([...s.hand, ...full]).str > poker([...this.seats[b].hand, ...full]).str ? i : b, 0) // the player closest to beating him
        : this.seats.reduce((b, s, i) => (s.hand[s.play]?.r ?? 0) > (this.seats[b].hand[this.seats[b].play]?.r ?? 0) ? i : b, 0);
      const j = this.deck.reduce((b, x, i) => x.r < this.deck[b].r ? i : b, 0); card = this.deck[j];
    }
    if (card) this.deck.splice(this.deck.indexOf(card), 1);
    this.tell = { n: ++this.tellN, kind: c.kind, at, ms, left: ms, real: c.kind !== 'itch', card };
  }
  private finishTell() {
    const t = this.tell!; this.tell = null; if (!t.real || !t.card) return;
    if (t.kind === 'cuff' && t.at >= 0) { this.deck.push(this.slots[t.at]); this.slots[t.at] = t.card; }
    if (t.kind === 'board') { this.deck.push(this.board[t.at]); this.board[t.at] = t.card; }
    if (t.kind === 'muck') { const s = this.seats[t.at], k = this.holdem ? s.hand.reduce((b, x, j) => x.r > s.hand[b].r ? j : b, 0) : s.play, c = s.hand[k]; if (c) { this.deck.push(c); s.hand[k] = t.card; } }
    this.log.cheats++; this.emit('cheat', -1, { s: t.kind, slot: t.at });
  }
  /** Tells the table something true that another seat saw (or the suit of any card), except one time in five. */
  private squawk(i: number) {
    this.seats[i].used = true; const at = (id: number) => this.slots.findIndex(c => c.id === id);
    const known = this.mix(this.secrets.filter(q => q.seer !== i && at(q.id) >= 0)), open = this.slots.map((_, k) => k);
    let slot = known.length ? at(known[0].id) : open[this.int(0, open.length - 1)]; const junk = !!known[0]?.junk; let su = this.slots[slot].s;
    if (this.r() < 0.2) { if (junk && open.length > 1) { const o = open.filter(k => k !== slot); slot = o[this.int(0, o.length - 1)]; } else su = (su + this.int(1, 3)) % 4; }
    this.emit('squawk', i, { slot, v: junk ? -1 : su });
  }
  private stepJuggle() {
    if (this.move) { this.move.left -= DT; if (this.move.left <= 0) { const { m } = this.move; this.swapSlots(m.a, m.b); this.move = null; this.juggle = 2800; } return; }
    if ((this.juggle -= DT) > 0 || this.left < 2500) return;
    const free = this.mix(this.slots.flatMap((_, i) => !this.seats.some(s => s.reach?.slot === i) ? [i] : [])); if (free.length < 2) return;
    const k = this.seats.length, keep = this.rot++ % k, blind = this.r() < 0.5 ? this.seats.flatMap((_, q) => q !== keep && !this.has(q, 'sharp') ? [q] : []) : []; // half his juggles only one of you sees
    this.move = { m: { kind: 'swap', a: free[0], b: free[1], ms: 700, blind, seer: -1, what: 'r' }, left: 700, n: ++this.swapN };
    for (const s of this.seats) s.peek = null;
  }
  private caught(i: number) {
    const s = this.seats[i], slot = s.reach!.slot; s.reach = null; s.quick = false;
    if (s.shield) { s.shield = false; this.emit('decoy', i, { slot }); this.look(-1, 900); return; }
    const fine = Math.round(this.chips * 0.15); this.chips -= fine;
    this.heat += 2; this.suspect(i, 1); s.cuffed = 2; this.log.caught++;
    this.emit('caught', i, { slot, v: fine }); this.look(i, 1500);
  }
  private showdown() {
    if (this.move) { const { m } = this.move; this.swapSlots(m.a, m.b); this.move = null; }
    for (const s of this.seats) { s.reach = null; s.mg = null; s.watch = false; if (!s.cuffed) s.suspicion = Math.max(0, s.suspicion - 0.34); }
    this.shown = 5; this.final = { house: this.houseScore(), crew: this.crewScore() };
    this.won = this.holdem ? this.final.crew.total > 0 || this.seats.some(s => poker([...s.hand, ...this.board]).str > this.final!.house.str) : this.final.crew.str > this.final.house.str || this.final.crew.str === this.final.house.str && this.team('jinx') > 0; this.log.rounds++;
    const k = (0.6 + 0.14 * this.seats.length) * 1.25 ** this.team('bag'), gap = Math.floor(this.final.crew.str / 15 ** 5) - Math.floor(this.final.house.str / 15 ** 5);
    if (this.won) { this.log.wins++; this.points = Math.round(this.final.crew.total * BET[this.bet]); this.earned = Math.round((14 + 5 * gap) * k); }
    else { this.points = -Math.round(this.score * BET_LOSS[this.bet]); this.earned = -Math.round(this.chips * BET_CHIPS[this.bet]) + Math.round(5 * k); }
    if (this.won) { const keep = 0.9 ** this.seats.filter(s => s.vice === 'friend').length; this.points = Math.round(this.points * keep); this.earned = Math.round(this.earned * keep); }
    this.smoke = []; this.score += this.points; this.chips = Math.max(0, this.chips + this.earned);
    this.enter('showdown', 14000); this.emit('result', -1, { ok: this.won, v: this.points });
  }
  private settle() {
    const clear = this.score >= this.target(), over = this.rnd >= ROUNDS - 1;
    if (clear || over) {
      if (!clear) { if (this.marker) return this.enter('lost', 0); this.marker = true; this.heat += 6; this.chips = Math.floor(this.chips / 2); this.emit('marker', -1); } // one second chance
      if (this.level >= LEVELS - 1) return this.enter(clear ? 'won' : 'lost', 0);
      if (clear) this.chips += Math.round((15 + (ROUNDS - 1 - this.rnd) * 12 + (this.boss ? 20 : 0)) * (0.6 + 0.14 * this.seats.length));
      this.seats.forEach((s, i) => { s.rerolls = 0; this.stock(i); });
      return this.enter('shop', 60000);
    }
    for (const s of this.seats) { s.opened = false; s.pull = null; }
    this.enter('capsule', 16000);
  }

  // ---- what one seat may know ----
  private moveView(you: number): SwapView | null {
    if (!this.move) return null;
    const { m, n, r, su } = this.move, slow = this.on(you, 'espresso') && this.phase === 'shuffle' ? Math.min(150, Math.round(m.ms * 0.25)) : 0, left = this.move.left + slow, ms = m.ms + slow, lo = Math.min(m.a, m.b), hi = Math.max(m.a, m.b);
    if (m.kind === 'palm' || m.kind === 'glimpse' || m.kind === 'touch') {
      const seer = !this.on(you, 'shades') && (m.seer === you || this.has(you, 'keen')) && m.kind !== 'touch', v: SwapView = { n, a: m.a, b: m.a, ms, left, kind: seer ? m.kind : 'touch' };
      if (seer && m.kind === 'glimpse') { if (r !== undefined) v.r = r; if (su !== undefined) v.s = su; }
      return v;
    }
    const blind = m.blind.includes(you); return { n, a: blind ? lo : m.a, b: blind ? hi : m.b, ms, left, kind: blind ? 'sleeve' : m.kind };
  }
  view(you: number): View {
    const p = this.phase, show = p === 'showdown', rev = p === 'reveal', inRound = !['stake', 'bar', 'capsule', 'intro', 'shop'].includes(p), me = this.seats[you], gaze: Gaze = this.gaze.kind === 'lure' && this.on(you, 'shades') ? { to: this.gaze.to, kind: 'away' } : this.gaze;
    const seen = this.board.slice(0, this.shown), t = this.tell;
    return {
      you, tick: this.tick, phase: p, left: this.left, total: this.total, level: this.level, levels: LEVELS, rnd: this.rnd, rounds: ROUNDS, score: this.score, target: this.target(), chips: this.chips, boss: this.boss, locked: inRound ? this.locked : -1,
      bet: this.bet, points: this.points, earned: this.earned, heat: this.heat, marker: this.marker, pity: this.pity,
      slots: inRound ? this.slots.map((c, i) => { const cov = rev && i in this.covered, mine = cov && this.covered[i] === you; return { face: show || (rev && (!cov || mine)) ? c : null, taken: false, covered: cov && !mine, only: mine, ...(rev || show ? { his: this.his[i] } : {}) }; }) : [],
      board: inRound ? this.board.map((c, i) => show || i < this.shown ? c : null) : [], stage: this.street, tell: t && p === 'live' ? { n: t.n, kind: t.kind, at: t.at, ms: t.ms, left: t.left } : null,
      sleeve: show ? this.sleeve : [],
      house: show ? this.final!.house : null, crew: inRound ? (show ? this.final!.crew : this.crewScore(seen, false)) : null, rules: this.rules,
      ...(this.holdem && inRound ? { hands: this.seats.map((_, i) => this.seatScore(i, show ? this.board : seen)), combo: (({ hand, mult, used }) => ({ hand, mult, used }))(this.combo()) } : {}),
      won: this.won, swap: this.moveView(you), gaze, away: gaze.kind === 'away' ? this.gLeft : 0,
      seats: this.seats.map((s, i) => ({
        hand: inRound ? s.hand : [], play: s.play, give: s.give, watch: s.watch, stolen: [], suits: [], lifts: s.lifts, suspicion: s.suspicion, cuffed: s.cuffed, ready: s.ready, vote: s.vote,
        reach: s.reach ? { slot: s.reach.slot, p: s.reach.ms / s.reach.need, exposed: s.reach.seen / this.grace(i) } : null,
        mg: s.mg ? { trick: s.mg.trick, kind: s.mg.kind, i: s.mg.i, n: s.mg.steps.length, hits: s.mg.hits } : null,
        tricks: s.tricks.length, pull: s.pull, opened: s.opened, shield: s.shield, quick: s.quick, ghost: s.ghost, powers: s.powers, off: this.off(i), vice: s.vice, buzz: s.buzz, used: s.used,
      })),
      pings: this.smoke.length ? [] : this.seats.flatMap((s, seat) => s.pings.map(q => ({ seat, slot: q.slot, mark: q.mark }))),
      tricks: me.tricks.map(id => ({ id, ms: this.trickMs(id, you) })), cough: { ms: this.trickMs('cough', you), cd: Math.max(0, me.cough) },
      offers: p === 'shop' ? me.offers : [], rerollCost: REROLL * (me.rerolls + 1), spent: [...me.spent],
      mg: me.mg ? { id: me.mg.id, trick: me.mg.trick, kind: me.mg.kind, i: me.mg.i, n: me.mg.steps.length, hits: me.mg.hits, steps: me.mg.steps } : null,
      peek: p === 'live' ? me.peek : null, menu: this.menu, smoke: this.smoke.reduce((a, q) => Math.max(a, q.left), 0), ev: this.ev,
    };
  }
}
