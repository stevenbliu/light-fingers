// Durable Object: one table (one Room), named by its 4-letter code.
// Sockets use the Hibernation API (state.acceptWebSocket + webSocket* handlers). The Room needs ~20 ticks a second while a
// game runs, so a setInterval(50 ms) runs only while a game exists AND at least one person is connected. Why not alarms:
// each setAlarm is a storage write (20 a second per table would cost far more than the duration it saves), and alarms are
// not meant for sub-second loops. While the interval runs the object cannot hibernate, which is fine: someone is playing.
// In the lobby (no game yet) nothing ticks, so the object may hibernate; the lobby seats are kept in storage and each socket
// carries its seat token as an attachment, so the Room is rebuilt on wake. The Game itself lives only in memory: if the
// object is evicted while a game has nobody connected, the table is lost (rejoin gets no_room) and storage is wiped.
// When the table empties, an alarm at emptyAt + 120 s drops it, like the Node loop's `dead` check.
import { Room, parse } from '../server/room.mjs';
const TICK_MS = 50, HOLD_MS = 120000, MAX_SOCKETS = 12;
const now = () => Date.now();

export class Table {
  constructor(state, env) {
    this.state = state; this.env = env;
    this.room = null; this.conns = new Map(); this.timer = null; this.saved = ''; this.alarmFor = 0; this.loading = null;
  }

  // Lazy load (every entry point awaits it): rebuilds a lobby after hibernation, or wipes a table whose game was lost.
  ready() { return this.loading ??= this.load(); }
  async load() {
    const meta = await this.state.storage.get('meta');
    if (!meta) return;
    if (meta.playing) {
      await this.wipe();
      for (const ws of this.state.getWebSockets()) try { ws.close(4002, 'table lost'); } catch {}
      return;
    }
    const r = this.room = new Room(meta.code, now);
    r.seats = meta.seats.map(s => ({ token: s.token, name: s.name, gone: s.gone }));
    for (const ws of this.state.getWebSockets()) {
      const s = r.seats.find(x => x.token && x.token === ws.deserializeAttachment()?.token);
      if (s) { s.conn = this.connFor(ws); s.bot = false; s.gate = { n: 40, t: now() }; }
      else try { ws.close(4002, 'table lost'); } catch {}
    }
    r.host = r.seats[meta.host]?.conn ? meta.host : (r.humans()[0] ?? -1);
    r.emptyAt = r.humans().length ? 0 : (meta.emptyAt || now());
    this.saved = JSON.stringify(meta);
  }

  connFor(ws) {
    const id = ws.deserializeAttachment()?.id;
    let c = this.conns.get(id);
    if (!c) this.conns.set(id, c = {
      ws,
      send: d => { try { ws.send(d); } catch {} },
      close: (code, reason) => { try { ws.close(code, reason); } catch {} },
    });
    return c;
  }

  // Called by the Worker with the client's join message in X-Join. ?create makes the table (409 if the code is taken).
  async fetch(req) {
    await this.ready();
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
    const url = new URL(req.url), code = url.searchParams.get('code'), create = url.searchParams.has('create');
    let m = null; try { m = parse(decodeURIComponent(req.headers.get('X-Join') ?? '')); } catch {}
    if (m?.t !== 'join' || !code) return new Response('bad join', { status: 400 });
    if (create) {
      if (this.room) return new Response('code taken', { status: 409 });
      this.room = new Room(code, now); this.saved = '';
    } else if (!this.room) return new Response('no table', { status: 404 });
    else if (this.state.getWebSockets().length >= MAX_SOCKETS) return new Response('busy', { status: 503 });

    const [client, server] = Object.values(new WebSocketPair());
    server.serializeAttachment({ id: crypto.randomUUID() });
    this.state.acceptWebSocket(server);
    const conn = this.connFor(server);
    if (this.room.join(conn, m)) {
      const s = this.room.seats.find(x => x.conn === conn);
      server.serializeAttachment({ ...server.deserializeAttachment(), token: s.token });
    } else {
      // not seated (full): the err was sent; 4100 tells the Worker to keep the client socket and wait for another join
      this.conns.delete(server.deserializeAttachment().id); conn.close(4100, 'not seated');
    }
    this.after();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, msg) {
    await this.ready();
    if (typeof msg !== 'string' || !this.room) return;
    try { this.room.message(this.connFor(ws), msg); } catch (e) { console.error(e); }
    this.after();
  }

  async webSocketClose(ws, code, reason) {
    await this.ready();
    const id = ws.deserializeAttachment()?.id, c = this.conns.get(id);
    if (c && this.room) this.room.leave(c);
    this.conns.delete(id);
    try { ws.close(1000, 'bye'); } catch {}
    this.after();
  }
  webSocketError(ws) { return this.webSocketClose(ws, 1011, 'error'); }

  async alarm() {
    await this.ready();
    const r = this.room;
    if (!r) return this.wipe();
    if (r.emptyAt && now() - r.emptyAt > HOLD_MS) return this.drop();
    if (r.emptyAt) { this.alarmFor = r.emptyAt; await this.state.storage.setAlarm(r.emptyAt + HOLD_MS + 1000); }
  }

  tick() {
    const r = this.room; if (!r) return;
    try { r.tick(); } catch (e) { console.error('table crashed', e); r.dead = true; r.all({ t: 'err', code: 'crash', msg: 'This table crashed' }); }
    this.after();
  }

  // After every event: persist the lobby, start or stop the tick loop, arm the empty-table alarm.
  after() {
    const r = this.room; if (!r) return;
    if (r.dead) return this.drop();
    const meta = r.game ? { code: r.code, playing: true }
      : { code: r.code, playing: false, host: r.host, emptyAt: r.emptyAt, seats: r.seats.map(s => ({ token: s.token, name: s.name, gone: s.gone ?? 0 })) };
    const j = JSON.stringify(meta);
    if (j !== this.saved) { this.saved = j; this.state.storage.put('meta', meta); }
    const live = !!r.game && r.humans().length > 0;
    if (live && !this.timer) { r.last = now(); this.timer = setInterval(() => this.tick(), TICK_MS); }
    if (!live && this.timer) { clearInterval(this.timer); this.timer = null; }
    if (r.emptyAt && r.emptyAt !== this.alarmFor) { this.alarmFor = r.emptyAt; this.state.storage.setAlarm(r.emptyAt + HOLD_MS + 1000); }
  }

  drop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null; this.room = null; this.conns.clear(); this.saved = ''; this.alarmFor = 0;
    for (const ws of this.state.getWebSockets()) try { ws.close(4002, 'table closed'); } catch {}
    return this.wipe();
  }
  async wipe() { await this.state.storage.deleteAlarm(); await this.state.storage.deleteAll(); }
}
