// Hold'em rules: each player's 2 + board vs his 2 + board, crew combo multiplier, give-card swaps, palm, muck, no leaks.
import { Game, setRules, poker, COMBO } from '../server/gen/game.mjs';
setRules('holdem');
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('  FAIL ' + m); } };
const C = (r, s) => ({ id: r * 10 + s + 1000 * Math.random() | 0, r, s, fx: '' });
let uid = 1; const card = (r, s) => ({ id: uid++, r, s, fx: '' });

/** A game at the start of a live street with chosen cards. */
function table(hands, his, board) {
  const g = new Game(5, hands.length);
  for (let t = 0; t < 20 * 200 && g.phase !== 'live'; t++) { g.seats.forEach((_, i) => g.act(i, { t: 'ready' })); g.step(); }
  g.cheats = []; g.moves = []; g.covered = {};
  g.seats.forEach((s, i) => { s.hand = hands[i].map(([r, q]) => card(r, q)); s.powers = []; });
  const decoy = [card(2, 3), card(3, 2)];
  g.slots = [card(...his[0]), decoy[0], card(...his[1]), decoy[1]]; g.his = [true, false, true, false];
  g.board = board.map(([r, q]) => card(r, q)); g.sleeve = [];
  return g;
}
const finish = g => { for (let t = 0; t < 20 * 200 && g.phase === 'live'; t++) { g.cheats = []; g.seats.forEach((_, i) => { if (!g.seats[i].ready) g.act(i, { t: 'ready' }); }); g.step(); } return g; };

// 1. the example from the design talk: board K♠ 9♥ 9♦ 4♣ 2♠
{
  const board = [[13, 0], [9, 1], [9, 2], [4, 3], [2, 0]];
  const g = finish(table([[[7, 3], [3, 3]], [[11, 1], [6, 0]], [[5, 2], [8, 2]]], [[13, 1], [8, 0]], board));
  ok(g.phase === 'showdown' && g.won === false, 'nobody beats kings and nines: round lost');
  const h = table([[[7, 3], [13, 1]], [[11, 1], [6, 0]], [[5, 2], [8, 2]]], [[3, 3], [8, 0]], board); finish(h);
  const s0 = h.seatScore(0), house = h.final.house, m = h.combo().mult;
  ok(h.won === true && s0.str > house.str, 'after the K steal, player 1 wins');
  const winners = h.seats.map((_, i) => h.seatScore(i)).filter(x => x.str > house.str);
  ok(h.final.crew.total === Math.round(winners.reduce((a, x) => a + x.total, 0) * m), `crew total = winners x combo (${h.final.crew.total})`);
  ok(h.points === Math.round(h.final.crew.total), 'points = crew total at bet 1');
}
// 2. crew combo: a pair among hole cards (no board) multiplies; the board does not count
{
  const g = table([[[10, 0], [4, 1]], [[10, 2], [6, 0]], [[12, 3], [7, 2]]], [[2, 1], [3, 0]], [[14, 0], [14, 1], [5, 3], [8, 0], [9, 2]]);
  const c = g.combo(); ok(c.hand === 'Pair' && c.mult === COMBO[1], 'combo: tens across two players make a pair, aces on the board ignored');
}
// 3. give: the card you choose goes to him
{
  const g = table([[[14, 0], [3, 1]], [[5, 1], [6, 0]], [[7, 2], [8, 2]]], [[13, 1], [12, 0]], [[2, 0], [4, 1], [9, 2], [10, 3], [11, 0]]);
  g.gaze = { to: 1, kind: 'away' }; g.gLeft = 99999;
  ok(g.act(0, { t: 'reach', slot: 0, give: 0 }), 'reach with give');
  for (let t = 0; t < 200 && g.seats[0].reach; t++) { g.gaze = { to: 1, kind: 'away' }; g.gLeft = 99999; g.step(); }
  ok(g.slots[0].r === 14 && g.seats[0].hand.some(c => c.r === 13), 'gave the ace as chosen, took his king');
  ok(!g.act(0, { t: 'play', i: 0 }), 'no play toggle in Hold\'em');
}
// 4. the palm is a pure swap: the sleeve does not count for him
{
  const g = table([[[5, 0], [3, 1]], [[5, 1], [6, 0]], [[7, 2], [8, 2]]], [[2, 1], [3, 0]], [[14, 0], [4, 1], [9, 2], [10, 3], [11, 0]]);
  g.sleeve = [card(14, 1)]; ok(g.houseCards().length === 2, 'palmed card is not in his hand');
}
// 5. no leak: the live view never depends on his hidden cards
{
  const mk = his => { uid = 1; const g = table([[[5, 0], [3, 1]], [[5, 1], [6, 0]], [[7, 2], [8, 2]]], his, [[2, 0], [4, 1], [9, 2], [10, 3], [11, 0]]); g.shown = 3; const v = g.view(0); return JSON.stringify([v.crew, v.hands, v.combo]); };
  ok(mk([[2, 1], [3, 0]]) === mk([[14, 1], [14, 3]]), 'live crew, hands and combo do not change with his cards');
}
// 6. muck aims at the player closest to beating him and takes their high card
{
  const g = table([[[5, 0], [12, 0]], [[14, 1], [13, 0]], [[7, 2], [3, 2]]], [[12, 1], [12, 3]], [[2, 0], [4, 1], [9, 2], [10, 3], [6, 0]]);
  g.cheats = [{ street: 0, at: g.left + 50, kind: 'muck' }]; g.tier; g.step();
  ok(g.tell?.kind === 'muck' && g.tell.at === 1, 'muck targets the strongest player');
  g.tell.left = 50; g.step(); ok(!g.seats[1].hand.some(c => c.r === 14), 'muck took their ace');
}
console.log(`holdem ${fails ? 'FAILED' : 'ok'}`); process.exit(fails ? 1 : 0);
