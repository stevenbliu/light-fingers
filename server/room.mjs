// One table. No timers or sockets of its own, so a Durable Object can host it too: call tick() about 20 times a second.
import { Game, DT, SAYS } from './gen/game.mjs';
import { Bot } from './gen/bot.mjs';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ', SEATS = 4, FILL = 3, HOLD_MS = 120000;
const BOT_NAMES = ['Moth', 'Vesper', 'Dice', 'Lark'];
export const makeCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), v => ALPHABET[v % ALPHABET.length]).join('');
export const cleanCode = v => { const s = typeof v === 'string' ? v.trim().toUpperCase() : ''; return s.length === 4 && [...s].every(c => ALPHABET.includes(c)) ? s : null; };
export const cleanName = v => (typeof v === 'string' ? v.slice(0, 64).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14) : '') || 'Player';
export const parse = s => { try { const m = JSON.parse(s); return m && typeof m === 'object' && !Array.isArray(m) ? m : null; } catch { return null; } };

export class Room {
  seats = []; game = null; rules = 'holdem'; bots = []; host = -1; acc = 0; sent = 0; dirty = false; emptyAt = 0; dead = false;
  constructor(code, now) { this.code = code; this.now = now; this.last = now(); }
  humans() { return this.seats.flatMap((s, i) => s.conn ? [i] : []); }
  join(conn, m) {
    let i = typeof m.token === 'string' ? this.seats.findIndex(s => s.token === m.token) : -1;
    const back = i >= 0;
    if (!back) {
      const t = this.now();
      if (this.game) i = this.seats.findIndex(s => s.bot && !s.conn && !(s.token && t - s.gone < HOLD_MS));
      else { i = this.seats.findIndex(s => !s.conn && (!s.token || t - s.gone >= HOLD_MS)); if (i < 0 && this.seats.length < SEATS) i = this.seats.push({}) - 1; }
      if (i < 0) { conn.send(JSON.stringify({ t: 'err', code: 'full', msg: 'That table is full' })); return false; }
      this.seats[i] = { token: crypto.randomUUID(), name: cleanName(m.name) };
    }
    const s = this.seats[i], old = s.conn;
    s.conn = conn; s.bot = false; s.gate = { n: 40, t: this.now() };
    if (old && old !== conn) old.close(4001, 'replaced');
    if (this.host < 0 || !this.seats[this.host]?.conn) this.host = i;
    conn.send(JSON.stringify({ t: 'welcome', seat: i, room: this.code, token: s.token }));
    this.roster(); this.sendView(i); this.emptyAt = 0; return true;
  }
  leave(conn) {
    const i = this.seats.findIndex(s => s.conn === conn); if (i < 0) return;
    const s = this.seats[i]; s.conn = null; s.gone = this.now();
    if (this.game) { s.bot = true; this.game.act(i, { t: 'release' }); this.bots[i] = this.newBot(i); }
    else if (!this.game) { s.bot = false; }
    if (this.host === i) this.host = this.humans()[0] ?? -1;
    if (!this.humans().length) this.emptyAt = this.now();
    this.roster();
  }
  newBot(i) { return new Bot(i, 0.88, (Math.random() * 1e9) | 0); }
  start(rules = this.rules) {
    this.rules = rules === 'crew' ? 'crew' : 'holdem';
    // seats whose player never came back before the deal are dropped
    const keep = this.seats.filter(s => s.conn), hostSeat = this.seats[this.host]; this.seats = keep;
    while (this.seats.length < FILL) this.seats.push({ name: BOT_NAMES[this.seats.length], bot: true });
    this.host = this.seats.indexOf(hostSeat);
    this.game = new Game(crypto.getRandomValues(new Uint32Array(1))[0], this.seats.length, this.rules);
    this.bots = this.seats.map((_, i) => this.newBot(i)); this.acc = 0; this.last = this.now();
    this.seats.forEach((s, i) => s.conn?.send(JSON.stringify({ t: 'welcome', seat: i, room: this.code, token: s.token })));
    this.roster(); this.dirty = true;
  }
  message(conn, text) {
    const i = this.seats.findIndex(s => s.conn === conn); if (i < 0) return;
    const g = this.seats[i].gate, t = this.now(); g.n = Math.min(40, g.n + (t - g.t) * 0.03); g.t = t;
    if (g.n < 1) return; g.n--;
    const m = parse(text); if (!m) return;
    if (m.t === 'ping') return conn.send(JSON.stringify({ t: 'pong', id: Number(m.id) || 0 }));
    if (m.t === 'start' || m.t === 'again') {
      if (i !== this.host) return conn.send(JSON.stringify({ t: 'err', code: 'host', msg: 'Only the host can deal' }));
      if (!this.game || ['won', 'lost'].includes(this.game.phase)) {
        if (this.game) this.seats = this.seats.filter(s => !s.bot || s.token && this.now() - s.gone < HOLD_MS && s.conn);
        this.host = this.seats.findIndex(s => s.conn === conn); this.start(m.rules ?? this.rules);
      }
      return;
    }
    if (m.t === 'say' && Number.isInteger(m.i) && SAYS[m.i]) return this.all({ t: 'say', seat: i, i: m.i });
    if (m.t === 'act' && this.game?.act(i, m.a)) this.dirty = true;
  }
  all(o) { const s = JSON.stringify(o); for (const x of this.seats) x.conn?.send(s); }
  roster() { this.all({ t: 'roster', host: this.host, room: this.code, playing: !!this.game, players: this.seats.map(s => ({ name: s.name, bot: !s.conn && !!this.game, on: !!s.conn })) }); }
  sendView(i) { const c = this.seats[i]?.conn; if (c && this.game) c.send(JSON.stringify({ t: 'v', v: this.game.view(i) })); }
  tick() {
    const t = this.now();
    if (this.emptyAt) { if (t - this.emptyAt > HOLD_MS) this.dead = true; this.last = t; return; } // frozen with nobody here
    if (!this.game) { this.last = t; return; }
    this.acc = Math.min(500, this.acc + t - this.last); this.last = t;
    const people = this.humans();
    while (this.acc >= DT) {
      this.acc -= DT; const p = this.game.phase, sw = this.game.swapN, gz = this.game.gaze; this.game.step();
      if (p !== this.game.phase || sw !== this.game.swapN || gz !== this.game.gaze) this.dirty = true;
      for (let i = 0; i < this.seats.length; i++) if (!this.seats[i].conn || this.autoplay) {
        if (!this.seats[i].conn) this.seats[i].bot = true;
        const a = this.bots[i].think(this.game.view(i), people); if (a && this.game.act(i, a)) this.dirty = true;
      }
    }
    if (this.dirty || t - this.sent >= 100) { this.dirty = false; this.sent = t; for (const i of people) this.sendView(i); }
  }
}
