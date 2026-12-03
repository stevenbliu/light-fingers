// Node host: files from public/ and tables on /ws.
import http from 'node:http';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room, makeCode, cleanCode, parse } from './room.mjs';
const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.map': 'application/json' };

/** speed and autoplay are for test/ui.mjs: game time runs `speed` times faster, and bots also play the seats people sit in.
 *  lag and jitter are for test/multi.mjs: every websocket message, both ways, is held lag +- jitter ms (order kept). */
export async function createServer({ maxRooms = 64, maxConns = 300, speed = 1, autoplay = false, lag = 0, jitter = 0 } = {}) {
  const root = await fs.realpath(PUBLIC), rooms = new Map(), now = () => performance.now() * speed;
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(req.url.split(/[?#]/, 1)[0]); if (p === '/') p = '/index.html';
      if (/[\0\\:]/.test(p) || p.split('/').some(s => s.startsWith('.'))) throw 0;
      const file = await fs.realpath(path.join(root, p)); if (!file.startsWith(root + path.sep)) throw 0;
      const body = await fs.readFile(file);
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' }); res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  const delayed = () => { // a queue that keeps order: each message is due no earlier than the one before it
    const q = []; let last = 0, timer = null;
    const run = () => { timer = null; const t = performance.now(); while (q.length && q[0].due <= t) q.shift().f(); if (q.length) timer = setTimeout(run, q[0].due - t); };
    return f => { last = Math.max(last, performance.now() + lag + (Math.random() * 2 - 1) * jitter); q.push({ due: last, f }); timer ??= setTimeout(run, last - performance.now()); };
  };
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048, perMessageDeflate: false });
  wss.on('connection', ws => {
    if (wss.clients.size > maxConns) return ws.close(1013, 'busy');
    let room = null, tries = 0; ws.alive = true;
    const out = lag > 0 ? delayed() : f => f(), inn = lag > 0 ? delayed() : f => f();
    const conn = { send: d => out(() => { if (ws.readyState === ws.OPEN && ws.bufferedAmount < 1e6) ws.send(d); }), close: (c, r) => out(() => ws.close(c, r)) };
    const err = (code, msg) => conn.send(JSON.stringify({ t: 'err', code, msg }));
    ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => {});
    ws.on('message', (d, bin) => inn(() => {
      if (bin) return;
      try {
        if (room) return room.message(conn, d.toString());
        const m = parse(d.toString()); if (m?.t !== 'join') return;
        if (++tries > 8) return ws.close(4000, 'too many tries');
        let r;
        if (m.room) { r = rooms.get(cleanCode(m.room) ?? ''); if (!r) return err('no_room', 'No table with that code'); }
        else { if (rooms.size >= maxRooms) return err('busy', 'Every table is taken right now'); let c; do c = makeCode(); while (rooms.has(c)); rooms.set(c, r = new Room(c, now)); r.autoplay = autoplay; }
        if (r.join(conn, m)) room = r;
      } catch (e) { console.error(e); }
    }));
    ws.on('close', () => inn(() => room?.leave(conn)));
  });
  const loop = setInterval(() => { for (const [c, r] of rooms) { try { r.tick(); } catch (e) { console.error('table crashed', e); r.dead = true; r.all({ t: 'err', code: 'crash', msg: 'This table crashed' }); } if (r.dead) rooms.delete(c); } }, 20);
  const beat = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 20000);
  return {
    rooms, listen: (p, h) => new Promise((ok, no) => { server.once('error', no); server.listen(p, h, () => ok(server.address().port)); }),
    close: () => new Promise(ok => { clearInterval(loop); clearInterval(beat); for (const w of wss.clients) w.terminate(); wss.close(); server.close(ok); }),
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = await createServer(); console.log('Light Fingers on http://localhost:' + await s.listen(+(process.env.PORT ?? 8090)));
}
