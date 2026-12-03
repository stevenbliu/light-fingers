// Headless UI test: the real server in this process, the real page in headless Chrome (driven over the
// DevTools protocol with `ws`, no extra packages), the game sped up. The test can reach into the live
// game to set up a moment (inject a cheat, stop the watching) and then checks what the page did.
//
//   node test/ui.mjs                 all checks: cheats (cuff, board, muck), catch, wrong call, 2 full runs
//   node test/ui.mjs runs 6          6 full bot-played runs side by side, page errors and invariants checked
//   node test/ui.mjs cheat           just the scripted cheat moments
//   node test/ui.mjs showdown        the showdown count, speeding it up, skipping it, everyone ready ends the wait
//   node test/ui.mjs vices           each vice scene plays at its owner's seat, on two pages, when ordered and when it takes effect
//   node test/ui.mjs palm            a palm (seen by its witness) against a touch: card under the hand, up the cuff
//   node test/ui.mjs minigame        the minigame tray on the felt; taps on it hit and miss as before
//   node test/ui.mjs prefs           settings panel, calm motion banner, quality levels and their frame rate in software rendering
//   add --shots to save screenshots to test/ui-out/
import { spawn } from 'node:child_process';
// LF_GL=cpu forces software GL (SwiftShader); default uses the real GPU through ANGLE/D3D11.
const GL_FLAGS = process.env.LF_GL === 'cpu' ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { createServer } from '../server/server.mjs';

const OUT = fileURLToPath(new URL('./ui-out/', import.meta.url));
const args = process.argv.slice(2), SHOTS = args.includes('--shots'), mode = args.find(a => !a.startsWith('--')) ?? 'all';
const nRuns = +(args.find(a => /^\d+$/.test(a)) ?? 2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = []; let checks = 0;
const ok = (cond, what) => { checks++; if (!cond) { fails.push(what); console.log('  FAIL', what); } };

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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lf-ui-'));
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
    async page(url) {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const errors = [], s = (m, p) => send(m, p, sessionId);
      subs.set(sessionId, m => {
        if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
      });
      await s('Runtime.enable'); await s('Page.enable'); await s('Emulation.setFocusEmulationEnabled', { enabled: true }); await s('Page.bringToFront'); // a background tab draws no frames
      await s('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
      await s('Page.navigate', { url });
      const evalJs = async (expr) => { const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
      return {
        errors, eval: evalJs,
        async until(expr, ms = 20000, what = expr) { const end = Date.now() + ms; for (;;) { let v; try { v = await evalJs(expr); } catch { v = null; } if (v) return v; if (Date.now() > end) throw Error('timed out waiting for ' + what); await sleep(50); } },
        async shot(name) { if (!SHOTS) return; fs.mkdirSync(OUT, { recursive: true }); const { data } = await s('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); fs.writeFileSync(path.join(OUT, name + '.jpg'), Buffer.from(data, 'base64')); },
        close: () => send('Target.closeTarget', { targetId }),
      };
    },
    close() { sock.close(); proc.kill(); setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 500); },
  };
}

/** Open the page with ?test, open a table, deal. Returns the page and the server-side room. */
async function table(browser, srv, base, name, rules = 'crew') {
  const p = await browser.page(base + '/?test');
  await p.until(`!!(document.querySelector('#create') && window.__lf)`, 15000, 'the title screen');
  if (process.env.DEBUG) console.log('title fps', await p.eval(FPS));
  await p.eval(`document.querySelector('#name').value = ${JSON.stringify(name)}; document.querySelector('#create').click()`);
  await p.until(`__lf.seat() >= 0 && !document.querySelector('#deal').hidden && document.querySelector('#rcode').textContent.length === 4`, 10000, 'the lobby');
  await sleep(200); // the roster
  const code = await p.eval(`document.querySelector('#rcode').textContent`), room = srv.rooms.get(code); // this page's own table
  if (!room) throw Error('no table ' + code);
  await p.eval(`localStorage.setItem('lf-rules', ${JSON.stringify(rules)}); document.querySelector('#deal').click()`);
  await p.until(`window.__lf.view()`, 10000, 'the first view');
  return { p, room };
}

/** Bots play every seat, the page only watches; checks invariants at every phase change and every missed cheat. */
async function fullRun(browser, base, srv, k) {
  const { p, room } = await table(browser, srv, base, 'Run' + k), phases = [];
  let last = '', cheatsSeen = 0;
  for (const end = Date.now() + 15 * 60000; Date.now() < end;) {
    const st = await p.eval(`(() => { const v = __lf.view(); return v && { ph: v.phase, lv: v.level, rnd: v.rnd, cheats: __lf.ev.filter(e => e.t === 'cheat').length, missed: document.querySelector('#missed').classList.contains('on'), flags: __lf.flags().length, hud: !document.querySelector('#hud').hidden, board: v.board.filter(Boolean).length } })()`);
    if (!st) { await sleep(100); continue; }
    if (st.cheats > cheatsSeen) { cheatsSeen = st.cheats; ok(st.missed, `run ${k}: a cheat landed but the Missed it banner is not showing`); ok(st.flags > 0, `run ${k}: a cheat landed but no card is flagged`); }
    const key = `${st.lv}.${st.rnd}.${st.ph}`;
    if (key !== last) {
      last = key; phases.push(st.ph); ok(st.hud, `run ${k}: HUD hidden in ${key}`);
      if (st.ph === 'showdown') ok(st.board === 5, `run ${k}: showdown with ${st.board} board cards`);
      if (['reveal', 'live', 'showdown', 'shop', 'won', 'lost'].includes(st.ph)) await p.shot(`run${k}-L${st.lv}R${st.rnd}-${st.ph}`);
      if (st.ph === 'won' || st.ph === 'lost') break;
    }
    await sleep(60);
  }
  ok(last.endsWith('won') || last.endsWith('lost'), `run ${k}: did not finish (stuck at ${last})`);
  ok(!p.errors.length, `run ${k}: page errors: ${p.errors.slice(0, 3).join(' | ')}`);
  const g = room.game.log ?? {};
  console.log(`  run ${k}: ${last.split('.').pop()} at level ${last.split('.')[0]}, ${phases.length} phases, cheats landed ${g.cheats}, deterred ${g.deterred}, caught ${g.catches}, page errors ${p.errors.length}`);
  await p.close();
}

/** Settings: the panel, persistence, calm motion still shows the missed banner, quality levels and frame rate (software GL = a weak GPU). */
async function prefs(browser, base, srv) {
  const { p, room } = await table(browser, srv, base, 'Prefs');
  await p.eval("document.querySelector('#gear').click()");
  const rows = await p.eval("[...document.querySelectorAll('#prefs .prow')].map(r => r.querySelector('b').textContent)");
  ok(rows.join() === 'Picture,Motion,Suits', 'settings rows: ' + rows.join());
  const click = (row, label) => p.eval(`[...document.querySelectorAll('#prefs .prow')].find(r => r.querySelector('b').textContent === ${JSON.stringify(row)}).querySelectorAll('.seg button')[${label}].click()`);
  await click('Motion', 1); await click('Suits', 1);
  ok(await p.eval("document.body.classList.contains('still') && document.body.classList.contains('four')"), 'calm and four-colour classes not on');
  ok(await p.eval("JSON.parse(localStorage.getItem('lf-settings')).motion === 'reduce'"), 'settings not saved');
  await p.eval("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))");
  ok(await p.eval("document.querySelector('#prefs').hidden"), 'Escape does not close the panel');
  // calm motion: a missed cheat still shows its banner
  const g = room.game; for (const end = Date.now() + 120000; !(g.phase === 'live' && !g.tell && g.left > 4000);) { if (Date.now() > end) throw Error('prefs: never live'); if (g.phase === 'live') g.cheats = []; await sleep(20); }
  room.autoplay = false; g.act = (i, a) => a.t === 'watch' || a.t === 'catch' ? false : Object.getPrototypeOf(g).act.call(g, i, a);
  g.seats.forEach(s => { s.watch = false; }); g.cheats = [{ street: g.street, at: g.left, kind: 'cuff' }];
  await p.until("__lf.ev.some(e => e.t === 'cheat')", 8000, 'the cheat (calm)');
  await sleep(400); const op = +(await p.eval("(() => { const m = document.querySelector('#missed'), a = m.getAnimations()[0]; if (a) a.currentTime = 600; return getComputedStyle(m).opacity; })()")); // the banner at 0.6 s, whatever the tab's frame rate
  ok(op > 0.8, 'calm motion: Missed it banner opacity ' + op);
  // quality levels and frame rate
  const fps = {};
  for (const [q, lvl] of [['high', 0], ['medium', 1], ['low', 3]]) {
    await p.eval(`(() => { const s = JSON.parse(localStorage.getItem('lf-settings')); s.quality = '${q}'; localStorage.setItem('lf-settings', JSON.stringify(s)); })()`);
    await click('Picture', ['auto', 'high', 'medium', 'low'].indexOf(q));
    ok(await p.eval('__lf.scene.level') === lvl, `quality ${q}: scene level ${await p.eval('__lf.scene.level')}`);
    // cost of one drawn frame, CPU and GPU (finish waits for the GPU), timed directly so tab throttling does not matter
    fps[q] = await p.eval("(() => { const sc = __lf.scene, gl = sc.gl.getContext(); for (let i = 0; i < 12; i++) { sc.frame(performance.now()); gl.finish(); } const ms = []; for (let i = 0; i < 25; i++) { const t = performance.now(); sc.frame(t); gl.finish(); ms.push(performance.now() - t); } ms.sort((x, y) => x - y); return Math.round(ms[12]); })()");
  }
  ok(!p.errors.length, 'prefs: page errors: ' + p.errors.slice(0, 3).join(' | '));
  const gpu = await p.eval("(() => { const gl = __lf.scene.gl.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); })()");
  console.log(`  renderer: ${gpu}`);
  console.log(`  settings panel ok, calm banner opacity ${op}, median ms per frame: high ${fps.high}, medium ${fps.medium}, low ${fps.low}`);
  await p.close();
}

/** One scripted moment: a real cheat (or an itch) at a known time, with nobody watching. */
async function moment(browser, base, srv, kind, { call = false, speed = SPEED } = {}) {
  const { p, room } = await table(browser, srv, base, 'Test');
  const g = room.game, act0 = g.act.bind(g); let allow = false;
  g.act = (i, a) => (a.t === 'watch' || (a.t === 'catch' && !(allow && i === 0))) ? false : act0(i, a); // nobody watches, only the test calls
  for (const end = Date.now() + 120000; !(g.phase === 'live' && g.street === (kind === 'board' ? 0 : 1) && !g.tell && g.left > 4000);) { if (Date.now() > end) throw Error('never reached the live phase'); if (g.phase === 'live') g.cheats = []; await sleep(20); }
  room.autoplay = false; const me = g.seats[0]; // from here the page's seat is the test's alone (no bot reaching for it)
  for (const end = Date.now() + 3000; (me.reach || me.mg || me.cry > 0) && Date.now() < end;) await sleep(20);
  g.seats.forEach(s => { s.watch = false; });
  if (call) { allow = true; await p.eval(`__lf.opts.autoCatch = true`); } // a player who reacts the moment the tell starts
  g.cheats = [{ street: g.street, at: g.left, kind }]; // only this one, so the outcome is clear
  if (call) { for (const end = Date.now() + 3000; !g.tell && Date.now() < end;) await sleep(5); if (g.tell) g.tell.left = 6000; } // this checks the flow, not reaction time: a headless frame can stall past a real tell
  const t0 = await p.until(`__lf.tells.find(t => t.kind === ${JSON.stringify(kind)})`, 3000, 'the tell to reach the page')
    .catch(e => { throw Error(`${kind}: ${e.message} (server: phase ${g.phase}, street ${g.street}, left ${g.left}, tell ${JSON.stringify(g.tell)}, cheats ${JSON.stringify(g.cheats)}, log ${g.log.cheats})`); });
  ok(t0.ms >= 300, `${kind}: tell is too short to see (${t0.ms} ms)`);
  const mid = SHOTS && sleep(t0.ms / speed * 0.4).then(() => p.shot(`${kind}${call ? '-call' : ''}-tell`));
  const res = kind === 'itch' && !call ? null : await p.until(`__lf.ev.find(e => e.t === 'cheat' || e.t === 'catch')`, 3000, 'the outcome', 8000).catch(() => null);
  await sleep(250);
  const st = await p.eval(`({ missed: document.querySelector('#missed').classList.contains('on'), text: document.querySelector('#missed').textContent, flags: __lf.flags().map(f => f.slot), fl: JSON.stringify(__lf.flags()), now: performance.now(), ev: __lf.ev.filter(e => ['cheat','catch'].includes(e.t)) })`);
  await mid; await p.shot(`${kind}${call ? '-call' : ''}-after`); // pictures last: they are slow without a GPU
  if (kind === 'itch') {
    ok(call ? st.ev.some(e => e.t === 'catch' && !e.ok) : !st.ev.length, `itch${call ? ' called' : ''}: expected ${call ? 'a wrong call' : 'nothing'}, got ${JSON.stringify(st.ev)}`);
    ok(!st.missed, 'itch: the Missed it banner showed for a fake tell');
  } else if (call) {
    ok(st.ev.some(e => e.t === 'catch' && e.ok), `${kind} called: no successful catch (${JSON.stringify(st.ev)})`);
    ok(!st.ev.some(e => e.t === 'cheat') && !st.missed, `${kind} called: the cheat still landed`);
  } else {
    ok(res?.t === 'cheat' && res.s === kind, `${kind}: no cheat event (${JSON.stringify(res)})`);
    ok(st.missed && /Missed it/.test(st.text), `${kind}: Missed it banner not shown`);
    ok(st.flags.length > 0, `${kind}: no card flagged`);
  }
  ok(!p.errors.length, `${kind}: page errors: ${p.errors.slice(0, 3).join(' | ')}`);
  if (process.env.DEBUG) console.log('    debug flags', st.fl, 'now', st.now, 'ev', JSON.stringify(st.ev), 'server cheats', g.log.cheats, 'catches', g.log.catches, 'tellN', g.tellN);
  console.log(`  ${kind}${call ? ' + catch' : ''}: tell ${t0.ms} ms -> ${st.ev.map(e => e.t + (e.t === 'catch' ? (e.ok ? ' ok' : ' wrong') : ' ' + e.s)).join(', ') || 'nothing'}${st.missed ? ', banner "' + st.text + '"' : ''}${st.flags.length ? ', flagged ' + st.flags.join(',') : ''}`);
  await p.close();
}

/** Wait on the server side until the table reaches the showdown, the page's seat left to the page; then hold the showdown open. */
async function toShowdown(g, room, what) {
  for (const end = Date.now() + 240000; !(g.phase === 'live' && g.street === 2);) { if (Date.now() > end) throw Error(what + ': never reached the last street'); await sleep(10); }
  room.autoplay = false; // the page's seat is the page's own now: nobody presses ready for it
  for (const end = Date.now() + 60000; g.phase !== 'showdown';) { if (Date.now() > end) throw Error(what + ': never reached the showdown'); await sleep(2); }
  g.left = 600000;
}
/** The showdown count: card by card, bonus, multiplier, House the same, verdict; Space speeds it, twice skips; Space after that is ready, and everyone ready ends the wait. */
async function showdown(browser, base, srv) {
  const { p, room } = await table(browser, srv, base, 'Count'), g = room.game;
  await toShowdown(g, room, 'showdown');
  await p.until(`__lf.view()?.phase === 'showdown' && __lf.scene.tally`, 5000, 'the count to start');
  if (process.env.DEBUG) console.log('fps', await p.eval(`new Promise(r => { let n = 0; const a = performance.now(); const f = () => { n++; if (performance.now() - a < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); })`), 'frame ms', await p.eval(`(() => { const t = performance.now(); __lf.scene.frame(t); return performance.now() - t; })()`));
  const n = await p.eval(`(() => { const v = __lf.view(); return { crew: v.crew.used.length, house: v.house.used.length, ct: v.crew.total, ht: v.house.total, won: v.won } })()`);
  // watch one full count at normal speed
  const seen = [], t0 = Date.now(); let shotC = false, shotH = false;
  for (;;) {
    const s = await p.eval(`(() => { const t = __lf.scene.tally; return t && { ...t, ctot: document.querySelector('#ctot').textContent, htot: document.querySelector('#htot').textContent, gap: !document.querySelector('#gap').hidden } })()`); if (!s) break;
    seen.push(s); if (process.env.DEBUG) console.log(Date.now() - t0, g.phase, g.left, JSON.stringify(s));
    if (!shotC && s.cs === 1 && s.lifted >= 2) { shotC = true; await p.shot('showdown-crew-count'); }
    if (!shotH && s.hs >= 1) { shotH = true; await p.shot('showdown-house-count'); }
    if (s.done || Date.now() - t0 > 20000) break; await sleep(40);
  }
  const ms = Date.now() - t0, last = seen.at(-1) ?? {};
  ok(last.done, 'showdown: the count never finished ' + p.errors.slice(0, 2).join(' | '));
  const order = (await p.eval(`__lf.beats.map(b => b.kind[0] + b.side).join(' ')`)), want = [...Array(n.crew).fill('c0'), 'b0', 'm0', ...Array(n.house).fill('c1'), 'b1', 'm1', 'v' + (n.won ? 0 : 1)].join(' ');
  ok(order === want, `showdown: beats ${order}, expected ${want}`);
  ok(await p.eval(`__lf.scene.cnt.beats.every((b, i, a) => !i || b.at - a[i - 1].at >= 300)`), 'showdown: beats are not spaced out one by one');
  ok(seen.every((s, i) => !i || (s.cs >= seen[i - 1].cs && s.hs >= seen[i - 1].hs && s.lifted >= seen[i - 1].lifted)), 'showdown: the count went backwards');
  const firstH = seen.findIndex(s => s.hs > 0), lastC = seen.findIndex(s => s.cs === 3); ok(lastC >= 0 && firstH >= lastC, 'showdown: the House was counted before the crew had its multiplier');
  ok(seen.some(s => s.cs === 1 && !s.gap && s.htot === '?'), 'showdown: the totals were shown before the count');
  ok(last.crew === n.ct && last.house === n.ht && +last.ctot === n.ct && +last.htot === n.ht, `showdown: final count ${last.crew}/${last.house}, HUD ${last.ctot}/${last.htot}, expected ${n.ct}/${n.ht}`);
  await sleep(150); ok(await p.eval(`!document.querySelector('#gap').hidden`), 'showdown: the result row did not show after the count');
  ok(ms > 4000, `showdown: the count ran too fast to follow (${ms} ms)`);
  await sleep(500); await p.shot('showdown-verdict');
  // Space speeds it up
  let jumped = false; const timed = async (presses) => { await p.eval(`__lf.scene.cnt = null; __lf.beats.length = 0`); await p.until(`__lf.scene.tally && !__lf.scene.tally.done`, 2000, 'the count to restart'); const a = Date.now(); for (let i = 0; i < presses; i++) await p.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))`); jumped = await p.eval(`__lf.scene.cnt.t >= __lf.scene.cnt.end`); await p.until(`__lf.scene.tally?.done`, 20000, 'the count to end'); return Date.now() - a; };
  const fast = await timed(1), j1 = jumped, skip = await timed(2);
  ok(fast < ms * 0.45, `showdown: Space did not speed the count (${fast} ms vs ${ms} ms)`);
  ok(!j1 && jumped, `showdown: two presses did not jump to the end of the count (one press ${j1}, two ${jumped})`);
  // a click speeds it too
  await p.eval(`__lf.scene.cnt = null`); await p.until(`__lf.scene.tally && !__lf.scene.tally.done`, 2000, 'the count to restart');
  await p.eval(`(() => { const c = document.querySelector('#cv'), r = c.getBoundingClientRect(); c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 30, clientY: r.top + 30, button: 0, pointerId: 1 })); })()`);
  ok(await p.eval(`__lf.scene.cnt.rate`) > 1, 'showdown: a click did not speed the count');
  // engine skip: once counted, Space is "ready", and with every seat ready the showdown ends at once (the clock still has 10 minutes)
  await p.until(`__lf.scene.tally?.done`, 20000, 'the count to end');
  await p.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }))`);
  const t1 = Date.now(); for (; g.phase === 'showdown' && Date.now() - t1 < 4000;) await sleep(20);
  ok(g.phase !== 'showdown', `showdown: everyone ready did not end the showdown (left ${g.left})`);
  ok(!p.errors.length, 'showdown: page errors: ' + p.errors.slice(0, 3).join(' | '));
  console.log(`  count ${n.crew}+${n.house} cards, ${ms} ms, with Space ${fast} ms, twice ${skip} ms, crew ${n.ct} vs House ${n.ht} (${n.won ? 'won' : 'lost'}), ready skip ${Date.now() - t1} ms`);
  await p.close();
}

/** Hold'em: lobby toggle, both cards count, tap to choose the card he gets, the reach carries it, the combo badge, and the count per player. */
async function holdem(browser, base, srv) {
  // lobby toggle (default Hold'em)
  const q = await browser.page(base + '/?test'); await q.until(`!!(document.querySelector('#create') && window.__lf)`, 15000, 'the title screen');
  await q.eval(`localStorage.removeItem('lf-rules'); document.querySelector('#create').click()`); await q.until(`!document.querySelector('#rules').hidden && document.querySelector('#rules').textContent.length > 0`, 10000, 'the rules button');
  const r0 = await q.eval(`document.querySelector('#rules').textContent`); await q.eval(`document.querySelector('#rules').click()`); const r1 = await q.eval(`[document.querySelector('#rules').textContent, localStorage.getItem('lf-rules')]`);
  ok(r0 === "Hold'em" && r1[0] === 'Classic' && r1[1] === 'crew', `rules toggle: ${r0} -> ${r1}`); await q.eval(`localStorage.removeItem('lf-rules')`); await q.close();
  const { p, room } = await table(browser, srv, base, 'Holdem', 'holdem'), g = room.game, me = await p.eval('__lf.seat()');
  ok(g.rules === 'holdem', 'the table was dealt with Hold em rules');
  for (const end = Date.now() + 120000; !(g.phase === 'live' && g.left > 6000);) { if (Date.now() > end) throw Error('holdem: never live'); g.cheats = []; await sleep(10); }
  room.autoplay = false; g.cheats = []; g.left = 600000; const act0 = g.act; g.act = (i, a) => i !== me && a.t !== 'ready' ? false : act0.call(g, i, a); // only this page acts
  await p.until(`__lf.view().phase === 'live' && document.querySelectorAll('#mine .pc').length === 2`, 5000, 'two cards in hand');
  const h = await p.eval(`(() => { const v = __lf.view(), cs = [...document.querySelectorAll('#mine .pc')]; return { give: cs.findIndex(c => c.classList.contains('give')), keep: cs.filter(c => c.classList.contains('keep')).length, low: v.seats[v.you].hand.reduce((b, c, j, a) => c.r < a[b].r ? j : b, 0), badge: !document.querySelector('#combo').hidden && document.querySelector('#combo b').textContent, mult: v.combo.mult, scene: __lf.scene.give } })()`);
  ok(h.give === h.low && h.keep === 1 && h.scene === h.low, `default give is the lower card (give ${h.give}, low ${h.low}, scene ${h.scene})`);
  ok(h.badge === '×' + h.mult, `combo badge ${h.badge} vs x${h.mult}`);
  const other = 1 - h.give; await p.eval(`document.querySelectorAll('#mine .pc')[${other}].click()`);
  ok(await p.eval(`document.querySelectorAll('#mine .pc')[${other}].classList.contains('give') && __lf.scene.give === ${other}`), 'tapping the other card makes it the one to give');
  // hold slot 1 with his eyes away: the reach carries the chosen card
  const away = () => { g.gaze = { to: me, kind: 'away' }; g.gLeft = 600000; }; away();
  await p.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: '1' }))`); for (let t = 0; t < 50 && !g.seats[me].reach; t++) { away(); await sleep(20); }
  ok(!!g.seats[me].reach && g.seats[me].give === other, `the reach carries give=${g.seats[me].give}, expected ${other}`);
  await p.eval(`window.dispatchEvent(new KeyboardEvent('keyup', { key: '1' }))`);
  await p.shot('holdem-live');
  // the count: his hand first, then each player (beaten or scoring), the combo, the verdict
  g.act = act0; g.left = 50; room.autoplay = true;
  await toShowdown(g, room, 'holdem');
  await p.until(`__lf.view()?.phase === 'showdown' && __lf.scene.tally`, 5000, 'the count to start');
  const n = await p.eval(`(() => { const v = __lf.view(); return { hands: v.hands.map(x => ({ n: x.used.length, win: x.str > v.house.str })), house: v.house.used.length, ct: v.crew.total, ht: v.house.total, won: v.won, m: v.combo.mult } })()`);
  await p.eval(`__lf.scene.cnt = null; __lf.beats.length = 0`); let shot = false;
  for (const end = Date.now() + 30000; !(await p.eval(`!!__lf.scene.tally?.done`));) { if (Date.now() > end) break; if (!shot && await p.eval(`__lf.beats.some(b => b.kind === 'mult' && b.side === 0)`)) { shot = true; await p.shot('holdem-count'); } await sleep(60); }
  const order = await p.eval(`__lf.beats.map(b => b.kind[0] + b.side + (b.seat ?? '') + (b.win === undefined ? '' : b.win ? 'W' : 'L')).join(' ')`);
  const want = [...Array(n.house).fill('c1'), 'b1', 'm1', ...n.hands.flatMap((x, i) => [...Array(x.n).fill('c0' + i), 'b0' + i, 'm0' + i + (x.win ? 'W' : 'L')]), ...(n.won ? ['c0'] : []), 'v' + (n.won ? 0 : 1)].join(' ');
  ok(order === want, `holdem count: beats ${order}, expected ${want}`);
  await sleep(200);
  const fin = await p.eval(`({ t: __lf.scene.tally?.crew, c: document.querySelector('#ctot').textContent, h: document.querySelector('#htot').textContent, glyphs: document.querySelectorAll('#csum .plus').length, lost: document.querySelectorAll('#csum .plus.lost').length })`);
  ok(fin.t === (n.won ? n.ct : 0) && +fin.c === (n.won ? n.ct : 0) && +fin.h === n.ht, `holdem count: crew ${fin.t}/${fin.c} vs ${n.won ? n.ct : 0}, House ${fin.h} vs ${n.ht}`);
  ok(fin.glyphs === n.hands.length && fin.lost === n.hands.filter(x => !x.win).length, `holdem totals row: ${fin.glyphs} hands, ${fin.lost} beaten`);
  await sleep(300); await p.shot('holdem-verdict');
  ok(!p.errors.length, 'holdem: page errors: ' + p.errors.slice(0, 3).join(' | '));
  console.log(`  give default ok, pick ok, reach give ok; count ${n.hands.map(x => x.win ? 'W' : 'L').join('')} combo x${n.m}, crew ${n.ct} vs House ${n.ht} (${n.won ? 'won' : 'lost'})`);
  await p.close();
}

/** A second page at the same table. */
async function join(browser, base, code, name) {
  const p = await browser.page(base + '/?test');
  await p.until(`!!(document.querySelector('#joinb') && window.__lf)`, 15000, 'the title screen (2nd page)');
  await p.eval(`document.querySelector('#name').value = ${JSON.stringify(name)}; document.querySelector('#code').value = ${JSON.stringify(code)}; document.querySelector('#joinb').click()`);
  await p.until(`__lf.seat() >= 0`, 10000, 'the second seat');
  return p;
}
/** Record every set piece the scene starts (id, seat, phase), whatever the frame rate. */
const SPY = `(() => { const P = __lf.scene.props; if (P.spied) return; P.spied = true; const f = P.play.bind(P); window.__plays = []; P.play = (id, seat, x, h) => { __plays.push({ id, seat, ph: __lf.view()?.phase }); return f(id, seat, x, h); }; })()`;
/** Vices: each of the 8 is ordered at a real bar; its scene plays at the owner's seat on both pages when ordered and again when it takes effect. */
async function vices(browser, base, srv) {
  const p1 = await browser.page(base + '/?test');
  await p1.until(`!!(document.querySelector('#create') && window.__lf)`, 15000, 'the title screen');
  await p1.eval(`document.querySelector('#name').value = 'Bar'; document.querySelector('#create').click()`);
  await p1.until(`__lf.seat() >= 0 && document.querySelector('#rcode').textContent.length === 4`, 10000, 'the lobby');
  const code = await p1.eval(`document.querySelector('#rcode').textContent`), room = srv.rooms.get(code), p2 = await join(browser, base, code, 'Mate');
  await sleep(300); await p1.eval(`document.querySelector('#deal').click()`); await p1.until(`__lf.view()`, 10000, 'the first view'); await p2.until(`__lf.view()`, 10000, 'the first view (2nd page)');
  const pages = [p1, p2]; for (const p of pages) await p.eval(SPY);
  const g = room.game, batches = [['whiskey', 'cigar', 'friend'], ['espresso', 'shades', 'parrot'], ['mustache', 'steak', 'whiskey']];
  let shot = 0;
  for (const batch of batches) {
    for (const end = Date.now() + 240000; g.phase !== 'bar';) { if (Date.now() > end || ['won', 'lost'].includes(g.phase)) throw Error('vices: no bar (' + g.phase + ')'); await sleep(2); }
    room.autoplay = false; g.menu = [...new Set(batch)]; g.chips += 60; g.left = 60000;
    g.seats.forEach((q, i) => { q.vice = null; q.ready = false; q.buzz = 0; ok(g.act(i, { t: 'order', id: batch[i] }), `vices: ${batch[i]} could not be ordered`); });
    for (const p of pages) await p.until(`__lf.view()?.seats.every(s => s.vice)`, 5000, 'the orders to reach the page');
    await sleep(500); if (shot++ === 0) await p1.shot('vices-ordered');
    g.left = 100; room.autoplay = true;
    for (const end = Date.now() + 60000; g.phase !== 'live';) { if (Date.now() > end) throw Error('vices: never went live'); await sleep(1); }
    room.autoplay = false; // the people's seats wait, so the first street runs its full time (the parrot squawks 4 s in)
    const cig = batch.indexOf('cigar'); if (cig >= 0) { const q = g.seats[cig]; q.mg = null; q.reach = null; ok(g.act(cig, { t: 'puff' }), `vices: the cigar would not puff (phase ${g.phase}, vice ${q.vice}, used ${q.used}, mg ${!!q.mg})`); }
    for (const end = Date.now() + 20000; !(g.phase !== 'live' || g.street > 0 || g.left < 16000 - 4800);) await sleep(5);
    room.autoplay = true;
    await sleep(800); if (shot === 1) await p1.shot('vices-live');
    for (const [k, p] of pages.entries()) {
      const want = JSON.stringify(batch.flatMap((id, i) => [[id, i, 'bar'], [id, i, 'live']]));
      await p.until(`${want}.every(([id, seat, ph]) => __plays.some(q => q.id === id && q.seat === seat && q.ph === ph))`, 10000).catch(() => null);
      const plays = await p.eval(`__plays.slice()`);
      batch.forEach((id, i) => {
        ok(plays.some(q => q.id === id && q.seat === i && q.ph === 'bar'), `vices: page ${k + 1} did not see ${id} ordered at seat ${i}`);
        const fx = id; // puff plays the cigar, a squawk the parrot
        ok(plays.some(q => q.id === fx && q.seat === i && q.ph === 'live'), `vices: page ${k + 1} did not see ${id} take effect at seat ${i} (${JSON.stringify(plays.filter(q => q.seat === i))})`);
      });
      await p.eval(`__plays.length = 0`);
    }
  }
  for (const [k, p] of pages.entries()) ok(!p.errors.length, `vices: page ${k + 1} errors: ${p.errors.slice(0, 3).join(' | ')}`);
  console.log(`  8 vices ordered at 3 bars, each seen on both pages when ordered and when it took effect`);
  await p1.close(); await p2.close();
}

/** A palm reads as a palm in his hands alone: the witness sees the card slide under his hand and go up his cuff; a touch (and a palm someone else witnessed) never moves a card. */
async function palm(browser, base, srv) {
  const { p, room } = await table(browser, srv, base, 'Palm'), g = room.game;
  for (const end = Date.now() + 120000; g.phase !== 'shuffle';) { if (Date.now() > end) throw Error('palm: never shuffled'); await sleep(2); }
  const step0 = Object.getPrototypeOf(g).stepShuffle; g.stepShuffle = function () { if (this.move) step0.call(this); }; // the shuffle holds between the test's moves
  for (const end = Date.now() + 5000; g.move && Date.now() < end;) await sleep(2);
  // freeze the page's own frame loop while the test draws chosen moments, so a picture shows that moment
  await p.eval(`(() => { const sc = __lf.scene; sc.realFrame = sc.realFrame ?? sc.frame.bind(sc); })()`);
  const sample = (u) => `(() => { const sc = __lf.scene, s = sc.sw; sc.realFrame(s.t + ${u} * s.ms); const i = sc.palmInfo; return { u: ${u}, kind: s.kind, fly: sc.palmFly.g.visible, slot: sc.deck[s.a].g.visible, fx: i.fx, fy: i.fy, fz: i.fz, sx: i.sx, sz: i.sz, hx: i.hx, hy: i.hy, hz: i.hz, curl: i.curl } })()`;
  const out = {};
  for (const [name, kind, seer] of [['palm', 'palm', 0], ['touch', 'touch', 1], ['other-palm', 'palm', 1]]) {
    const n0 = await p.eval(`__lf.scene.sw?.n ?? -1`);
    g.begin({ kind, a: -1, b: -1, ms: 1600, blind: [], seer, what: 'r' });
    await p.until(`(__lf.scene.sw?.n ?? -1) !== ${n0}`, 5000, name + ' to reach the page');
    for (const end = Date.now() + 8000; g.move && Date.now() < end;) await sleep(1);
    await p.eval(`__lf.scene.frame = () => {}`);
    const run = []; for (let k = 0; k <= 40; k++) run.push(await p.eval(sample(k / 40)));
    for (const u of name === 'palm' ? [0.3, 0.5, 0.76] : [0.5]) { await p.eval(sample(u)); await p.shot(`${name}-${Math.round(u * 100)}`); }
    await p.eval(`__lf.scene.frame = __lf.scene.realFrame`);
    out[name] = run;
  }
  const P = out.palm, d = (a, x, z) => Math.hypot(a.fx - x, a.fz - z);
  if (process.env.DEBUG) for (const q of P) console.log(JSON.stringify(q, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v));
  ok(P[0].kind === 'palm', 'palm: the witness got ' + P[0].kind);
  ok(P.some(q => q.u <= 0.3 && q.fly && d(q, q.sx, q.sz) < 0.35), 'palm: the card never started sliding from its spot');
  ok(P.some(q => q.u > 0.45 && q.u < 0.7 && q.fly && !q.slot && q.curl > 0.85 && d(q, q.hx, q.hz) < 0.5), 'palm: no moment with the card under a closed hand');
  ok(P.some(q => q.u > 0.7 && q.u < 0.82 && q.fly && q.fz < q.sz - 0.5 && q.fy > 0.3), 'palm: the card never went up toward his cuff');
  ok(P.filter(q => q.u >= 0.9).every(q => !q.fly && q.slot), 'palm: the spot is not refilled at the end');
  for (const k of ['touch', 'other-palm']) { const R = out[k]; ok(R.every(q => q.kind === 'touch'), `${k}: page saw ${R[0].kind}, expected a touch`); ok(R.every(q => !q.fly && q.slot), `${k}: a touch moved a card`); }
  ok(!p.errors.length, 'palm: page errors: ' + p.errors.slice(0, 3).join(' | '));
  console.log(`  palm: card slides under, hand closes (curl ${Math.max(...P.map(q => q.curl)).toFixed(2)}), card up the cuff; touch and an unwitnessed palm move nothing`);
  delete g.stepShuffle; await p.close();
}

/** Minigames on a tray in the scene, not in a panel: the tray sits on the felt in front of you, and taps on it play the game with unchanged rules. */
async function minigame(browser, base, srv) {
  const { p, room } = await table(browser, srv, base, 'Tray'), g = room.game;
  for (const end = Date.now() + 120000; !(g.phase === 'live' && g.left > 9000);) { if (Date.now() > end) throw Error('minigame: never live'); await sleep(5); }
  room.autoplay = false; const me = g.seats[0];
  for (const end = Date.now() + 4000; (me.reach || me.mg) && Date.now() < end;) await sleep(10);
  me.reach = null; me.mg = null; me.cuffed = 0; me.tricks = ['chips']; g.left = 60000; // Dropped Chips: Pop, which needs a tap on the right spot
  await p.until(`__lf.view()?.tricks?.length === 1 && !__lf.view().seats[__lf.view().you].mg`, 5000, 'the trick to reach the page');
  await p.eval(`__lf.act({ t: 'trick', i: 0 })`);
  for (const end = Date.now() + 5000; !me.mg && Date.now() < end;) await sleep(2); ok(!!me.mg, 'minigame: did not start'); me.mg.steps.forEach(q => { q.limit = 60000; }); // no timeouts: this checks taps, not speed
  await p.until(`__lf.view()?.mg`, 5000, 'the minigame to start');
  await p.until(`__lf.scene.tray && __lf.scene.tray.g.visible && __lf.scene.tray.k > 0.6`, 15000, 'the tray to rise');
  const st = await p.eval(`(() => { const sc = __lf.scene, a = sc.mgScreen(0, 0), b = sc.mgScreen(1, 1), mg = document.querySelector('#mg'); return { a, b, panel: getComputedStyle(mg).display } })()`);
  ok(st.panel === 'none', 'minigame: the old panel still shows (' + st.panel + ')');
  ok(st.a.y >= 582 && st.b.y <= 718 && st.a.x > 250 && st.b.x < 1030, `minigame: the tray is not on the felt in front of you, clear of the seat panels (${JSON.stringify(st)})`);
  await p.shot('minigame-tray');
  // tap each chip where the tray shows it, then once off the chip
  const tapAt = async (u, v) => { const q = await p.eval(`(() => { const s = __lf.scene.mgScreen(${u}, ${v}), c = document.querySelector('#cv'), r = c.getBoundingClientRect(); return { x: r.left + s.x / 1280 * r.width, y: r.top + s.y / 720 * r.height }; })()`); await p.eval(`(() => { const el = document.elementFromPoint(${q.x}, ${q.y}); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: ${q.x}, clientY: ${q.y}, button: 0, pointerId: 1 })); return el.id || el.tagName; })()`); };
  const target = await p.eval(`(() => { const m = __lf.view().mg; return { n: m.n, i: m.i, s: m.steps[m.i] } })()`);
  const steps0 = await p.eval(`__lf.ev.filter(e => e.t === 'step' && e.seat === __lf.seat()).length`);
  await tapAt(target.s.p, target.s.q);
  await p.until(`__lf.ev.filter(e => e.t === 'step' && e.seat === __lf.seat()).length > ${steps0}`, 5000, 'the tap to score');
  const hit = await p.eval(`__lf.ev.filter(e => e.t === 'step' && e.seat === __lf.seat()).at(-1)`);
  ok(hit.ok, 'minigame: a tap on the chip on the tray missed');
  await p.until(`__lf.view()?.mg?.i === ${target.i + 1}`, 5000, 'the next chip').catch(() => null);
  const t2 = await p.eval(`(() => { const m = __lf.view().mg; return m && { i: m.i, s: m.steps[m.i] } })()`);
  if (t2) { const off = { u: t2.s.p > 0.5 ? 0.05 : 0.95, v: 0.5 }; const n1 = await p.eval(`__lf.ev.filter(e => e.t === 'step' && e.seat === __lf.seat()).length`); await tapAt(off.u, off.v); await p.until(`__lf.ev.filter(e => e.t === 'step' && e.seat === __lf.seat()).length > ${n1}`, 5000, 'the miss to score'); ok(!(await p.eval(`__lf.ev.filter(e => e.t === 'step' && e.seat === __lf.seat()).at(-1).ok`)), 'minigame: a tap off the chip counted as a hit'); }
  await sleep(300); await p.shot('minigame-tray-after');
  ok(!p.errors.length, 'minigame: page errors: ' + p.errors.slice(0, 3).join(' | '));
  console.log(`  tray at screen ${Math.round(st.a.x)},${Math.round(st.a.y)} to ${Math.round(st.b.x)},${Math.round(st.b.y)}; tap on the chip hit, tap off it missed`);
  await p.close();
}

const SPEED = 3, t0 = Date.now();
const FPS = `new Promise(r => { let n = 0; const a = performance.now(); const f = () => { n++; if (performance.now() - a < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); })`;
const srvFast = await createServer({ speed: 8, autoplay: true }), fastPort = await srvFast.listen(0, '127.0.0.1');
const srvReal = await createServer({ speed: SPEED, autoplay: true }), realPort = await srvReal.listen(0, '127.0.0.1');
const srv1 = await createServer({ speed: 1, autoplay: true }), port1 = await srv1.listen(0, '127.0.0.1'); // calls need real time: a stalled headless frame can outlast a sped-up tell
const browser = await launch();
try {
  if (mode === 'all' || mode === 'cheat') {
    console.log('scripted moments (game at 3x, calls at 1x):');
    for (const k of ['cuff', 'board', 'muck']) await moment(browser, `http://127.0.0.1:${realPort}`, srvReal, k);
    await moment(browser, `http://127.0.0.1:${port1}`, srv1, 'cuff', { call: true, speed: 1 });
    await moment(browser, `http://127.0.0.1:${port1}`, srv1, 'itch', { call: true, speed: 1 });
  }
  if (mode === 'all' || mode === 'holdem') { console.log('holdem:'); await holdem(browser, `http://127.0.0.1:${fastPort}`, srvFast); }
  if (mode === 'all' || mode === 'showdown') { console.log('showdown count:'); await showdown(browser, `http://127.0.0.1:${fastPort}`, srvFast); }
  if (mode === 'all' || mode === 'vices') { console.log('vices:'); await vices(browser, `http://127.0.0.1:${fastPort}`, srvFast); }
  if (mode === 'all' || mode === 'palm') { console.log('palm:'); await palm(browser, `http://127.0.0.1:${realPort}`, srvReal); }
  if (mode === 'all' || mode === 'minigame') { console.log('minigame tray:'); await minigame(browser, `http://127.0.0.1:${port1}`, srv1); }
  if (mode === 'all' || mode === 'prefs') { console.log('settings:'); await prefs(browser, `http://127.0.0.1:${port1}`, srv1); }
  if (mode === 'all' || mode === 'runs') {
    console.log(`${nRuns} full runs, bots in every seat (game at 8x):`);
    await Promise.all(Array.from({ length: nRuns }, (_, k) => fullRun(browser, `http://127.0.0.1:${fastPort}`, srvFast, k + 1).catch(e => ok(false, `run ${k + 1}: ${e.message}`))));
  }
} catch (e) { ok(false, e.message); }
browser.close(); await srvFast.close(); await srvReal.close(); await srv1.close();
console.log(`${fails.length ? 'FAILED' : 'ok'}: ${checks - fails.length}/${checks} checks in ${Math.round((Date.now() - t0) / 1000)} s${SHOTS ? ', screenshots in test/ui-out/' : ''}`);
process.exit(fails.length ? 1 : 0);
