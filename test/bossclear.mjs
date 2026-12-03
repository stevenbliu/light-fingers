// node test/bossclear.mjs 40: real boss-level clears (score at the target when the level ends), against the same levels without a boss.
// Of the boss levels (1, 3, 5) played, how many end with the score at the target. 'none' = same levels, no boss.
import { Game, setRules } from '../server/gen/game.mjs';
if (process.env.LF_RULES) setRules(process.env.LF_RULES); // crew (old) or holdem
import { Bot } from '../server/gen/bot.mjs';
const N = +process.argv[2] || 40, ids = (process.argv[3] ?? 'none,veil,auditor,hawk,metronome,magpie,whisper,juggler,collector,bouncer,shark').split(',');
for (const b of ids) {
  let played = 0, clear = 0, runs = 0;
  for (let s = 0; s < N; s++) {
    const g = new Game(s * 104729 + 3, 3), bots = g.seats.map((_, i) => new Bot(i, 0.85, s)), boss = b === 'none' ? null : b; g.bosses = [null, boss, null, boss, null, boss];
    let t = 0, L = g.level, sc = 0, tg = 1;
    while (g.phase !== 'won' && g.phase !== 'lost' && ++t < 300000) {
      g.step(); bots.forEach((x, i) => { const a = x.think(g.view(i), []); if (a) g.act(i, a); });
      if (g.level !== L || g.phase === 'won' || g.phase === 'lost') { if ([1, 3, 5].includes(L)) { played++; clear += (g.phase === 'won' || (g.level !== L && sc >= tg)) ? 1 : 0; } L = g.level; }
      if (g.phase !== 'won' && g.phase !== 'lost') { sc = g.score; tg = g.target(); }
    }
    runs += g.phase === 'won';
  }
  console.log(b.padEnd(10), 'boss level cleared%', String(Math.round(clear / played * 100)).padStart(3), '(' + played + ')  run win%', Math.round(runs / N * 100));
}
