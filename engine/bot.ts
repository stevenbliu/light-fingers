// A crewmate that only knows its own View. It tracks his cards through the shuffle, plays its best card, swaps when he looks away,
// distracts for others, stands watch and calls out his cheats.
import type { Action, Card, View } from './types.ts';
import { trick } from './content.ts';
import { COMBO, poker } from './score.ts';
import { vice } from './vices.ts';
import { BOARD, power, POWER_MAX, SLEEVE } from './powers.ts';
const LIKE = ['lift', 'eagle', 'snitch', 'pick', 'hog', 'draw', 'strong', 'polish', 'suit', 'soft', 'lookout', 'closer', 'jinx', 'gild', 'echo', 'quick', 'easy', 'show', 'coach', 'swap', 'bag', 'encore', 'duet', 'relay', 'recycle', 'keen', 'sharp', 'clean', 'loud', 'lungs'];

/** What this bot believes about one spot: the card, whether it is his, a warning, and how sure it is. */
interface Mem { c: Card | null; his: boolean; bad: boolean; sure: boolean; suit: number }
export class Bot {
  private mem: Mem[] = []; private seen = 0; private last = ''; private wait = 0; private rnd: number; private mgWait = 0; private mgAt = ''; private mgT = 0; private tried = new Set<number>(); private palmed = false; private heard = 0;
  private tellN = 0; private callAt = -1; private stage = -1; private giveFor: number[] = [];
  constructor(public seat: number, public skill = 0.85, seed = 1, public cover = true, public talk = true) { this.rnd = (seed * 2654435761 + seat * 97 + 13) >>> 0; }
  private r() { this.rnd = (Math.imul(this.rnd, 1664525) + 1013904223) >>> 0; return this.rnd / 4294967296; }
  /** Called every tick; `humans` = seats with people. */
  think(v: View, humans: number[]): Action | null {
    const me = v.seats[this.seat], people = humans.filter(h => h !== this.seat);
    if (v.phase !== this.last) { this.last = v.phase; this.wait = 10 + Math.floor(this.r() * 16); this.tried.clear(); }
    if (v.phase === 'reveal') { this.palmed = false; this.mem = v.slots.map(s => ({ c: s.face, his: !!s.his, bad: false, sure: !!s.face, suit: s.face ? s.face.s : -1 })); }
    if ((v.phase === 'shuffle' || v.phase === 'live') && v.swap && v.swap.n !== this.seen) this.watch(v);
    if (me.mg) return this.perform(v);
    // his tells: react like a person, mostly right
    if (v.tell && v.tell.n !== this.tellN && !me.reach) { this.tellN = v.tell.n; const real = v.tell.kind !== 'itch', look = me.watch ? 1 : 0.55; this.callAt = this.r() < (real ? this.skill * look : (1 - this.skill) * 0.4) ? v.tick + 5 + Math.floor(this.r() * 10 * (2 - this.skill)) : -1; }
    if (v.tell && this.callAt >= 0 && v.tick >= this.callAt) { this.callAt = -1; return { t: 'catch' }; }
    if (me.reach && me.reach.p < 0.8 && (me.reach.exposed > 0.35 && this.r() < 0.3 || v.gaze.kind === 'lure' && this.r() < this.skill * 0.25)) { this.wait = 8; return { t: 'release' }; }
    if (--this.wait > 0) return null;
    this.wait = 3;
    switch (v.phase) {
      case 'stake': {
        if (me.ready) return null;
        if (people.length) return people.every(h => v.seats[h].ready) ? { t: 'ready' } : null; // people choose the stake
        const short = v.target - v.score, left = v.rounds - v.rnd; // press when behind, coast when ahead
        return { t: 'stake', i: left === 1 ? (short > v.target * 0.6 ? 2 : short > v.target * 0.25 ? 1 : 0) : v.score < v.target * 0.15 && v.level < 4 ? 1 : 0 };
      }
      case 'bar': {
        if (me.ready || people.length && !people.every(h => v.seats[h].ready)) return null; // people order first
        const can = v.menu.filter(id => v.chips >= vice(id).cost * (people.length ? 4 : 2) && !(id === 'steak' && me.tricks > 3) && !(id === 'mustache' && !me.cuffed && me.suspicion < 2) && !(vice(id).buzz > 0 && me.buzz >= 3));
        const best = can.includes('mustache') && me.cuffed ? 'mustache' : can[Math.floor(this.r() * can.length)];
        return best && this.r() < 0.6 ? { t: 'order', id: best } : { t: 'ready' };
      }
      case 'intro': return !me.ready && (!people.length || people.every(h => v.seats[h].ready)) ? { t: 'ready' } : null;
      case 'shop': {
        if (me.ready || people.length && !people.every(h => v.seats[h].ready)) return null; // people spend first
        this.wait = 8; const o = v.offers.map((id, i) => ({ i, id, k: LIKE.indexOf(id) })).filter(x => power(x.id).cost <= v.chips).sort((a, b) => a.k - b.k)[0];
        return o && me.powers.length < POWER_MAX ? { t: 'buy', i: o.i } : { t: 'ready' };
      }
      case 'live': return this.live(v, people);
      case 'showdown': return !me.ready && (!people.length || people.every(h => v.seats[h].ready)) ? { t: 'ready' } : null;
      case 'capsule': return !me.opened ? { t: 'open' } : !me.ready ? { t: 'ready' } : null;
    }
    return null;
  }
  private watch(v: View) {
    const { n, a, b, kind, s } = v.swap!, m = this.mem; this.seen = n; if (!m[a] || !m[b]) return;
    if (kind === 'palm') { this.palmed = true; m[a] = { c: null, his: true, bad: true, sure: true, suit: -1 }; return; }
    if (kind === 'glimpse') { if (s !== undefined) { if (m[a].c && m[a].c!.s !== s) m[a] = { ...m[a], c: null, sure: false, suit: s }; else { m[a].suit = s; if (m[a].c) m[a].sure = true; } } return; }
    if (kind === 'touch') return;
    let did = kind === 'swap'; if (kind === 'sleeve') { m[a].sure = m[b].sure = false; did = this.r() < 0.5; } else { const me = v.seats[this.seat]; if (this.r() > this.skill + 0.1 + (me.vice === 'espresso' ? 0.04 : 0) - (me.vice === 'whiskey' ? 0.04 : 0) - (me.buzz >= 4 ? 0.03 : 0)) did = !did; }
    if (did) [m[a], m[b]] = [m[b], m[a]];
  }
  private perform(v: View): Action | null {
    const g = v.mg!, key = g.id + ':' + g.i, st = g.steps[g.i]; if (g.i === 0 && this.mgAt !== key) this.mgT = 0; this.mgT += 50;
    if (key !== this.mgAt) { this.mgAt = key; this.mgWait = g.kind === 'beat' ? 0 : 6 + Math.floor(this.r() * 10); }
    const good = this.r() < 0.55 + this.skill * 0.4;
    if (g.kind === 'beat') { if (this.mgT < st.p) return null; return { t: 'mg', i: g.i, x: st.p + (good ? (this.r() - 0.5) * st.w : st.w * 2) }; }
    if (--this.mgWait > 0) return null;
    return { t: 'mg', i: g.i, x: g.kind === 'needle' ? (good ? st.p + (this.r() - 0.5) * st.w * 1.2 : 2) : g.kind === 'arrows' ? (good ? st.p : (st.p + 1) % 4) : good ? 1 : 0 };
  }
  private board(v: View) { return v.board.filter((c): c is Card => !!c); }
  /** Crew hand strength minus his, as far as this bot knows, if my played card were `mine` and his row were `row`. */
  private edge(v: View, mine: Card | null, row: (Card | null)[]) {
    const b = this.board(v), crew = v.seats.flatMap((s, i) => i === this.seat ? (mine ? [mine] : []) : s.hand[s.play] ? [s.hand[s.play]] : []);
    const his = row.flatMap((c, i) => c && this.mem[i]?.his ? [c] : []);
    return (poker([...crew, ...b]).str - poker([...his, ...b]).str) / 15 ** 5;
  }
  /** Hold'em: best crew player minus him, plus a little for the crew combo, if my hand were `hand` and his row `row`. */
  private edgeH(v: View, hand: Card[], row: (Card | null)[]) {
    const b = this.board(v), hands = v.seats.map((s, i) => i === this.seat ? hand : s.hand), his = row.flatMap((c, i) => c && this.mem[i]?.his ? [c] : []);
    const top = Math.max(...hands.map(h => poker([...h, ...b]).str)), combo = COMBO[poker(hands.flat()).cls];
    return (top - poker([...his, ...b]).str) / 15 ** 5 + (combo - 1) * 0.25;
  }
  private bestPlay(v: View) { const me = v.seats[this.seat]; let k = me.play, e = -1e9; me.hand.forEach((c, i) => { const x = this.edge(v, c, this.mem.map(m => m.c)); if (x > e + 0.001) { e = x; k = i; } }); return k; }
  /** How much a swap into spot i helps, and the card I would play after it. */
  private gain(v: View, i: number) {
    const me = v.seats[this.seat], m = this.mem[i], c = m.c; if (!c || !m.his) return 0;
    if (v.rules === 'holdem') { // try giving each of my cards
      const row = this.mem.map(x => x.c), now = this.edgeH(v, me.hand, row); let best = -1e9, k = 0;
      me.hand.forEach((gave, j) => { const x = this.edgeH(v, me.hand.map((y, q) => q === j ? c : y), row.map((y, q) => q === i ? gave : y)); if (x > best) { best = x; k = j; } });
      this.giveFor[i] = k; return (best - now) * (m.sure ? 1 : 0.45) - (c.r >= 12 ? 0.05 * v.heat / 10 : 0) - (c.fx === 'curse' ? 0.6 : 0);
    }
    const row = this.mem.map(x => x.c), now = this.edge(v, me.hand[me.play], row);
    const spare = me.hand.findIndex((_, j) => j !== me.play), gave = me.hand[spare]; if (!gave) return 0;
    const after = row.map((x, j) => j === i ? gave : x), hand = me.hand.map((x, j) => j === spare ? c : x);
    const best = Math.max(...hand.map(x => this.edge(v, x, after)));
    return (best - now) * (m.sure ? 1 : 0.45) - (c.r >= 12 ? 0.05 * v.heat / 10 : 0) - (c.fx === 'curse' ? 0.6 : 0);
  }
  private live(v: View, people: number[]): Action | null {
    const me = v.seats[this.seat]; if (me.reach && me.vice === 'cigar' && !me.used && me.reach.exposed > 0.15) return { t: 'puff' };
    if (me.reach || !this.mem.length) return null;
    if (v.stage !== this.stage) { this.stage = v.stage; this.tried.clear(); }
    const others = v.pings.filter(p => p.seat !== this.seat), mine = v.pings.filter(p => p.seat === this.seat), avoid = (i: number) => this.mem[i].bad || this.talk && others.some(p => p.slot === i && p.mark === 2);
    for (const e of v.ev) if (e.n > this.heard) { this.heard = e.n; const m = this.mem[e.slot!]; if (e.t === 'squawk' && m) { if (e.v! < 0) { if (!m.sure || this.r() < 0.5) m.bad = true; } else if (m.c?.s === e.v) m.sure = true; else if (!m.sure && m.c) this.mem[e.slot!] = { ...m, c: null, sure: false, suit: e.v! }; } if (e.t === 'swap' && m) { m.c = null; m.sure = false; } }
    // 1. play my best card for what is on the board
    const bp = v.rules === 'holdem' ? me.play : this.bestPlay(v); if (bp !== me.play && this.r() < 0.5) return { t: 'play', i: bp };
    // 2. say what only I know
    if (this.talk && mine.length < 4) {
      const warn = this.mem.findIndex((m, i) => m.bad && m.his && !mine.some(p => p.slot === i)); if (warn >= 0) { this.wait = 10; return { t: 'ping', slot: warn, mark: 2 }; }
      const tell = this.mem.map((_, i) => i).filter(i => this.mem[i].sure && this.mem[i].his && this.mem[i].c && !v.pings.some(p => p.slot === i) && this.mem[i].c!.r >= 11)[0];
      if (tell !== undefined && mine.filter(p => p.mark > 2).length < 2) { this.wait = 12; return { t: 'ping', slot: tell, mark: 3 + this.mem[tell].c!.s }; }
    }
    // 3. keep a reaching crewmate safe
    const thief = v.seats.findIndex((s, i) => i !== this.seat && s.reach), act = v.seats.some((s, i) => i !== this.seat && s.mg);
    const danger = thief >= 0 && v.gaze.kind !== 'away' && v.gaze.kind !== 'lure';
    const near = v.seats.some((s, i) => s.reach && s.reach.exposed > 0.15 && Math.abs(i - this.seat) <= 1);
    if (me.vice === 'cigar' && !me.used && near && v.gaze.kind === 'look') return { t: 'puff' };
    if (this.cover && danger && !me.watch && this.r() < 0.6) { const t = this.pick(v); if (t) { this.wait = 8; return t; } }
    // 4. swap
    const cand = this.mem.map((_, i) => i).filter(i => !this.tried.has(i) && !avoid(i)).map(i => {
      const told = this.talk ? others.find(p => p.slot === i && p.mark > 2) : undefined;
      return { i, w: this.gain(v, i) + (told && !this.mem[i].c ? 0.3 : 0) };
    }).sort((a, b) => b.w - a.w)[0];
    if (me.powers.includes('recycle') && me.off !== 'recycle' && !v.spent.includes('recycle') && me.hand.some((c, j) => j !== me.play && c.r < 7)) return { t: 'power', id: 'recycle' };
    if (me.powers.includes('swap') && me.off !== 'swap' && !v.spent.includes('swap') && cand && cand.w > 0.5) { this.tried.add(cand.i); return { t: 'power', id: 'swap', slot: cand.i }; }
    const able = !me.cuffed && me.lifts > 0 && cand && cand.w > 0.3;
    for (let i = 0; i < v.tricks.length; i++) { const k = trick(v.tricks[i].id).kind; if (me.vice !== 'steak' && (k === 'cool' && v.heat >= 4 || able && (k === 'quick' && !me.quick || k === 'decoy' && !me.shield || k === 'ghost' && !me.ghost))) return { t: 'trick', i }; }
    if (me.powers.includes('pick') && me.off !== 'pick' && !v.spent.includes('pick') && !me.cuffed && v.gaze.kind === 'away' && v.away > 900 && this.palmed) { this.wait = 4; return { t: 'reach', slot: SLEEVE }; }
    if (able && (v.gaze.kind === 'away' && v.away > 500 || v.gaze.kind === 'lure' && this.r() > this.skill || !this.cover && this.r() < 0.1)) { if (me.watch) return { t: 'watch' }; this.wait = 4; this.tried.add(cand.i); return v.rules === 'holdem' ? { t: 'reach', slot: cand.i, give: this.giveFor[cand.i] ?? 0 } : { t: 'reach', slot: cand.i }; }
    // a bold board swap when nothing in his row helps and it is late
    if (!able && !me.cuffed && me.lifts > 0 && v.stage === 2 && v.gaze.kind === 'away' && v.away > 1500 && this.r() < 0.05) { const b = this.boardSwap(v); if (b >= 0) { this.wait = 4; return { t: 'reach', slot: BOARD + b }; } }
    // 5. stand watch when someone should and I have least to do
    const watching = v.seats.some(s => s.watch), idle = (i: number) => { const s = v.seats[i]; return !s.reach && !s.mg && (s.lifts === 0 || s.cuffed > 0); };
    const guard = v.seats.map((_, i) => i).filter(i => !people.includes(i) || i === this.seat).sort((a, b) => +idle(b) - +idle(a) || a - b)[0];
    if (this.cover && !watching && guard === this.seat && !able && (v.seats.length >= 3 || me.lifts === 0) && this.r() < 0.7) return { t: 'watch' };
    if (me.watch && able && v.seats.filter(s => s.watch).length > 1) return { t: 'watch' };
    // 6. open a window for whoever still has a swap
    const need = v.seats.some((s, i) => i !== this.seat && s.lifts > 0 && !s.cuffed && (!s.ready || people.includes(i)));
    if (this.cover && need && !act && !me.watch && (!able || this.r() < 0.5) && this.r() < 0.22) { const t = this.pick(v); if (t) return t; }
    if (people.length) return me.ready || !people.every(h => v.seats[h].ready) ? null : { t: 'ready' };
    if (!able && !me.ready && (v.left < 5000 || !need)) return { t: 'ready' };
    return null;
  }
  private boardSwap(v: View) {
    if (v.rules === 'holdem') return -1;
    const me = v.seats[this.seat], spare = me.hand.findIndex((_, j) => j !== me.play), gave = me.hand[spare]; if (!gave) return -1;
    const row = this.mem.map(m => m.c), now = this.edge(v, me.hand[me.play], row); let best = -1, w = 0.8;
    v.board.forEach((c, i) => { if (!c) return; const saved = v.board[i]; v.board[i] = gave; const x = Math.max(...me.hand.map((h, j) => this.edge(v, j === spare ? c : h, row))) - now; v.board[i] = saved; if (x > w) { w = x; best = i; } });
    return best;
  }
  private pick(v: View): Action | null {
    if (v.seats[this.seat].vice === 'steak') return null;
    let best = -1, s = 900; v.tricks.forEach((t, i) => { if (trick(t.id).kind === 'distract' && t.ms > s) { s = t.ms; best = i; } });
    if (best >= 0) return { t: 'trick', i: best };
    return v.cough.cd <= 0 ? { t: 'trick', i: -1 } : null;
  }
}
