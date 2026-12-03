// Records one real round (bots in every seat, seat 0's view) for the renderer comparison page, public/compare.html.
// Three moments are scripted so the clip shows them: a fake itch on the flop, a missed cuff cheat on the turn,
// and a muck cheat a crewmate catches on the river. Output: public/demo/round.json, one view per 100 ms.
//   npm run build:engine && node test/record-demo.mjs
import fs from 'node:fs';
import { Game } from '../server/gen/game.mjs';
import { Bot } from '../server/gen/bot.mjs';

const g = new Game(4242, 3), bots = g.seats.map((_, i) => new Bot(i, 0.85, 7)), act0 = g.act.bind(g);
let catcher = false; g.act = (i, a) => (a.t === 'watch' || (a.t === 'catch' && !catcher) || (a.t === 'ready' && g.phase === 'showdown')) ? false : act0(i, a); // nobody watches, only the script calls
const frames = [], keep = v => { const { offers, menu, spent, rerollCost, tricks, cough, mg, ...rest } = v; return rest; };
let t = 0, rec = false, after = 0, seen = 0, fresh = []; const plan = { 0: 'itch', 1: 'cuff', 2: 'muck' }, done = new Set();
while (++t < 400000) {
  g.step(); bots.forEach((b, i) => { const a = b.think(g.view(i), []); if (a) g.act(i, a); });
  if (!rec && g.phase === 'reveal') rec = true;
  if (!rec) continue;
  if (g.phase === 'live') {
    g.seats.forEach(s => { s.watch = false; }); g.cheats = g.cheats.filter(c => c.ours); // only the scripted ones
    const k = plan[g.street], due = [8000, 6000, 6000][g.street];
    if (k && !done.has(g.street) && g.left < due && !g.tell) { done.add(g.street); g.cheats = [{ street: g.street, at: g.left, kind: k, ours: true }]; }
    if (g.tell?.kind === 'muck' && g.tell.left < g.tell.ms - 450) { catcher = true; act0(1, { t: 'catch' }); catcher = false; }
  } else if (g.phase !== 'reveal' && g.phase !== 'shuffle') g.cheats = [];
  for (const e of g.ev) if (e.n > seen) { seen = e.n; fresh.push(e); } // a view only carries the last 14, so keep every one
  if (t % 2 === 0) { const v = keep(g.view(0)); v.ev = fresh; fresh = []; frames.push(v); }
  if (g.phase === 'showdown' && ++after > 160) break; // 8 s of showdown
  if (rec && !['reveal', 'shuffle', 'live', 'showdown'].includes(g.phase)) break;
}
fs.mkdirSync(new URL('../public/demo/', import.meta.url), { recursive: true });
const out = new URL('../public/demo/round.json', import.meta.url); fs.writeFileSync(out, JSON.stringify(frames));
const evs = new Map(); for (const f of frames) for (const e of f.ev) evs.set(e.n, e); // (each frame holds only its new events)
console.log(frames.length, 'frames,', Math.round(fs.statSync(out).size / 1024), 'KB; events:', [...evs.values()].filter(e => ['cheat', 'catch', 'swap', 'board'].includes(e.t)).map(e => e.t + (e.s ? ':' + e.s : '')).join(' '));
