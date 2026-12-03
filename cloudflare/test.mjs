// Runs cloudflare/worker.mjs + the Table Durable Object in Node, with a small fake of the Workers runtime (WebSocketPair,
// 101 Responses, DO state with hibernatable sockets, storage and alarms, a namespace that can "evict" an object).
// A Node http + `ws` front door hands real sockets to the Worker, so the test/net.mjs checks run unchanged against it.
// Then: static assets, tick loop start/stop, the empty-table alarm, a lobby rebuilt after hibernation, a game lost to eviction.
import nodeAssert from 'node:assert';
import http from 'node:http';
import { promises as fs } from 'node:fs';
import { fileURLToPath } from 'node:url';
import WebSocket, { WebSocketServer } from 'ws';

let checks = 0;
const assert = Object.assign((...a) => { checks++; nodeAssert(...a); }, { equal: (...a) => { checks++; nodeAssert.equal(...a); } });

// ---- fake runtime -------------------------------------------------------------------------------------------------
class End {
  peer = null; ls = { message: [], close: [], error: [] }; open = true; accepted = false; q = []; att = null; state = null;
  get readyState() { return this.open ? 1 : 3; }
  accept() { this.accepted = true; const q = this.q; this.q = []; for (const e of q) this.fire(e); }
  addEventListener(t, f) { this.ls[t].push(f); }
  serializeAttachment(v) { this.att = structuredClone(v); }
  deserializeAttachment() { return structuredClone(this.att); }
  send(d) { if (!this.open) throw Error('WebSocket is closed'); this.peer.recv({ type: 'message', data: d }); }
  close(code = 1000, reason = '') { if (!this.open) return; this.open = false; this.peer.recv({ type: 'close', code, reason }); }
  recv(e) { setImmediate(() => { if (this.accepted || this.state) this.fire(e); else this.q.push(e); }); }
  fire(e) {
    if (e.type === 'close') { if (this.gotClose) return; this.gotClose = true; this.open = false; } // also seen after our own close()
    else if (!this.open) return;
    const o = this.state?.obj;
    if (o) { (e.type === 'close' ? o.webSocketClose(this, e.code, e.reason, true) : o.webSocketMessage(this, e.data)).catch(x => console.error(x)); return; }
    for (const f of this.ls[e.type]) f(e);
  }
}
globalThis.WebSocketPair = class { constructor() { const a = new End(), b = new End(); a.peer = b; b.peer = a; this[0] = a; this[1] = b; } };
const NodeResponse = globalThis.Response;
globalThis.Response = class extends NodeResponse {
  constructor(body, init = {}) {
    const ws = init.webSocket; super(body, ws ? { ...init, status: 200 } : init);
    if (ws) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = ws; } else this.webSocket = null;
  }
};

class Storage {
  map = new Map(); alarm = null; timer = null; constructor(state) { this.st = state; }
  async get(k) { return structuredClone(this.map.get(k)); }
  async put(k, v) { this.map.set(k, structuredClone(v)); }
  async delete(k) { return this.map.delete(k); }
  async deleteAll() { this.map.clear(); }
  async getAlarm() { return this.alarm; }
  async setAlarm(t) { this.alarm = +t; clearTimeout(this.timer); this.timer = setTimeout(() => { this.alarm = null; this.st.obj.alarm(); }, Math.max(0, this.alarm - Date.now())); this.timer.unref(); }
  async deleteAlarm() { this.alarm = null; clearTimeout(this.timer); }
}
class State {
  socks = []; obj = null; storage = new Storage(this);
  acceptWebSocket(ws) { ws.state = this; this.socks.push(ws); }
  getWebSockets() { return this.socks.filter(s => s.open); }
}
const { default: worker, Table } = await import('./worker.mjs');
const env = {};
const ns = env.TABLES = {
  objs: new Map(),
  idFromName: name => ({ name, toString: () => name }),
  get: id => ({ fetch: (url, init) => ns.obj(id.name).fetch({ url, headers: new Headers(init?.headers), method: 'GET' }) }),
  obj(name) { let o = ns.objs.get(name); if (!o) { o = { state: new State() }; o.state.obj = o.obj = new Table(o.state, env); ns.objs.set(name, o); } return o.obj; },
  // what the runtime does on hibernation/eviction: the JS object (memory, timers) goes, storage and hibernated sockets stay
  evict(name) { const o = ns.objs.get(name); clearInterval(o.obj.timer); o.state.obj = o.obj = new Table(o.state, env); },
};
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
env.ASSETS = { fetch: async req => { let p = new URL(req.url).pathname; if (p === '/') p = '/index.html'; try { return new Response(await fs.readFile(PUBLIC + p.slice(1)), { status: 200 }); } catch { return new Response('not found', { status: 404 }); } } };

// ---- Node front door: real sockets in, Worker fetch() handles them --------------------------------------------------
async function createServer() {
  const server = http.createServer(async (req, res) => {
    const r = await worker.fetch(new Request('http://127.0.0.1' + req.url), env);
    res.writeHead(r.status); res.end(Buffer.from(await r.arrayBuffer()));
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20, perMessageDeflate: false });
  server.on('upgrade', async (req, sock, head) => {
    const r = await worker.fetch({ url: 'http://127.0.0.1' + req.url, headers: new Headers({ Upgrade: 'websocket' }) }, env);
    if (r.status !== 101) return sock.destroy();
    wss.handleUpgrade(req, sock, head, ws => {
      const end = r.webSocket; end.accept();
      end.addEventListener('message', e => { if (ws.readyState === ws.OPEN) ws.send(e.data); });
      end.addEventListener('close', e => ws.close(e.code, e.reason));
      ws.on('message', (d, bin) => { try { end.send(bin ? new Uint8Array(d).buffer : d.toString()); } catch {} });
      ws.on('close', () => end.close(1000, 'gone')); ws.on('error', () => {});
    });
  });
  return {
    listen: (p, h) => new Promise(ok => server.listen(p, h, () => ok(server.address().port))),
    close: () => new Promise(ok => { for (const w of wss.clients) w.terminate(); for (const o of ns.objs.values()) clearInterval(o.obj.timer); server.close(ok); }),
  };
}

// ---- test/net.mjs, copied (only the server import and the counted assert/until differ) ------------------------------
const srv = await createServer(), port = await srv.listen(0, '127.0.0.1');
const until = async (f, what, ms = 20000) => { checks++; const t = Date.now(); for (;;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw Error('timeout: ' + what); await new Promise(r => setTimeout(r, 20)); } };
async function client(join) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), c = { ws, errs: [], views: 0, leaks: 0 };
  ws.on('message', d => {
    const m = JSON.parse(d); if (m.t === 'welcome') Object.assign(c, m); if (m.t === 'roster') c.roster = m; if (m.t === 'err') c.errs.push(m.code); if (m.t === 'say') c.said = m;
    if (m.t === 'pong') c.pong = m;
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
const netChecks = checks;
console.log(`net checks ok (${netChecks})`);

// ---- Cloudflare-specific ---------------------------------------------------------------------------------------------
const get = async p => { const r = await fetch(`http://127.0.0.1:${port}${p}`); return { status: r.status, body: await r.text() }; };
assert.equal((await get('/')).status, 200); assert((await get('/index.html')).body.includes('<'));
assert.equal((await get('/nope.txt')).status, 404); assert.equal((await get('/ws')).status, 426);
const too = await client(); too.ws.send('x'.repeat(3000)); await until(() => too.closed === 1009, 'oversize closes with 1009');
const tries = await client(); for (let k = 0; k < 9; k++) tries.tx({ t: 'join', room: 'QQQQ' }); await until(() => tries.closed === 4000, 'too many tries');
assert.equal((await ns.get(ns.idFromName(B.room)).fetch(`https://t/ws?code=${B.room}&create`, { headers: { Upgrade: 'websocket', 'X-Join': encodeURIComponent('{"t":"join"}') } })).status, 409);

// tick loop runs only while someone plays; the empty table is dropped by its alarm after the 120 s hold
const T = ns.objs.get(B.room);
assert(T.obj.timer); for (const c of [A3, B, C, D, E, F]) c.ws.close();
await until(() => !T.obj.timer && T.obj.room.emptyAt, 'tick loop stops when empty');
assert(T.state.storage.alarm >= T.obj.room.emptyAt + 120000);
const realNow = Date.now; Date.now = () => realNow() + 121000; await T.obj.alarm(); Date.now = realNow;
assert.equal(T.obj.room, null); assert.equal(T.state.storage.map.size, 0); assert.equal(T.state.storage.alarm, null);
const G = await client({ room: B.room }); await until(() => G.errs.includes('no_room'), 'dropped table is gone');

// lobby survives hibernation: the Room is rebuilt from storage + socket attachments
const L = await client({ name: 'Lou' }); await until(() => L.roster, 'lobby'); const M = await client({ name: 'Max', room: L.room }); await until(() => L.roster.players.length === 2, 'two in lobby');
const lobby = ns.objs.get(L.room); assert(!lobby.obj.timer, 'no ticking in the lobby'); await new Promise(r => setTimeout(r, 30)); ns.evict(L.room); assert.equal(lobby.obj.room, null);
const N = await client({ name: 'Ned', room: L.room }); await until(() => N.roster?.players.length === 3, 'rebuilt lobby');
assert.equal(N.roster.players.map(p => p.name).join(), 'Lou,Max,Ned'); assert.equal(N.roster.host, L.seat); assert.equal(N.seat, 2);
M.tx({ t: 'ping', id: 7 }); await until(() => M.pong?.id === 7, 'rebuilt socket routes messages');
L.tx({ t: 'start' }); await until(() => [L, M, N].every(c => c.v?.phase === 'intro'), 'deal after rebuild'); assert(lobby.obj.timer);

// a game held only in memory is lost if the object is evicted while nobody is connected
const P = await client({ name: 'Pat' }); await until(() => P.room, 'pat'); P.tx({ t: 'start' }); await until(() => P.v, 'pat deals');
const tokenP = P.token, roomP = P.room; P.ws.close(); await until(() => !ns.objs.get(roomP).obj.timer, 'pat table stops ticking');
ns.evict(roomP); const P2 = await client({ room: roomP, token: tokenP }); await until(() => P2.errs.includes('no_room'), 'lost game is no_room');
assert.equal(ns.objs.get(roomP).state.storage.map.size, 0);

console.log(`cloudflare checks ok (${checks - netChecks}), ${checks} total`);
for (const c of [S, L, M, N, P2, G]) c.ws.close(); await srv.close();
