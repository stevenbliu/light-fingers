// Real WebSockets: join, full table, rejoin by token, host migration, junk, hidden info on the wire, a played round.
import assert from 'node:assert';
import WebSocket from 'ws';
import { createServer } from '../server/server.mjs';
const srv = await createServer(), port = await srv.listen(0, '127.0.0.1');
const until = async (f, what, ms = 20000) => { const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw Error('timeout: ' + what); await new Promise(r => setTimeout(r, 20)); } };
async function client(join) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), c = { ws, errs: [], views: 0, leaks: 0 };
  ws.on('message', d => {
    const m = JSON.parse(d); if (m.t === 'welcome') Object.assign(c, m); if (m.t === 'roster') c.roster = m; if (m.t === 'err') c.errs.push(m.code); if (m.t === 'say') c.said = m;
    if (m.t === 'v') { c.v = m.v; c.views++; if (['shuffle', 'live'].includes(m.v.phase) && m.v.slots.some(s => s.face)) c.leaks++; assert(!/seed/i.test(String(d))); }
  });
  ws.on('close', k => { c.closed = k; });
  await new Promise((r, j) => { ws.on('open', r); ws.on('error', j); });
  c.tx = o => ws.send(JSON.stringify(o)); c.act = a => c.tx({ t: 'act', a }); if (join) c.tx({ t: 'join', ...join });
  return c;
}
const A = await client({ name: 'Ana<script>' }); await until(() => A.room, 'create'); await until(() => A.roster, 'roster'); assert.equal(A.roster.players[0].name, 'Anascript');
const B = await client({ name: 'B', room: A.room.toLowerCase() }), C = await client({ name: 'C', room: A.room }), D = await client({ name: 'D', room: A.room });
await until(() => A.roster?.players.length === 4, 'four seats');
const E = await client({ name: 'E', room: A.room }); await until(() => E.errs.includes('full'), 'full');
E.tx({ t: 'join', room: 'ZZZZ' }); await until(() => E.errs.includes('no_room') || E.errs.length > 1, 'no room');
B.tx({ t: 'start' }); await until(() => B.errs.includes('host'), 'host only');
A.tx({ t: 'start' }); await until(() => [A, B, C, D].every(c => c.v?.phase === 'intro'), 'intro'); for (const c of [A, B, C, D]) c.act({ t: 'ready' }); await until(() => A.v.phase === 'stake', 'stake'); await until(() => D.v.phase === 'stake', 'stake');
for (const c of [A, B, C, D]) c.act({ t: 'stake', i: 1 });
await until(() => A.v.phase === 'reveal', 'reveal'); assert.equal(A.v.bet, 1); assert(A.v.slots.every(s => s.face)); assert.equal(A.v.house, null); assert.equal(A.v.rules, 'holdem'); assert.equal(A.v.slots.filter(s => s.his).length, 2); /* Hold'em by default: he holds 2 */ assert.equal(A.v.board.length, 5); assert(A.v.board.every(c => c === null)); assert(A.v.seats.every(s => s.hand.length === 2));
// junk
for (const j of ['', '{', '[]', 'null', '{"t":"act"}', '{"t":"act","a":{"t":"reach","slot":1e9}}', '{"t":"act","a":{"t":"ping","slot":"__proto__","mark":1}}', '{"t":"say","i":"x"}', 'x'.repeat(1500)]) D.ws.send(j);
D.ws.send(Buffer.from([1, 2, 3])); D.tx({ t: 'say', i: 0 }); await until(() => A.said?.seat === D.seat, 'say after junk');
await until(() => A.v.phase === 'shuffle', 'shuffle'); A.act({ t: 'reach', slot: 0 }); assert(!A.v.seats[0].reach);
// disconnect: bot takes over, token returns the seat, stranger cannot have it
const tokenA = A.token, seatA = A.seat; A.ws.close(); await until(() => B.roster.host !== seatA && B.roster.players[seatA].bot, 'host migrates');
const F = await client({ name: 'F', room: B.room }); await until(() => F.errs.includes('full'), 'held seat');
const A2 = await client({ room: B.room, token: tokenA }); await until(() => A2.seat === seatA && A2.v, 'rejoin');
const A3 = await client({ room: B.room, token: tokenA }); await until(() => A2.closed === 4001, 'replaced');
await until(() => A3.v?.phase === 'live', 'live', 30000);
A3.act({ t: 'ping', slot: 1, mark: 1 }); await until(() => B.v.pings.length === 1, 'ping seen');
B.act({ t: 'trick', i: -1 }); await until(() => B.v.mg, 'minigame'); assert.equal(C.v.mg, null); B.act({ t: 'mg', i: 0, x: B.v.mg.steps[0].p }); await until(() => C.v.gaze.kind === 'away' && C.v.gaze.to === B.seat, 'a good step pulls his eyes');
assert.equal(A3.v.board.filter(Boolean).length, 3); C.act({ t: 'ping', slot: 0, mark: 1 }); await until(() => D.v.pings.some(p => p.seat === C.seat && p.slot === 0), 'mark seen');
C.act({ t: 'reach', slot: 2 }); await until(() => D.v.seats[C.seat].reach?.slot === 2 || D.v.seats[C.seat].cuffed || D.v.ev.some(e => e.t === 'swap' && e.seat === C.seat), 'reach seen');
D.act({ t: 'watch' }); await until(() => A3.v.seats[D.seat].watch || A3.v.phase !== 'live', 'watch seen');
await until(() => !D.v.seats[C.seat].reach && !B.v.mg, 'reach and minigame end');
for (let k = 0; k < 3 && A3.v.phase === 'live'; k++) { const st = A3.v.stage; for (const c of [A3, B, C, D]) if (!c.v.seats[c.seat].ready) c.act({ t: 'ready' }); await until(() => A3.v.stage !== st || A3.v.phase !== 'live', 'next street'); }
await until(() => A3.v.phase === 'showdown', 'showdown'); assert.equal(A3.v.board.filter(Boolean).length, 5); assert(A3.v.slots.some(s => s.his)); assert(typeof A3.v.won === 'boolean');
for (const c of [A3, B, C, D]) c.act({ t: 'ready' }); await until(() => ['capsule', 'shop'].includes(A3.v.phase), 'capsule or shop'); if (A3.v.phase === 'capsule') { B.act({ t: 'open' }); await until(() => B.v.seats[B.seat].pull, 'pull'); } else assert.equal(B.v.offers.length, 4);
for (const c of [A3, B, C, D]) assert.equal(c.leaks, 0);
// flood is limited, not fatal
for (let k = 0; k < 400; k++) D.act({ t: 'ready' }); D.tx({ t: 'ping', id: 1 });
// solo with bots
const S = await client({ name: 'Solo' }); await until(() => S.room, 'solo'); S.tx({ t: 'start' }); await until(() => S.v?.seats.length === 3, 'bots fill'); S.act({ t: 'ready' }); await until(() => S.v.phase === 'stake', 'bots do not hold the intro', 5000); S.act({ t: 'stake', i: 0 }); await until(() => S.v.phase === 'reveal', 'bots do not hold the stake', 5000);
console.log('net ok');
for (const c of [A3, B, C, D, E, F, S]) c.ws.close(); await srv.close();
