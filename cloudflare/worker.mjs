// Cloudflare host: files from public/ (assets binding) and tables on /ws, one Durable Object per table code.
// The client opens a bare /ws and names its table in the first `join` message, so the Worker accepts the socket, reads
// joins until one seats the player, then relays frames to that table's Durable Object (Worker <-> DO WebSocket).
// Same messages, errors (no_room, busy, full) and limits as server/server.mjs, except the global maxRooms/maxConns.
import { makeCode, cleanCode, parse } from '../server/room.mjs';
export { Table } from './table.mjs';
const MAX_PAYLOAD = 2048, MAX_TRIES = 8, CODE_TRIES = 8;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
      const [client, server] = Object.values(new WebSocketPair());
      server.accept(); relay(server, env);
      return new Response(null, { status: 101, webSocket: client });
    }
    return env.ASSETS ? env.ASSETS.fetch(req) : new Response('not found', { status: 404 });
  },
};

const bytes = s => s.length * 3 <= MAX_PAYLOAD ? s.length : new TextEncoder().encode(s).length;

function relay(sock, env) {
  let up = null, tries = 0, closed = false, chain = Promise.resolve();
  const send = d => { try { sock.send(d); } catch {} };
  const err = (code, msg) => send(JSON.stringify({ t: 'err', code, msg }));
  const shut = (code, reason) => { try { sock.close(code, reason); } catch { try { sock.close(4000 + (code % 1000), reason); } catch {} } };

  async function onMessage(d) {
    if (up) return void up.send(d);
    if (closed) return;
    const m = parse(d); if (m?.t !== 'join') return;
    if (++tries > MAX_TRIES) return shut(4000, 'too many tries');
    const r = await open(env, m);
    if (r.err) return err(...r.err);
    const ws = r.ws; ws.accept();
    if (closed) return void ws.close(1000, 'gone');
    up = ws;
    ws.addEventListener('message', e => send(e.data));
    ws.addEventListener('close', e => {
      if (up !== ws) return;
      up = null;
      if (e.code !== 4100) shut(e.code || 1000, e.reason || ''); // 4100: the join was refused (full), the client may try again
    });
  }

  sock.addEventListener('message', e => {
    if (typeof e.data !== 'string') return; // binary frames are ignored, as in the Node server
    if (bytes(e.data) > MAX_PAYLOAD) return shut(1009, 'too big');
    chain = chain.then(() => onMessage(e.data)).catch(x => console.error(x));
  });
  const gone = () => { if (closed) return; closed = true; const u = up; up = null; try { u?.close(1000, 'gone'); } catch {} };
  sock.addEventListener('close', gone); sock.addEventListener('error', gone);
}

// Ask a table's Durable Object for a socket. Returns { ws } or { err: [code, msg] }.
async function open(env, m) {
  const ns = env.TABLES, join = encodeURIComponent(JSON.stringify(m));
  const ask = (code, create) => ns.get(ns.idFromName(code)).fetch(`https://table/ws?code=${code}${create ? '&create' : ''}`, { headers: { Upgrade: 'websocket', 'X-Join': join } });
  try {
    let res;
    if (m.room) {
      const code = cleanCode(m.room);
      if (!code || (res = await ask(code, false)).status === 404) return { err: ['no_room', 'No table with that code'] };
    } else {
      for (let k = 0; k < CODE_TRIES; k++) if ((res = await ask(makeCode(), true)).status !== 409) break;
    }
    if (res.status === 101 && res.webSocket) return { ws: res.webSocket };
  } catch (e) { console.error(e); }
  return { err: ['busy', 'Every table is taken right now'] };
}
