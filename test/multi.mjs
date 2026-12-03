// Usage: node test/multi.mjs [players=3] [--lag 150] [--jitter 50] [--speed 3] [--no-probe]
// Several real pages at one table: the server in this process, 3 or 4 tabs of headless Chrome. One tab opens the table,
// the others join by its code, the host deals. Each tab is played by the engine Bot, which runs here in Node on that tab's
// own view (`__lf.view()`) and sends its choice back through the tab (`__lf.act`), so every action goes page -> websocket
// -> server like a person's. Checked across the tabs: same phase, level, round and board within a short window, no seat
// sees another seat's secrets, no page errors, a closed tab gets its seat back from its token, the run ends won or lost.
// --lag holds every websocket message (both ways) on the server for lag +- jitter ms (jitter defaults to lag / 3).
// The catch probe (a second table at 1x) times how late after a tell shows on the page a catch can be sent and still count.
import { spawn } from 'node:child_process';
// LF_GL=cpu forces software GL (SwiftShader); default uses the real GPU through ANGLE/D3D11.
const GL_FLAGS = process.env.LF_GL === 'cpu' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createServer } from '../server/server.mjs';
import { Bot } from '../server/gen/bot.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? +args[i + 1] : d; };
const PLAYERS = Math.min(4, Math.max(2, +(args.find((a, i) => /^\d+$/.test(a) && !args[i - 1]?.startsWith('--')) ?? 3)));
const LAG = opt('lag', 0), JITTER = opt('jitter', Math.round(LAG / 3)), SPEED = opt('speed', 3), PROBE = !args.includes('--no-probe');
const DT = 50, sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = []; let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails.push(what); console.log('  FAIL', what); } return cond; };

// ---- headless Chrome over the DevTools protocol (as in test/ui.mjs) ----
function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const base = path.join(os.homedir(), 'AppData/Local/ms-playwright'), alt = path.join(os.homedir(), '.cache/ms-playwright');
  for (const b of [base, alt]) {
    if (!fs.existsSync(b)) continue;
    for (const d of fs.readdirSync(b).filter(d => d.startsWith('chromium_headless_shell')).sort().reverse())
      for (const sub of fs.readdirSync(path.join(b, d))) for (const exe of ['chrome-headless-shell.exe', 'chrome-headless-shell']) { const p = path.join(b, d, sub, exe); if (fs.existsSync(p)) return p; }
  }
  throw Error('No headless Chrome found: set CHROME to a chrome or chrome-headless-shell binary');
}
async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-multi-'));
  const proc = spawn(chromePath(), ['--headless', '--remote-debugging-port=0', '--user-data-dir=' + dir, ...GL_FLAGS, '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = fs.readFileSync(path.join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not yet */ } }
  if (!port) throw Error('Chrome did not start');
  const ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const sock = new WebSocket(ver.webSocketDebuggerUrl, { perMessageDeflate: false }); await new Promise((r, j) => { sock.once('open', r); sock.once('error', j); });
  let id = 0; const wait = new Map(), subs = new Map();
  sock.on('message', d => { const m = JSON.parse(d); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w?.[1](Error(m.error.message)) : w?.[0](m.result); } else subs.get(m.sessionId)?.(m); });
  const send = (method, params = {}, sessionId) => new Promise((r, j) => { const n = ++id; wait.set(n, [r, j]); sock.send(JSON.stringify({ id: n, method, params, sessionId })); });
  return {
    /** A tab at `url`; `before` is a script run before the page's own (to seed sessionStorage). */
    async page(url, before) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const errors = [], s = (m, p) => send(m, p, sessionId);
      subs.set(sessionId, m => {
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
      });
      await s('Runtime.enable'); await s('Page.enable'); await s('Emulation.setFocusEmulationEnabled', { enabled: true }); await s('Page.bringToFront'); // a background tab draws no frames
      await s('Emulation.setDeviceMetricsOverride', { width: 640, height: 360, deviceScaleFactor: 1, mobile: false });
      const evalJs = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
      // low picture and calm motion: several software-GL tabs at full quality starve each other (a new tab took 90 s to load)
      await s('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('lf-settings', '{"quality":"low","motion":"reduce","four":false}');` + (before ?? '') });
      await s('Page.navigate', { url });
      return {
        errors, eval: evalJs, closed: false,
        async until(expr, ms = 20000, what = expr) { const end = Date.now() + ms; for (;;) { let v; try { v = await evalJs(expr); } catch { v = null; } if (v) return v; if (Date.now() > end) throw Error('timed out waiting for ' + what); await sleep(50); } },
        async close() { this.closed = true; subs.delete(sessionId); await send('Target.closeTarget', { targetId }); },
      };
    },
    close() { sock.close(); proc.kill(); setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500); },
  };
}

// ---- a table of real tabs ----
/** Host opens a table, the rest join by code (#code + #joinb), host deals. Returns the tabs (index = seat) and the server room. */
async function seatTable(browser, srv, base, n, tag) {
  const pages = [];
  const host = await browser.page(base + '/?test'); pages.push(host);
  await host.until(`!!(document.querySelector('#create') && window.__lf)`, 20000, 'the title screen');
  await host.eval(`document.querySelector('#name').value = '${tag}0'; document.querySelector('#create').click()`);
  await host.until(`__lf.seat() >= 0 && document.querySelector('#rcode').textContent.length === 4`, 15000, 'the lobby');
  const code = await host.eval(`document.querySelector('#rcode').textContent`), room = srv.rooms.get(code);
  if (!room) throw Error('no table ' + code);
  for (let k = 1; k < n; k++) {
    const p = await browser.page(base + '/?test'); pages.push(p);
    await p.until(`!!(document.querySelector('#joinb') && window.__lf)`, 20000, 'the title screen');
    await p.eval(`document.querySelector('#name').value = '${tag}${k}'; document.querySelector('#code').value = '${code.toLowerCase()}'; document.querySelector('#joinb').click()`);
    await p.until(`__lf.seat() === ${k}`, 15000, `tab ${k} to take seat ${k}`);
  }
  await host.until(`document.querySelectorAll('#plist li:not(.botseat)').length === ${n}`, 10000, 'every name in the host lobby');
  await host.eval(`document.querySelector('#deal').click()`);
  for (const p of pages) await p.until(`!!window.__lf.view()`, 15000, 'the first view');
  ok(room.seats.length === n && room.seats.every(s => s.conn), `table ${code}: ${room.seats.length} seats, ${room.seats.filter(s => s.conn).length} people (want ${n})`);
  return { pages, room, code };
}

/** What a tab knows right now. `seen` = page clock age of the view is not exposed, so staleness is measured against the server tick. */
const SNAP = `(() => { const v = __lf.view(); return v && { seat: __lf.seat(), v, evN: __lf.ev.length, tells: __lf.tells.length, lfs: sessionStorage.getItem('lf') }; })()`;

/** The server's bots think every tick; a tab's view comes about every 100 ms, so let the Bot catch up on the ticks it missed. */
function think(bot, v, lastTick, skip = []) {
  const n = lastTick < 0 ? 1 : Math.max(1, Math.min(12, v.tick - lastTick));
  for (let k = 0; k < n; k++) { const a = bot.think(v, []); if (a && !skip.includes(a.t)) return a; }
  return null;
}

/** Per-seat secrets that must not reach any other tab (crew hands are shared by design: bots and the crew score use them). */
function secrets(v, seat, peers, stats) {
  const s = JSON.stringify(v);
  if (/seed/i.test(s)) stats.leak.push(`seat ${seat}: "seed" in view`);
  if (v.tell && ('real' in v.tell || 'card' in v.tell)) stats.leak.push(`seat ${seat}: tell carries real/card`);
  if (v.you !== seat) stats.leak.push(`seat ${seat}: view is for seat ${v.you}`);
  if (['shuffle', 'live'].includes(v.phase) && v.slots.some(x => x.face)) stats.leak.push(`seat ${seat}: face-up slot in ${v.phase}`);
  v.seats.forEach((x, i) => { if (x.mg && 'steps' in x.mg) stats.leak.push(`seat ${seat}: minigame steps of seat ${i}`); });
  if (v.phase === 'reveal') v.slots.forEach((x, i) => {
    if (x.only) { stats.covered++; for (const [ps, pv] of peers) if (ps !== seat && pv?.phase === 'reveal' && pv.level === v.level && pv.rnd === v.rnd && pv.slots[i]?.face && !pv.slots[i].only) stats.leak.push(`slot ${i} covered for seat ${seat} but face-up for seat ${ps}`); }
  });
  if (v.swap && ['palm', 'glimpse'].includes(v.swap.kind)) { const k = `${v.level}.${v.rnd}.${v.swap.n}`; (stats.seers[k] ??= new Set()).add(seat); }
  if (!['showdown', 'won', 'lost'].includes(v.phase) && v.seats.some((x, i) => i !== seat && x.hand.length)) stats.othersHands++;
}

/** Play one table to the end with a Node Bot per tab; probe = a catch-timing run instead (see catchProbe). */
async function playRun(browser, srv, base, label) {
  const { pages, room, code } = await seatTable(browser, srv, base, PLAYERS, 'P');
  const t0 = Date.now(), bots = pages.map((_, i) => new Bot(i, 0.88, 1000 + i * 7919));
  const stats = { leak: [], covered: 0, seers: {}, othersHands: 0, sent: 0, recv: 0, accepted: 0, stale: [], keys: new Map(), reconnect: null, phases: [], stalls: 0, stallMax: 0 };
  // count act messages arriving at the server from people, and how many the game took
  const msg0 = room.message.bind(room); let inMsg = false;
  room.message = (conn, text) => { if (/"t":"act"/.test(text)) stats.recv++; inMsg = true; try { return msg0(conn, text); } finally { inMsg = false; } };
  const g = room.game, act0 = g.act.bind(g); g.act = (i, a) => { const r = act0(i, a); if (inMsg && r) stats.accepted++; return r; };
  const latest = new Map(), absent = new Map(); let done = false, final = '';
  // one driver loop per seat: read the view, let the Bot think on it, send its action through the page
  const drive = async seat => {
    let lastTick = -1, prevAt = Date.now();
    while (!done) {
      const p = pages[seat];
      if (p.closed) { await sleep(50); continue; }
      const asked = Date.now(); let st; try { st = await p.eval(SNAP); } catch { await sleep(50); continue; }
      // a tab whose page did not answer for a while (software GL on a busy machine) cannot say when it first saw a state
      const gap = Date.now() - Math.max(asked, prevAt), stalled = Date.now() - prevAt > 600; prevAt = Date.now(); if (gap > 500) { stats.stalls++; stats.stallMax = Math.max(stats.stallMax, gap); }
      if (!st) { await sleep(30); continue; }
      const now = Date.now(), v = st.v;
      latest.set(seat, v); secrets(v, seat, latest, stats);
      if (room.game === g) stats.stale.push((g.tick - v.tick) * DT / SPEED);
      const key = `${v.level}.${v.rnd}.${v.phase}|${v.board.map(c => c ? c.id : '-').join(',')}`;
      const away = absent.get(seat); if (!(away && now < away[1])) { const km = stats.keys.get(key) ?? stats.keys.set(key, new Map()).get(key); if (!km.has(seat)) km.set(seat, stalled ? null : now); }
      if (seat === 0 && stats.phases.at(-1) !== `${v.level}.${v.rnd}.${v.phase}`) stats.phases.push(`${v.level}.${v.rnd}.${v.phase}`);
      if (['won', 'lost'].includes(v.phase)) { if (seat === 0) { final = v.phase; done = true; } await sleep(100); continue; }
      if (v.tick !== lastTick) {
        const a = think(bots[seat], v, lastTick); lastTick = v.tick;
        if (a && !p.closed) { stats.sent++; await p.eval(`__lf.act(${JSON.stringify(a)})`).catch(() => {}); }
      }
      await sleep(15);
    }
  };
  const loops = pages.map((_, i) => drive(i));
  // reconnect: in the first live street of round 2 (or 1), close the last tab, then reopen it with its token
  const reconnect = async () => {
    const k = PLAYERS - 1;
    for (const end = Date.now() + 10 * 60000; !done && !(g.phase === 'live' && g.rnd >= 1 && g.left > 3000);) { if (Date.now() > end) return; await sleep(50); }
    if (done) return;
    const lf = await pages[k].eval(`sessionStorage.getItem('lf')`), saved = JSON.parse(lf);
    ok(saved?.room === code && typeof saved.token === 'string', `sessionStorage lf holds the room and token (${lf})`);
    const tOff = Date.now(), at = `L${g.level + 1}R${g.rnd + 1} ${g.phase} (${Math.round(g.left / 1000 * 10) / 10} s left)`; absent.set(k, [tOff, Infinity]);
    const old = pages[k]; await old.close(); latest.delete(k);
    let botIn = -1; // the socket closes when Chrome has torn the tab down, which can lag on a busy machine
    for (const end = Date.now() + 30000; Date.now() < end && botIn < 0; await sleep(10)) if (room.seats[k].bot && !room.seats[k].conn) botIn = Date.now() - tOff;
    ok(botIn >= 0, `seat ${k}: no bot took over within 30 s of closing the tab`); await sleep(1500);
    const other = latest.get(0);
    const fresh = await browser.page(`${base}/?test&room=${code}`, `if (!sessionStorage.getItem('lf')) sessionStorage.setItem('lf', ${JSON.stringify(lf)})`);
    fresh.errors.push(...old.errors);
    const tOn = Date.now(); let srvBack = -1;
    const watch = (async () => { while (srvBack < 0 && Date.now() - tOn < 180000) { if (room.seats[k].conn && !room.seats[k].bot) srvBack = Date.now() - tOn; await sleep(5); } })();
    await fresh.until(`__lf.seat() === ${k} && !!__lf.view()`, 180000, `seat ${k} back after reopening`).catch(e => ok(false, e.message));
    const back = Date.now() - tOn; await watch; pages[k] = fresh; absent.get(k)[1] = Date.now() + 1500; bots[k] = new Bot(k, 0.88, 4242);
    const seatBack = await fresh.eval(`__lf.seat()`), live = room.seats[k].conn && !room.seats[k].bot;
    ok(seatBack === k && live, `reopened tab got seat ${seatBack} (want ${k}), server seat held by a person: ${!!live}`);
    stats.reconnect = { at, away: tOn - tOff, botIn, back, srvBack, phase: other?.phase };
  };
  const rc = reconnect().catch(e => ok(false, 'reconnect: ' + e.message));
  const limit = Date.now() + 25 * 60000;
  while (!done && Date.now() < limit) await sleep(200);
  done = true; await rc; await Promise.all(loops);
  // checks
  ok(final === 'won' || final === 'lost', `${label}: the run did not finish (last ${stats.phases.at(-1)})`);
  let ends = [];
  for (const end = Date.now() + 15000; Date.now() < end; await sleep(200)) { ends = await Promise.all(pages.map(p => p.eval(`__lf.view()?.phase`).catch(() => null))); if (ends.every(e => e === final)) break; }
  ok(ends.every(e => e === ends[0]), `${label}: tabs end in different phases 15 s after the end: ${ends.join(',')}`);
  for (const [k, set] of Object.entries(stats.seers)) if (set.size > 1 && !g.seats.some(s => s.powers?.includes('keen'))) stats.leak.push(`swap ${k}: ${set.size} seats saw the palm/glimpse`);
  ok(!stats.leak.length, `${label}: hidden info: ${[...new Set(stats.leak)].slice(0, 4).join(' | ')}`);
  // agreement: for every state (phase + board) the spread of when each tab first saw it
  const WINDOW = 5000 + 3 * (LAG + JITTER); // generous: software GL tabs on a loaded machine stall for seconds (see "tab stalls")
  let spread = 0, worst = '', missing = 0;
  for (const [key, km] of stats.keys) {
    const ts = [...km.values()].filter(t => t !== null); if (!ts.length) continue; const s = Math.max(...ts) - Math.min(...ts); if (ts.length > 1 && s > spread) { spread = s; worst = key; }
    for (let i = 0; i < PLAYERS; i++) if (!km.has(i)) { const a = absent.get(i), t = Math.min(...ts); if (!(a && t >= a[0] - 500 && t <= a[1])) missing++; }
  }
  ok(spread <= WINDOW, `${label}: tabs disagreed for ${spread} ms on ${worst} (window ${WINDOW} ms)`);
  ok(missing <= Math.max(2, stats.keys.size * 0.02), `${label}: ${missing} of ${stats.keys.size} states never seen by some tab`);
  for (const [i, p] of pages.entries()) ok(!p.errors.length, `${label}: tab ${i} page errors: ${p.errors.slice(0, 3).join(' | ')}`);
  ok(stats.recv === stats.sent || stats.sent - stats.recv <= PLAYERS * 2, `${label}: ${stats.sent} actions sent by tabs, ${stats.recv} reached the server`);
  const st = stats.stale.sort((a, b) => a - b), q = f => Math.round(st[Math.floor(st.length * f)] ?? 0);
  const L = g.log ?? {};
  console.log(`  ${label}: ${final || 'unfinished'} at level ${g.level + 1}, ${stats.phases.length} phases in ${Math.round((Date.now() - t0) / 1000)} s; acts sent ${stats.sent}, reached server ${stats.recv}, taken ${stats.accepted}`);
  console.log(`    view age at the tab (server time): median ${q(0.5)} ms, p95 ${q(0.95)} ms; tab stalls over 500 ms ${stats.stalls} (longest ${stats.stallMax} ms, not timed); states ${stats.keys.size}, worst spread ${spread} ms (${worst.split('|')[0]}), missed ${missing}`);
  console.log(`    cheats landed ${L.cheats}, caught ${L.catches}, wrong calls ${L.cries}, deterred ${L.deterred}; covered-card views ${stats.covered}, palm/glimpse seen ${Object.keys(stats.seers).length}, views with other seats' hands ${stats.othersHands} (shared by design)`);
  if (stats.reconnect) console.log(`    reconnect at ${stats.reconnect.at}: bot took the seat ${stats.reconnect.botIn} ms after the close, away ${stats.reconnect.away} ms, server gave the seat back ${stats.reconnect.srvBack} ms after the tab opened, the tab showed it after ${stats.reconnect.back} ms (page load in software GL)`);
  else ok(false, `${label}: reconnect never ran (the run ended before round 2)`);
  for (const p of pages) await p.close().catch(() => {});
}

/** Catch timing at 1x: the tabs play, but nobody watches or catches except the probe. Again and again: pick an idle seat, arm its tab to
 *  send a catch `d` ms after the tell shows on that page, make him cheat now. Did it count? */
async function catchProbe(browser, srv, base, label) {
  const { pages, room } = await seatTable(browser, srv, base, 3, 'Q'), g = room.game, bots = pages.map((_, i) => new Bot(i, 0.88, 77 + i));
  const ARM = `window.__probe ??= (() => { const P = { d: -1, n: -1, log: [] }; setInterval(() => { const t = __lf.tells.at(-1); if (!t || t.n === P.n) return; P.n = t.n; if (P.d < 0) return; const d = P.d, at = performance.now(); P.d = -1; setTimeout(() => { __lf.act({ t: 'catch' }); P.log.push({ n: t.n, d, real: Math.round(performance.now() - at), ms: t.ms, left: t.left }); }, d); }, 2); return P; })()`;
  for (const p of pages) await p.eval(ARM + ', 1');
  let busy = -1, done = false; const tellAt = new Map();
  const drive = async seat => { // bots play, minus watching and catching; the armed seat waits
    let lastTick = -1;
    while (!done) {
      const st = await pages[seat].eval(SNAP).catch(() => null); if (!st) { await sleep(30); continue; }
      if (st.v.tick !== lastTick && seat !== busy) { const a = think(bots[seat], st.v, lastTick, ['watch', 'catch']); lastTick = st.v.tick; if (a) await pages[seat].eval(`__lf.act(${JSON.stringify(a)})`).catch(() => {}); }
      await sleep(15);
    }
  };
  const loops = pages.map((_, i) => drive(i));
  const delays = []; for (let r = 0; r < 2; r++) for (let d = 0; d <= 1300; d += 100) delays.push(d);
  const res = [], t0 = Date.now();
  for (const d of delays) {
    let seat = -1;
    for (const end = Date.now() + 120000; Date.now() < end; await sleep(20)) {
      if (['won', 'lost'].includes(g.phase)) break;
      if (g.phase !== 'live' || g.tell || g.left < 4000) { if (g.phase === 'live' && !g.tell) g.cheats = []; continue; }
      seat = g.seats.findIndex(s => !s.reach && !s.mg && !(s.cry > 0) && !s.cuffed); if (seat >= 0) break;
    }
    if (seat < 0) break;
    busy = seat; await sleep(150); // let any action already in flight land
    const s = g.seats[seat]; if (s.reach || s.mg || s.cry > 0 || g.tell || g.phase !== 'live') { busy = -1; continue; }
    await pages[seat].eval(`__probe.d = ${d}`);
    const before = { c: g.log.catches, w: g.log.cries }, n0 = room.game.tellN;
    g.seats.forEach(x => { x.watch = false; }); g.cheats = [{ street: g.street, at: g.left, kind: 'cuff' }];
    const t1 = performance.now(); let started = 0, ended = 0, ms = 0;
    for (const end = Date.now() + 4000; Date.now() < end; await sleep(2)) { if (g.tell && !started) { started = performance.now(); ms = g.tell.ms; } if (started && !g.tell) { ended = performance.now(); break; } }
    await sleep(2 * (LAG + JITTER) + 1500);
    const log = await pages[seat].eval(`__probe.log.at(-1)`), mine = log && log.d === d && log.n > n0 ? log : null;
    await pages[seat].eval(`__probe.d = -1`);
    busy = -1;
    if (!started || !mine) continue; // the cheat never became a tell (no his card, phase moved on) or the tab missed it
    const out = g.log.catches > before.c ? 'ok' : g.log.cries > before.w ? 'late' : 'lost';
    res.push({ d, real: mine.real, out, ms, len: Math.round(ended - started), leftAtTab: mine.left });
    tellAt.set(res.length, started - t1);
    if (Date.now() - t0 > 6 * 60000) break;
  }
  done = true; await Promise.all(loops);
  const good = res.filter(r => r.out === 'ok'), bad = res.filter(r => r.out === 'late');
  const latestOk = Math.max(-1, ...good.map(r => r.real)), earliestLate = Math.min(1e9, ...bad.map(r => r.real));
  // margin = what was left of the tell (per the view that showed it) when the catch left the tab; tells differ in length, so judge by this
  const marg = r => r.leftAtTab - r.real, okMin = Math.min(1e9, ...good.map(marg)), lateMax = Math.max(-1e9, ...bad.map(marg));
  const tellMs = Math.round(res.reduce((a, r) => a + r.ms, 0) / Math.max(1, res.length));
  const leftTab = Math.round(res.reduce((a, r) => a + r.leftAtTab, 0) / Math.max(1, res.length));
  ok(res.length >= 10, `${label}: only ${res.length} catch samples`);
  ok(good.some(r => r.d === 0), `${label}: a catch sent the moment the tell shows did not count`);
  ok(okMin > lateMax - 150, `${label}: catch outcome not monotonic (a catch with ${okMin} ms of tell left counted, one with ${lateMax} ms left did not)`);
  ok(!res.some(r => r.out === 'lost'), `${label}: ${res.filter(r => r.out === 'lost').length} catches never reached the game`);
  for (const [i, p] of pages.entries()) ok(!p.errors.length, `${label}: tab ${i} page errors: ${p.errors.slice(0, 3).join(' | ')}`);
  console.log(`  ${label}: ${res.length} catches, tells ${tellMs} ms long (on average ${leftTab} ms left in the view that showed it); counted ${good.length}, too late ${bad.length}`);
  console.log(`    latest catch that counted: sent ${latestOk} ms after the tell showed on the tab; earliest too late: ${earliestLate === 1e9 ? 'none' : earliestLate + ' ms'}`);
  console.log(`    by tell left when sent: counted down to ${okMin === 1e9 ? '-' : okMin} ms left, missed from ${lateMax === -1e9 ? '-' : lateMax} ms left (so a catch needs about ${lateMax === -1e9 ? '?' : Math.round((okMin + lateMax) / 2)} ms of tell left: lag out + lag in + about one tick)`);
  if (lateMax > -1e9) console.log(`    for a plain 1300 ms tell that means: send the catch within about ${Math.round(1300 - (tellMs - leftTab) - (okMin + lateMax) / 2)} ms of seeing it`);
  if (process.env.DEBUG) console.log('   ', JSON.stringify(res));
  for (const p of pages) await p.close().catch(() => {});
  return { latestOk, earliestLate, tellMs, okMin, lateMax };
}

const T0 = Date.now();
console.log(`multi: ${PLAYERS} tabs, lag ${LAG} +- ${JITTER} ms, game at ${SPEED}x`);
const srv = await createServer({ speed: SPEED, lag: LAG, jitter: JITTER }), port = await srv.listen(0, '127.0.0.1');
const srv1 = PROBE ? await createServer({ speed: 1, lag: LAG, jitter: JITTER }) : null, port1 = srv1 && await srv1.listen(0, '127.0.0.1');
const browser = await launch();
try {
  await playRun(browser, srv, `http://127.0.0.1:${port}`, 'run');
  if (PROBE) await catchProbe(browser, srv1, `http://127.0.0.1:${port1}`, 'catch probe (1x)');
} catch (e) { ok(false, e.stack ?? e.message); }
browser.close(); await srv.close(); await srv1?.close();
console.log(`${fails.length ? 'FAILED' : 'ok'}: ${checks - fails.length}/${checks} checks in ${Math.round((Date.now() - T0) / 1000)} s (lag ${LAG} +- ${JITTER} ms, ${PLAYERS} tabs)`);
process.exit(fails.length ? 1 : 0);
