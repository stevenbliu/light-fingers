// Plays the practice round through the engine: once as a good student, once making every mistake it can.
import { Tutorial, TUT_STEPS } from '../server/gen/tutorial.mjs';
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('  FAIL ' + m); } };

function run(sloppy) {
  const g = new Tutorial(), seen = [], t = { find: null, cheatCaught: false, wrongCall: false, failedTrick: false, blocked: false };
  let mgFails = 0;
  for (let k = 0; k < 20 * 60 * 5 && g.id !== 'done'; k++) {
    const v = g.view(0), id = v.tut.id; if (seen.at(-1) !== id) seen.push(id);
    const me = v.seats[0];
    if (v.tut.wait) { g.act(0, { t: 'next' }); continue; }
    switch (id) {
      case 'find': {
        if (!t.blocked) { t.blocked = true; ok(!g.act(0, { t: 'reach', slot: 0 }), 'reach is blocked before the swap step'); }
        const best = g.slots.reduce((b, c, i) => g.his[i] && (b < 0 || c.r > g.slots[b].r) ? i : b, -1), slot = sloppy ? (best + 1) % g.slots.length : best;
        if (g.ok === null) { g.act(0, { t: 'ping', slot, mark: 1 }); t.find = g.ok; ok(g.view(0).tut.at === best, 'find shows his best card'); }
        break;
      }
      case 'trick':
        if (!me.mg) g.act(0, { t: 'trick', i: 0 });
        else if (v.mg) { const st = v.mg.steps[v.mg.i], bad = sloppy && mgFails < 2; if (bad) mgFails++; g.act(0, { t: 'mg', i: v.mg.i, x: bad ? -9 : v.mg.kind === 'needle' ? st.p : 1 }); if (bad && mgFails === 2) t.failedTrick = true; }
        break;
      case 'swap': if (!me.reach) g.act(0, { t: 'reach', slot: v.tut.at }); break;
      case 'play': g.act(0, { t: 'play', i: me.hand.findIndex(c => c.r === Math.max(...me.hand.map(x => x.r))) }); break;
      case 'catch':
        if (sloppy && !t.wrongCall && !v.tell) { t.wrongCall = g.act(0, { t: 'catch' }); }
        else if (v.tell) { t.cheatCaught = g.act(0, { t: 'catch' }); }
        break;
      case 'watch': if (!me.watch) g.act(0, { t: 'watch' }); break;
      case 'show': if (v.phase === 'showdown' && !me.ready && g.left < 12000) g.act(0, { t: 'ready' }); break;
    }
    g.step();
  }
  const v = g.view(0); if (g.id === 'done') seen.push('done');
  ok(g.id === 'done', `${sloppy ? 'sloppy' : 'good'}: reached done (stuck at ${g.id}, phase ${g.phase})`);
  ok(seen.join() === TUT_STEPS.join(), `${sloppy ? 'sloppy' : 'good'}: every step in order: ${seen.join(' ')}`);
  ok(t.find === !sloppy, 'find marks right or wrong as expected');
  ok(t.cheatCaught, 'caught the held cheat');
  if (sloppy) { ok(t.failedTrick, 'a failed trick is retried'); }
  else ok(v.won === true, 'swapping his best card wins the round');
  ok(g.log.cheats === 0, 'no cheat ever lands');
  return { seconds: Math.round(g.tick * 50 / 1000), won: v.won, steps: seen.length };
}
const a = run(false), b = run(true);
console.log(`tutorial ${fails ? 'FAILED' : 'ok'}: good student ${a.seconds} s (won ${a.won}), sloppy ${b.seconds} s (won ${b.won})`);
process.exit(fails ? 1 : 0);
