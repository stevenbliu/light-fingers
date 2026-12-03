// Balance probe (bots, no browser): node test/balance.mjs n 60 3,4 | boss 40 | pow 40 <ids>. Modes: per crew size, per boss round (forced on levels 2,4,6), per power (given to everyone from the start). For boss levels use test/bossclear.mjs.
import { Game, setRules, tune } from '../server/gen/game.mjs';
if (process.env.LF_RULES) setRules(process.env.LF_RULES); // crew (old) or holdem
if (process.env.LF_TUNE) tune(...process.env.LF_TUNE.split(',').map(Number)); // Hold'em: target scale, rig share
import { Bot } from '../server/gen/bot.mjs';
const mode = process.argv[2], N = +process.argv[3] || 30;
function run(seed, n, setup) {
  const g = new Game(seed, n), bots = g.seats.map((_, i) => new Bot(i, 0.85, seed)); setup?.(g); let t = 0; const R = [];
  while (g.phase !== 'won' && g.phase !== 'lost') { if (++t > 300000) throw Error('stuck'); const was = g.phase; g.step(); if (was === 'live' && g.phase === 'showdown') R.push([g.level, g.won, g.boss]); bots.forEach((b, i) => { const a = b.think(g.view(i), []); if (a) g.act(i, a); }); }
  return { g, R };
}
const sum = (tag, rs) => { const lv = Array(6).fill(0).map(() => [0, 0]); let w = 0, L = 0, sc = Array(6).fill(0).map(() => []); for (const { g, R } of rs) { w += g.phase === 'won'; L += g.level + 1; for (const [l, ok] of R) { lv[l][0] += ok; lv[l][1]++; } } console.log(tag.padEnd(14), 'run%', String(Math.round(w / rs.length * 100)).padStart(3), 'reach', (L / rs.length).toFixed(1), 'round% by level', lv.map(([a, b]) => b ? Math.round(a / b * 100) : '-').join(' ')); };
if (mode === 'n') for (const n of (process.argv[4] ?? '2,3,4').split(',').map(Number)) sum('n=' + n, Array.from({ length: N }, (_, s) => run(s * 7919 + n, n)));
if (mode === 'boss') { const ids = (process.argv[4] ?? 'veil,auditor,hawk,metronome,magpie,whisper,juggler,collector,bouncer,shark').split(','); for (const b of ids) { let rw = 0, rn = 0; for (let s = 0; s < N; s++) { const { R } = run(s * 104729 + 3, 3, g => { g.bosses = [null, b, null, b, null, b]; }); for (const [l, ok, bb] of R) if (bb === b) { rw += ok; rn++; } } console.log(b.padEnd(10), 'boss-round win%', Math.round(rw / rn * 100), '(' + rn + ')'); } }
if (mode === 'pow') { const ids = process.argv[4].split(','); for (const p of ['', ...ids]) sum(p || 'none', Array.from({ length: N }, (_, s) => run(s * 7919 + 3, 3, g => { if (p) g.seats.forEach(z => z.powers.push(p)); }))); }
