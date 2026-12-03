// Headless bot runs (balance, stuck detection, determinism), scoring checks, hidden-info checks and a chaos fuzz.
import assert from 'node:assert';
import { Game, DT, VICES, TARGETS, TSCALE, score, poker, setRules } from '../server/gen/game.mjs';
if (process.env.LF_RULES) setRules(process.env.LF_RULES); // crew (old) or holdem
import { Bot } from '../server/gen/bot.mjs';
const N = +(process.argv[2] ?? 200);
// scoring
{
  let id = 0; const C = s => s.split(' ').map(x => ({ id: ++id, r: { J: 11, Q: 12, K: 13, A: 14 }[x.slice(0, -1)] ?? +x.slice(0, -1), s: 'shdc'.indexOf(x.at(-1)), fx: '' })), h = s => poker(C(s)).hand;
  for (const [s, e] of [['2s 3h 9d', 'High card'], ['2s 2h 9d', 'Pair'], ['2s 2h 9d 9c 5s', 'Two pair'], ['2s 2h 2d 9c', 'Three of a kind'], ['As 2h 3d 4c 5s', 'Straight'], ['10s Jh Qd Kc As 2d', 'Straight'], ['2s 5s 9s Js Ks', 'Flush'], ['2s 2h 2d 9c 9s', 'Full house'], ['2s 2h 2d 9c 9s 9h', 'Full house'], ['2s 2h 2d 2c 9s', 'Four of a kind'], ['5s 6s 7s 8s 9s Ah', 'Straight flush'], ['Ks As 2s 3s 4s', 'Flush'], ['', 'High card']]) if (s) assert.equal(h(s), e, s);
  const c = C('10s 10h 4d'); assert.equal(score(c, true).total, 68); c[0].fx = 'gilt'; assert.equal(score(c, true).total, 88); c[2].fx = 'curse'; assert.equal(score(c, false).total, 88); assert.equal(score(c, true).total, 66); c[2].fx = 'echo'; assert.equal(score(c, true).base, 28);
  const S = x => poker(C(x)).str; assert(S('Ah Ad 3c 4s 9h') > S('Kh Kd Qc Js 9d')); assert(S('Ah Ad Kc 4s 9h') > S('As Ac Qc Js 9d')); assert.equal(S('Ah Ad Kc 4s 9h'), S('As Ac Kd 4h 9c')); assert(S('As 2h 3d 4c 5s') < S('2s 3h 4d 5c 6s')); assert(S('2s 2h 2d 9c 9s') > S('As Ks Qs Js 9s')); assert.equal(poker(C('Ah Ad Kc 4s 9h 2c 3d')).used.length, 5);
  console.log('scoring ok');
}
function run(seed, n, o = {}) {
  const g = new Game(seed, n), bots = g.seats.map((_, i) => new Bot(i, o.skill ?? 0.85, seed, o.cover ?? true, o.talk ?? true)); let t = 0; const lv = [], st = { win: [], by: {} };
  while (g.phase !== 'won' && g.phase !== 'lost') {
    if (++t > 80 * 60 * 20) throw Error('stuck in ' + g.phase + ' seed ' + seed);
    const was = g.phase; g.step();
    if (o.bar !== undefined && g.phase === 'bar' && was !== 'bar') { g.menu = o.bar ? [o.bar] : []; g.seats.forEach(s => s.ready = true); if (o.bar) { g.seats[0].ready = false; if (o.free) g.chips += VICES.find(q => q.id === o.bar).cost; g.act(0, { t: 'order', id: o.bar }); g.seats[0].ready = true; } }
    if (g.phase === 'showdown' && was === 'live') { (st.win[g.level] ??= []).push(g.won); const k = g.boss ?? 'plain'; (st.by[k] ??= []).push(g.won); }
    if (was === 'showdown' && g.phase !== 'showdown' && g.phase !== 'capsule') lv[g.level] = g.score;
    if (!o.idle && (o.shop !== false || g.phase !== 'shop')) bots.forEach((b, i) => { const a = b.think(g.view(i), []); if (a && !o.drop?.includes(a.t)) g.act(i, a); });
  }
  return { g, min: t * DT / 60000, lv, st };
}
const table = [], bossT = {}, pw = {};
for (const n of [2, 3, 4]) for (const [tag, o] of [['team', {}], ['no shop', { shop: false }], ['no talking', { talk: false }], ['no cover', { cover: false }], ['no watch', { drop: ['watch', 'catch'] }], ['weak', { skill: 0.5 }], ['idle', { idle: true }]]) {
  let w = 0, min = 0, heat = 0, reach = 0, marker = 0, chips = 0; const L = {}, R = Array(6).fill(0), C = Array(6).fill(0), P = Array.from({ length: 6 }, () => []);
  for (let s = 0; s < N; s++) {
    const r = run(s * 7919 + n, n, o); w += r.g.phase === 'won'; min += r.min; heat += r.g.heat; reach += r.g.level + 1; marker += r.g.marker; for (const k in r.g.log) L[k] = (L[k] ?? 0) + r.g.log[k];
    r.st.win.forEach((x, i) => { C[i] += x.length; R[i] += x.filter(Boolean).length; }); r.lv.forEach((x, i) => P[i].push(x));
    if (tag === 'team') { for (const k in r.st.by) { const q = bossT[k] ??= [0, 0]; q[0] += r.st.by[k].filter(Boolean).length; q[1] += r.st.by[k].length; } for (const z of r.g.seats) for (const p of z.powers) { const q = pw[p] ??= [0, 0]; q[0] += r.g.phase === 'won'; q[1]++; } }
  }
  const f = k => ((L[k] ?? 0) / N).toFixed(1), med = a => a.sort((x, y) => x - y)[a.length >> 1] ?? '-';
  table.push({ n, tag, 'run win%': Math.round(w / N * 100), level: (reach / N).toFixed(1), min: (min / N).toFixed(1), swaps: f('swaps'), decoys: f('decoys'), caught: f('caught'), cheats: f('cheats'), catches: f('catches'), cries: f('cries'), deterred: f('deterred'), heat: (heat / N).toFixed(1), 'round win%': R.map((x, i) => C[i] ? Math.round(x / C[i] * 100) : '-').join(' '), 'median score': P.map(med).join(' ') });
}
console.table(table);
console.log('targets x' + [2, 3, 4].map(n => TSCALE[n]).join('/'), TARGETS.join(' '));
console.log('round win% by boss', Object.entries(bossT).map(([k, q]) => k + ' ' + Math.round(q[0] / q[1] * 100)).join(', '));
console.log('run win% when owned', Object.entries(pw).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]).map(([k, q]) => `${k} ${Math.round(q[0] / q[1] * 100)} (${q[1]})`).join(', '));
// vices: seat 0 buys the same vice every round that has a bar, everyone else stays dry
const vt = [];
for (const id of ['', ...VICES.map(q => q.id)]) {
  let w = 0, rw = 0, rn = 0, c = 0, h = 0; const M = N * 2; for (let s = 0; s < M; s++) { const { g, st } = run(s * 7919 + 3, 3, { bar: id }); w += g.phase === 'won'; c += g.log.caught; h += g.heat; st.win.forEach(x => { rn += x.length; rw += x.filter(Boolean).length; }); }
  vt.push({ vice: id || 'none', 'run win%': (w / M * 100).toFixed(1), 'round win%': (rw / rn * 100).toFixed(1), caught: (c / M).toFixed(2), heat: (h / M).toFixed(1) });
}
console.table(vt);
assert.equal(JSON.stringify(run(5, 3).g.view(0)), JSON.stringify(run(5, 3).g.view(0))); // determinism
// catching: right during a real tell pays and cools, during an itch it is a wrong call (both for a normal table and the Shark)
for (const boss of [null, 'shark']) for (const kind of ['cuff', 'itch']) {
  const g = new Game(77, 3); g.bosses = Array(6).fill(boss); let t = 0;
  while (!(g.phase === 'live' && g.left > 4000 && !g.tell)) { g.step(); g.seats.forEach(z => { z.ready = true; }); if (g.phase !== 'live') g.seats.forEach((_, i) => g.act(i, { t: 'ready' })); assert(++t < 20000, 'catch test never went live'); }
  g.seats.forEach(z => { z.watch = false; }); g.cheats = [{ street: g.street, at: g.left, kind }];
  while (!g.tell) { g.step(); assert(++t < 40000, 'no tell'); }
  const heat = g.heat, chips = g.chips; assert(g.act(0, { t: 'catch' }), 'catch refused'); const e = g.ev.at(-1);
  if (kind === 'itch') assert(e.t === 'catch' && !e.ok && g.heat === heat + 1, 'itch call should be wrong');
  else { assert(e.t === 'catch' && e.ok && !g.tell && g.chips > chips, 'real catch should pay: ' + JSON.stringify(e)); assert(g.heat <= heat, 'real catch must not add heat'); }
}
console.log('catch ok');
// showdown skip: the 14 s wait holds while anyone is not ready, and ends on the next tick once everyone is
{
  const g = new Game(91, 3); let t = 0;
  while (g.phase !== 'showdown') { g.step(); if (!['live', 'showdown'].includes(g.phase)) g.seats.forEach((_, i) => g.act(i, { t: 'ready' })); else if (g.phase === 'live') g.seats.forEach(z => { z.ready = true; }); assert(++t < 40000, 'showdown test never reached the showdown'); }
  const left = g.left; assert(left > 10000, 'showdown wait too short: ' + left);
  assert(g.act(0, { t: 'ready' }) && g.act(1, { t: 'ready' }), 'ready refused at the showdown');
  for (let k = 0; k < 20; k++) g.step(); assert.equal(g.phase, 'showdown', 'showdown ended with a seat not ready');
  assert(g.act(2, { t: 'ready' })); g.step(); assert.notEqual(g.phase, 'showdown', 'everyone ready did not end the showdown');
  console.log('showdown skip ok');
}
// hidden info
{
  let checked = 0; const seen = { sleeve: 0, palm: 0, glimpse: 0, touch: 0, covered: 0 };
  for (const seed of [11, 12, 13, 14, 15, 16]) {
    const g = new Game(seed, 3), bots = g.seats.map((_, i) => new Bot(i, 0.95, seed));
    for (let t = 0; t < 30000 && g.phase !== 'won' && g.phase !== 'lost'; t++) {
      g.step(); bots.forEach((b, i) => { const x = b.think(g.view(i), []); if (x) g.act(i, x); });
      const vs = [0, 1, 2].map(i => g.view(i)); if (g.phase === 'bar' && !g.seats[0].vice && seed % 2) { g.seats[0].vice = 'shades'; }
      if (g.phase === 'reveal') for (const [k, owner] of Object.entries(g.covered)) { seen.covered++; vs.forEach((v, i) => { assert.equal(!!v.slots[k].face, i === owner); if (i !== owner) assert.equal(v.house, null); }); }
      if (g.phase === 'shuffle' || g.phase === 'live') for (const v of vs) {
        checked++; const V = v.seats[v.you].vice; if (V === 'shades') { seen.shades = (seen.shades ?? 0) + 1; assert.notEqual(v.gaze.kind, 'lure'); assert(!['palm', 'glimpse'].includes(v.swap?.kind)); } if (v.smoke) { seen.smoke = (seen.smoke ?? 0) + 1; assert.equal(v.pings.length, 0); } if (V === 'espresso') seen.espresso = (seen.espresso ?? 0) + 1; assert.equal(v.house, null); assert.equal(v.sleeve.length, 0); const s = JSON.stringify(v); assert(!/seer|blind|covered":\{|seed/.test(s));
        for (const c of [...g.slots, ...g.sleeve, ...g.board.slice(g.shown), ...g.deck]) if (c && v.peek?.card.id !== c.id) assert(!s.includes(`{"id":${c.id},"r"`), 'leaked card'); assert(!/"real"|"card":/.test(JSON.stringify(v.tell ?? {})), 'tell leaks');
        if (v.swap) { seen[v.swap.kind] = (seen[v.swap.kind] ?? 0) + 1; if (v.swap.kind === 'sleeve') assert(v.swap.a < v.swap.b); if (v.swap.kind === 'touch') assert(!('r' in v.swap) && !('s' in v.swap)); }
      }
      if (g.move && ['palm', 'glimpse'].includes(g.move.m.kind)) assert.equal(vs.filter(v => v.swap.kind === g.move.m.kind).length, g.seats.filter((z, i) => z.vice !== 'shades' && (i === g.move.m.seer || z.powers.includes('keen'))).length, 'the seer and Keen Eyes are the only witnesses');
    }
  }
  for (const k of ['sleeve', 'palm', 'glimpse', 'touch', 'covered', 'shades']) assert(seen[k] > 0, 'never saw ' + k);
  console.log('hidden info ok', checked, 'views', JSON.stringify(seen));
}
// chaos
{
  let x = 12345; const r = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296, pick = a => a[Math.floor(r() * a.length)];
  const num = () => pick([-2, -1, 0, 1, 2, 3, 4, 5, 7, 99, 1.5, NaN, Infinity, null, 'x', undefined]); let acts = 0;
  for (let s = 0; s < 120; s++) {
    const g = new Game(s, 1 + s % 4); let t = 0; if (s % 3 === 0) g.level = 1 + 2 * (s % 2 + (s % 5 ? 1 : 0)); g.seats.forEach((z, i) => { z.powers = s % 2 ? ['pick', 'swap', 'recycle', 'gild'] : i ? ['keen', 'draw', 'lift', 'suit'] : ['recycle', 'echo', 'polish']; }); g.chips = 200;
    while (g.phase !== 'won' && g.phase !== 'lost' && t++ < 90000) {
      g.step(); for (let k = 0; k < 2; k++) { acts++; g.act(pick([0, 1, 2, 3, 9, -1]), pick([null, 3, {}, { t: 'x' }, { t: 'stake', i: num() }, { t: 'ready' }, { t: 'ping', slot: num(), mark: num() }, { t: 'reach', slot: num() }, { t: 'release' }, { t: 'trick', i: num() }, { t: 'mg', i: num(), x: num() }, { t: 'open' }, { t: 'buy', i: num() }, { t: 'reroll' }, { t: 'power', id: pick(['swap', 'recycle', 'x', null]), slot: num() }, { t: 'reach', slot: -2 }, { t: 'reach', slot: 100 + Math.floor(r() * 6) }, { t: 'play', i: num() }, { t: 'watch' }, { t: 'catch' }, { t: 'order', id: pick(['whiskey', 'steak', 'parrot', 'cigar', 'mustache', 'x', null, 4]) }, { t: 'puff' }])); }
      assert(Number.isFinite(g.chips) && g.chips >= 0 && Number.isFinite(g.heat) && g.heat >= 0 && Number.isFinite(g.gLeft), 'bad numbers');
      if (['reveal', 'shuffle', 'live', 'showdown'].includes(g.phase)) { const all = [...g.slots, ...g.board, ...g.sleeve, ...g.deck, ...g.seats.flatMap(z => z.hand), ...(g.tell?.card ? [g.tell.card] : [])], ids = new Set(all.map(c => c.id)); assert(all.length === 52 && ids.size === 52, 'card lost or doubled ' + all.length + '/' + ids.size); assert.equal(g.slots.length, g.his.length); for (const z of g.seats) { assert(z.powers.length <= 6 && new Set(z.powers).size === z.powers.length); assert(z.play >= 0 && z.play < Math.max(1, z.hand.length)); } }
    }
    assert(g.phase === 'won' || g.phase === 'lost', 'chaos stuck');
  }
  console.log('chaos ok', acts, 'actions');
}
