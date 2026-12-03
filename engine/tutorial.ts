// Practice round: one scripted round that holds the clock and his eyes until the player has done each step. See docs/DESIGN.md "Tutorial".
import type { Action, TutStep, View } from './types.ts';
import { Game, DT, STREET_MS } from './game.ts';
import { poker } from './score.ts';

export const TUT_STEPS: TutStep[] = ['his', 'track', 'find', 'trick', 'swap', 'play', 'catch', 'watch', 'show', 'done'];
const HOLD = 6000, AWAY = 60000, FAST = 2500, SHUFFLE_MS = 1500;
const YOU = 0;

/** His best card's slot (rank, then the first). */
function bestSlot(g: Game) { let b = -1; g.slots.forEach((c, i) => { if (g.his[i] && (b < 0 || c.r > g.slots[b].r)) b = i; }); return b; }
/** Would the crew win at showdown if seat 0 traded its spare for his best card and played it? And lose if not? */
function good(g: Game) {
  const b = bestSlot(g), you = g.seats[YOU], k = g.spare(YOU); if (b < 0 || k < 0 || g.slots[b].r < 12) return false;
  const board = g.board, house = g.houseCards(), crew = g.crewCards(), took = g.slots[b], gave = you.hand[k];
  const before = poker([...crew, ...board]).str < poker([...house, ...board]).str;
  const crew2 = [took, ...g.seats.slice(1).map(s => s.hand[s.play])], house2 = house.map(c => c === took ? gave : c);
  return before && poker([...crew2, ...board]).str > poker([...house2, ...board]).str;
}

export class Tutorial extends Game {
  stepI = 0; ok: boolean | null = null; waitNext = false; private at = -1; private hand: number[] = []; private street0 = 0; private stolen = -1; private evAt = 0;
  constructor(seed = 0) { super(Tutorial.pick(seed), 3); Tutorial.setup(this); }
  /** The first deal (from fixed seeds) where swapping his best card turns the round. */
  static pick(seed: number) { for (let s = seed; s < seed + 400; s++) { const g = new Game(1000 + s, 3); Tutorial.setup(g); if (good(g)) return 1000 + s; } return 1000 + seed; }
  /** Straight to the reveal: no intro, stake or bar; no cheats or secrets; tricks that are easy to read. */
  static setup(g: Game) {
    g.bosses = g.bosses.map(() => null); (g as unknown as { startRound(): void }).startRound();
    g.cheats = []; g.covered = {};
    g.seats.forEach(s => { s.tricks = ['spill', 'chips']; });
    const n = g.slots.length, b = bestSlot(g);
    const other = (x: number, not: number[]) => { for (let d = 0; d < n; d++) { const y = (x + d) % n; if (!not.includes(y)) return y; } return 0; };
    const x = other(b + 1, [b]), y = other(x + 1, [b, x]), z = other(y + 1, [b, x, y]);
    g.moves = [{ a: b, b: x }, { a: y, b: z }, { a: x, b: y }].map(m => ({ kind: 'swap' as const, ...m, ms: SHUFFLE_MS, blind: [], seer: -1, what: 'r' as const }));
  }
  get id(): TutStep { return TUT_STEPS[this.stepI]; }
  private go(id: TutStep) { this.stepI = TUT_STEPS.indexOf(id); this.ok = null; this.waitNext = false; this.at = -1; this.enterStep(); }
  private enterStep() {
    const me = this.seats[YOU];
    if (this.id === 'trick') { this.gaze = { to: YOU, kind: 'look' }; this.gLeft = AWAY; }
    if (this.id === 'swap') { this.gaze = { to: YOU, kind: 'away' }; this.gLeft = AWAY; this.hand = me.hand.map(c => c.id); this.at = bestSlot(this); me.lifts = Math.max(1, me.lifts); }
    if (this.id === 'track') this.left = Math.min(this.left, 600);
    if (this.id === 'play') this.at = -2;
    if (this.id === 'catch') { this.seats.forEach(s => { s.watch = false; }); this.gaze = { to: -1, kind: 'look' }; this.gLeft = AWAY; this.cheats = [{ street: this.street, at: this.left + DT, kind: 'cuff' }]; }
    if (this.id === 'watch') { this.gaze = { to: -1, kind: 'look' }; this.gLeft = AWAY; }
    if (this.id === 'show') { this.street0 = this.street; this.left = Math.min(this.left, FAST); this.gLeft = 800; }
  }
  override act(seat: number, a: Action): boolean {
    if (!a || typeof a !== 'object') return false;
    if (a.t === 'next') { if (seat !== YOU || !this.waitNext) return false; this.go(TUT_STEPS[this.stepI + 1]); return true; }
    if (this.id === 'done') return false;
    if (a.t === 'reach' && !['swap', 'play', 'show'].includes(this.id)) return false; // nobody gets caught before learning when it is safe
    if (a.t === 'watch' && this.id === 'catch') return false;
    const r = super.act(seat, a); if (!r || seat !== YOU) return r;
    const me = this.seats[YOU];
    if (this.id === 'find' && a.t === 'ping' && a.mark && this.ok === null) { this.at = bestSlot(this); this.ok = a.slot === this.at; this.waitNext = true; }
    if (this.id === 'play' && a.t === 'play' && me.hand[a.i]?.id === this.stolen) this.go('catch');
    if (this.id === 'watch' && a.t === 'watch' && me.watch) { this.ok = true; this.waitNext = true; }
    return r;
  }
  override step() {
    if (this.id === 'done') { this.tick++; return; }
    const me = this.seats[YOU];
    if (this.id === 'show' && this.phase === 'showdown' && (this.left <= DT || me.ready)) { this.go('done'); return; }
    super.step();
    const evs = this.ev.filter(e => e.n > this.evAt); this.evAt = this.evN; // events from act() and from this step
    switch (this.id) {
      case 'his': this.left = Math.max(this.left, HOLD); this.waitNext = true; break;
      case 'track': if (this.phase === 'live') this.go('find'); break;
      case 'find': this.left = Math.max(this.left, HOLD); this.gaze = { to: -1, kind: 'look' }; this.gLeft = AWAY; break;
      case 'trick': {
        this.left = Math.max(this.left, HOLD);
        const end = evs.find(e => e.t === 'trick' && e.seat === YOU);
        if (end?.ok) this.go('swap');
        else if (end) { this.ok = false; if (!me.tricks.length) me.tricks = ['spill', 'chips']; this.gaze = { to: YOU, kind: 'look' }; this.gLeft = AWAY; }
        else if (!me.mg && this.gaze.kind !== 'look') { this.gaze = { to: YOU, kind: 'look' }; this.gLeft = AWAY; }
        break;
      }
      case 'swap': {
        this.left = Math.max(this.left, HOLD); if (!me.reach) { this.gaze = { to: YOU, kind: 'away' }; this.gLeft = AWAY; }
        if (evs.some(e => e.t === 'swap' && e.seat === YOU)) {
          const c = me.hand.find(x => !this.hand.includes(x.id)); this.stolen = c?.id ?? -1;
          const cur = me.hand[me.play]; if (!c || cur?.id === c.id || c.r <= (cur?.r ?? 0)) this.go('catch'); else this.go('play');
        } else if (evs.some(e => e.t === 'caught' && e.seat === YOU)) { me.cuffed = 0; this.ok = false; }
        break;
      }
      case 'play': this.left = Math.max(this.left, HOLD); this.gaze = { to: YOU, kind: 'away' }; this.gLeft = AWAY; break;
      case 'catch': {
        this.left = Math.max(this.left, HOLD);
        if (this.tell) this.tell.left = Math.max(this.tell.left, 1000);
        if (evs.some(e => e.t === 'catch' && e.ok)) this.go('watch');
        else if (evs.some(e => e.t === 'catch' && !e.ok)) this.ok = false;
        else if (!this.tell && !this.cheats.length) this.cheats = [{ street: this.street, at: this.left + DT, kind: 'cuff' }];
        if (!this.tell) { this.gaze = { to: -1, kind: 'look' }; this.gLeft = AWAY; }
        break;
      }
      case 'watch': this.left = Math.max(this.left, HOLD); if (this.gaze.kind !== 'away') { this.gaze = { to: -1, kind: 'look' }; this.gLeft = AWAY; } break;
      case 'show':
        this.cheats = [];
        if (this.phase === 'live') { if (this.street !== this.street0) { this.street0 = this.street; this.left = Math.min(this.left, FAST); } this.seats.forEach((s, i) => { if (i !== YOU) s.ready = true; }); }
        if (this.phase === 'showdown') this.seats.forEach((s, i) => { if (i !== YOU) s.ready = true; });
        break;
    }
  }
  override view(you: number): View {
    const v = super.view(you);
    v.tut = { id: this.id, n: this.stepI, of: TUT_STEPS.length - 1, wait: this.waitNext && you === YOU, ok: this.ok, at: this.at };
    return v;
  }
}
export { STREET_MS };
