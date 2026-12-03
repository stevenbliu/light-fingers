import type { Action, Card, Ev, View } from '../engine/types.ts';
import { RARITY, SAYS, SUITS, SUIT_NAMES, rankName, trick } from '../engine/content.ts';
import { SLEEVE, power } from '../engine/powers.ts';
import { W, H, ROW, CH } from './scene.ts';
import { createScene } from './scene3d.ts';
import { createHud } from './hud.ts';
import { createTable } from './table.ts';
import { BOARD } from '../engine/powers.ts';
import { initTips, showAt, hide } from './tips.ts';
import { coach, initCoach, strip } from './coach.ts';
import { icon } from './icons.ts';
import { MiniGame } from './minigame.ts';
import { sfx, unlock, tension } from './audio.ts';
import { setStill } from './scene.ts';
import { onSettings, isStill } from './settings.ts';
import { createPrefs } from './prefs.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const el = (tag: string, cls = '', txt = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
const cv = $<HTMLCanvasElement>('#cv'), scene = createScene(cv);
let ws: WebSocket | null = null, v: View | null = null, seat = -1, room = '', token = '', host = -1, players: { name: string; bot: boolean; on: boolean }[] = [], lastEv = 0, playing = false, retry = 0;

// ---- layout ----
function fit() { const k = Math.min(innerWidth / W, innerHeight / H), d = Math.min(2, devicePixelRatio || 1); $('#stage').style.transform = `translate(${(innerWidth - W * k) / 2}px,${(innerHeight - H * k) / 2}px) scale(${k})`; cv.width = Math.round(W * k * d); cv.height = Math.round(H * k * d); }
addEventListener('resize', fit); fit();

// ---- net ----
const tx = (o: object) => { if (ws?.readyState === 1) ws.send(JSON.stringify(o)); };
const act = (a: Action) => tx({ t: 'act', a });
// ?test opens a read-only window for test/ui.mjs: the latest view, every event, and a way to act.
const TEST = new URLSearchParams(location.search).has('test'), tlog: Ev[] = [], tells: NonNullable<View['tell']>[] = [], beats: { kind: string; side: number; id: number; t: number; seat?: number; win?: boolean; m?: number }[] = [], tst = { autoCatch: false };
if (TEST) Object.assign(window, { __lf: { scene, view: () => v, ev: tlog, tells, beats, opts: tst, act, seat: () => seat, flags: () => (scene as unknown as { flags: unknown[] }).flags } });
const mg = new MiniGame($<HTMLCanvasElement>('#mg'), (i, x) => act({ t: 'mg', i, x }));
if (scene.mgAttach(mg.cv)) mg.cv.classList.add('inscene'); // the 3D scene draws it on a tray on the felt; taps arrive through the stage canvas
const loop = (t: number) => { scene.frame(t); mg.frame(t); tickHud(); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
function connect(join: object) {
  const s = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  s.onopen = () => { retry = 0; tx({ t: 'join', ...join }); };
  s.onmessage = e => { if (ws === s) got(JSON.parse(e.data)); };
  s.onclose = e => { if (ws !== s) return; if (e.code === 4001) return toast('You opened this seat in another tab'); if (room && retry++ < 8) { toast('Connection lost, reconnecting'); setTimeout(() => connect({ room, token }), 500 * retry); } };
}
function got(m: any) {
  if (m.t === 'welcome') { seat = m.seat; room = m.room; token = m.token; sessionStorage.setItem('lf', JSON.stringify({ room, token })); history.replaceState(null, '', '?room=' + room); lobby(); }
  if (m.t === 'roster') { host = m.host; players = m.players; playing = m.playing; scene.names = players.map(p => p.name); lobby(); hud(); }
  if (m.t === 'v') onView(m.v);
  if (m.t === 'say') { scene.bubble(m.seat, SAYS[m.i]); sfx.click(); }
  if (m.t === 'err') { if (['no_room', 'full', 'busy'].includes(m.code)) { sessionStorage.removeItem('lf'); if (seat < 0) { token = ''; room = ''; } $('#jerr').textContent = m.msg; lobby(); } toast(m.msg); }
}
let toastT = 0; function toast(s: string) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(toastT); toastT = window.setTimeout(() => t.classList.remove('on'), 2600); }

// ---- lobby ----
$<HTMLInputElement>('#name').value = localStorage.getItem('lf-name') ?? '';
const q = (new URLSearchParams(location.search).get('room') ?? '').toUpperCase(); $<HTMLInputElement>('#code').value = q;
const nm = () => { const n = $<HTMLInputElement>('#name').value.trim() || 'Player'; localStorage.setItem('lf-name', n); return n; };
$('#create').onclick = () => { unlock(); connect({ name: nm() }); };
$('#joinb').onclick = () => { unlock(); const c = $<HTMLInputElement>('#code').value.trim(); if (c.length !== 4) { $('#jerr').textContent = 'Enter the four-letter table code'; return; } connect({ name: nm(), room: c }); };
$('#code').oninput = () => { $('#jerr').textContent = ''; };
$('#deal').onclick = () => { unlock(); tx({ t: 'start', rules: localStorage.getItem('lf-rules') === 'crew' ? 'crew' : 'holdem' }); };
// rules: Hold'em (each player's own hand) or Classic (one crew hand); the host's choice deals the table
const rulesBtn = $('#rules'), showRules = () => { const h = localStorage.getItem('lf-rules') !== 'crew'; rulesBtn.textContent = h ? "Hold'em" : 'Classic'; rulesBtn.dataset.tip = h ? 'c:holdem' : 'c:classic'; };
rulesBtn.onclick = () => { localStorage.setItem('lf-rules', localStorage.getItem('lf-rules') === 'crew' ? 'holdem' : 'crew'); showRules(); }; showRules();
$('#copy').onclick = () => { void navigator.clipboard?.writeText(location.href).then(() => toast('Link copied'), () => toast(location.href)); };
try { const s = JSON.parse(sessionStorage.getItem('lf') ?? 'null'); if (s && (!q || q === s.room)) { room = s.room; token = s.token; connect(s); } } catch { /* fresh start */ }
function lobby() {
  $('#title').hidden = !!room && seat >= 0; $('#lobby').hidden = !(room && seat >= 0) || playing; $('#hud').hidden = !playing;
  $('#rcode').textContent = room; $('#plist').replaceChildren(...players.map((p, i) => el('li', 's' + i, p.name + (i === seat ? ' (you)' : '') + (i === host ? ', host' : '') + (p.on ? '' : ', away'))));
  $('#deal').hidden = $('#rules').hidden = seat !== host; $('#waith').hidden = seat === host;
  if (!$('#how').firstChild) $('#how').append(strip()); for (let i = players.length; i < 3; i++) $('#plist').append(el('li', 'botseat', 'bot'));
  if (!playing) { coach(null); ui.reset(); }
}

// ---- view ----
const LINES: Record<string, string[]> = {
  caught: ['Hands where I can see them.', 'That is not yours.', 'Did you think I was blind?'], steal: ['Hm. Was that there before?', 'Something is... lighter.', 'I count my cards, you know.'],
  fooled: ['What is it now?', 'Good heavens.', 'Is that really necessary?'], noped: ['I have seen that one before.', 'Nice try.', 'Sit down.'], win: ['Impossible.', 'You may keep it. For now.'], lose: ['The House thanks you.', 'Better luck. Or better hands.'],
};
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const cname = (c: Card) => rankName(c.r) + SUITS[c.s];
function onView(n: View) {
  const old = v, fresh = !old || n.tick < old.tick; if (fresh) lastEv = n.ev.at(-1)?.n ?? 0;
  v = n; viewT = performance.now(); scene.set(n); mg.set(n.mg);
  if (TEST && n.tell && n.tell.n !== tells.at(-1)?.n) { tells.push(n.tell); if (tst.autoCatch) act({ t: 'catch' }); }
  if (n.swap && n.swap.n !== old?.swap?.n) { if (n.swap.kind === 'palm' || n.swap.kind === 'glimpse') sfx.secret(); else sfx.swap(); }
  if (n.phase === 'live' && n.gaze.kind === 'look' && old?.gaze.kind !== 'look') sfx.look();
  for (const e of n.ev) if (e.n > lastEv) { lastEv = e.n; event(e, n); }
  if (old?.phase === 'showdown' && n.phase !== 'showdown') verdict(verdictK, !!old.won);
  if (old?.phase !== n.phase) { scene.armed = false; tension(n.phase === 'live' || n.phase === 'shuffle' ? 1 : 0); holdEnd(false); menu(-1); }
  const mine = n.seats[n.you].reach; if (mine) reaching = true; else if (reaching) { reaching = false; sent = false; }
  table.update(n); scene.give = table.give(n) ?? -1; hud();
}
/** He got away with one: make it impossible not to notice, so next time they watch. */
let missedN = 0, missedR = -1;
function missed(e: Ev, n: View) {
  const key = n.level * 10 + n.rnd; if (key !== missedR) { missedR = key; missedN = 0; } missedN++;
  sfx.caught(); setTimeout(() => sfx.noped(), 180); scene.hit('#ff3b8a', 18); scene.say(pick(['Hm?', 'Nothing to see.', 'Where were we?']));
  scene.flag(e.s === 'board' ? BOARD + e.slot! : e.s === 'muck' ? -10 - e.slot! : e.slot!);
  if (e.s === 'muck') scene.bubble(e.slot!, 'Card switched!', false);
  const b = $('#missed'); b.replaceChildren(icon('eyeoff'), el('b', '', 'Missed it!'), el('span', '', e.s === 'cuff' ? 'sleeve card into his row' : e.s === 'board' ? 'a board card swapped' : 'a played card swapped'), el('em', '', missedN > 1 ? 'x' + missedN : '')); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on');
}
function event(e: Ev, n: View) {
  if (TEST) tlog.push(e);
  const name = (i: number) => players[i]?.name ?? 'Someone';
  if (e.t === 'phase' && (e.s === 'reveal' || e.s === 'showdown')) sfx.flip();
  if (e.t === 'reach') sfx.reach();
  if (e.t === 'board') sfx.flip();
  if (e.t === 'swap') { const me = e.seat === n.you; sfx.steal(); if ((e.slot ?? -1) >= 0 && e.slot! < BOARD) scene.fly(e.slot!, e.seat, null); scene.say(pick(LINES.steal)); scene.bubble(e.seat, 'Swapped' + (e.v ? ' +' + e.v + ' heat' : ''), true); if (me && e.slot! >= BOARD) toast('Board swap: everyone was looking'); }
  if (e.t === 'cheat') missed(e, n);
  if (e.t === 'catch') { if (e.ok) { sfx.win(); scene.hit('#45e0c8', 14); scene.say(pick(['I... must have slipped.', 'An accident, I assure you.', 'How dare— fine.'])); scene.bubble(e.seat, `Caught him! +${e.v}`, true); } else { sfx.noped(); scene.say(pick(['Excuse me?', 'Careful with accusations.'])); scene.bubble(e.seat, 'Wrong call', false); } }
  if (e.t === 'squawk') { sfx.secret(); scene.bubble(e.seat, e.v! < 0 ? 'Squawk! Junk there!' : 'Squawk! ' + SUITS[e.v!] + ' there!', true); }
  if (e.t === 'peel') { sfx.caught(); scene.bubble(e.seat, 'The mustache fell off', false); }
  if (e.t === 'stumble') scene.bubble(e.seat, 'Oops, wrong card', false);
  if (e.t === 'order') sfx.pull(0); // the drink itself plays at their seat (scene3d)
  if (e.t === 'deterred') scene.say('...');
  if (e.t === 'steal') { const c = n.seats[e.seat].stolen.at(-1) ?? null; scene.fly(e.slot!, e.seat, c); sfx.steal(); scene.say(pick(LINES.steal)); if (c) scene.bubble(e.seat, c.fx === 'curse' ? `Cursed ${cname(c)}` : `Got the ${cname(c)}`, c.fx !== 'curse'); }
  if (e.t === 'fumble') { sfx.noped(); scene.bubble(e.seat, e.ok ? 'It is nailed down' : 'Fumbled, wrong suit', false); if (e.seat === n.you) toast(e.ok ? 'That suit is nailed down. Heat rises.' : 'That card is not your suit. Heat rises.'); }
  if (e.t === 'empty') { sfx.noped(); scene.bubble(e.seat, 'His sleeve is empty', false); }
  if (e.t === 'warn') toast('The Magpie is about to snatch a card back. Distract him!');
  if (e.t === 'snatch') { sfx.caught(); scene.hit('#8fe0c8', 12); scene.say('Mine, I believe.'); scene.bubble(e.seat, 'He took it back', false); }
  if (e.t === 'missed') { sfx.fooled(); toast('He was too distracted to snatch anything'); }
  if (e.t === 'power') { sfx.secret(); scene.bubble(e.seat, power(e.s!).name, true); if (e.slot !== undefined) scene.burst(scene.slotX(e.slot), ROW, '#ffc94a', 12); }
  if (e.t === 'buy') { sfx.pull(1); if (e.seat !== n.you) toast(`${name(e.seat)} bought ${power(e.s!).name}`); }
  if (e.t === 'caught') { sfx.caught(); scene.hit('#ff2b45', 22); scene.say(pick(LINES.caught)); scene.bubble(e.seat, `Caught, fined ${e.v}`, false); }
  if (e.t === 'decoy') { sfx.fooled(); scene.bubble(e.seat, 'He grabbed the rubber hand', true); scene.hit('#ffc94a', 8); }
  if (e.t === 'mg') { scene.bubble(e.seat, trick(e.s!).name); if (e.s === 'lights') scene.blackout(); if (e.s === 'alarm') scene.hit('#ff5d6c', 10); }
  if (e.t === 'step') { if (e.seat === n.you) mg.step(!!e.ok); if (e.ok) scene.burst(scene.seatX(e.seat), 470, '#45e0c8', 3, 3); }
  if (e.t === 'trick') { const t = trick(e.s!); if (t.kind === 'distract') { scene.bubble(e.seat, e.ok ? 'He bought it' : 'He is not buying it', e.ok); scene.say(pick(e.ok ? LINES.fooled : LINES.noped)); e.ok ? sfx.fooled() : sfx.noped(); } else { scene.bubble(e.seat, t.name, true); sfx.fooled(); } }
  if (e.t === 'result' && missedN && missedR === n.level * 10 + n.rnd) setTimeout(() => toast(`He got away with ${missedN} cheat${missedN > 1 ? 's' : ''} this round`), 1600);
  if (e.t === 'result') { const k = `${n.level}.${n.rnd}`; verdictK = k; } // the count calls verdict() when it gets there (or when the showdown ends first)
  if (e.t === 'marker') toast('Short of the target. The House takes your marker, half your chips and your calm. Only once.');
  if (e.t === 'pull') { if (e.seat === n.you) sfx.pull(e.v ?? 0); else if ((e.v ?? 0) > 1) toast(`${name(e.seat)} pulled a ${RARITY[e.v!]}`); }
}

// ---- showdown count: sound per beat, the win or loss lands on the verdict ----
let verdictK = '', verdictDone = '';
function verdict(k: string, won: boolean) { if (verdictDone === k || verdictK !== k) return; verdictDone = k; if (won) { sfx.win(); scene.chips(26); scene.hit('#ffc94a', 12); scene.say(pick(LINES.win)); } else { sfx.lose(); scene.hit('#ff5d6c', 6); scene.say(pick(LINES.lose)); } }
let beatK = 0;
scene.onBeat = (b, n) => { if (TEST) beats.push({ kind: b.kind, side: b.side, id: b.id, t: performance.now(), seat: b.seat, win: b.win, m: b.m }); if (b.kind === 'card') sfx.count(beatK++ % 12, b.side); else { beatK = 0; if (b.kind === 'bonus') { if (b.pts) sfx.bonus(); } else if (b.kind === 'mult') { if (b.win === false) sfx.noped(); else sfx.mult(); } else if (b.kind === 'combo') { sfx.bonus(); sfx.mult(); } else { verdictK = `${n.level}.${n.rnd}`; verdict(verdictK, !!n.won); } } };
// ---- hud ----
// settings: quality to the scene, calm motion everywhere, suit colours on canvas and DOM cards
createPrefs($('#topbtns')); let fourWas: boolean | null = null;
onSettings(s => { const calm = isStill(s); setStill(calm); document.body.classList.toggle('still', calm); document.body.classList.toggle('four', s.four); scene.setQuality(s.quality); if (fourWas !== null && fourWas !== s.four) scene.refreshCards(); fourWas = s.four; });
const ui = createHud({ act, tx, toast, names: () => players.map(p => p.name), host: () => host, seat: () => seat, armed: () => scene.armed, setArmed: b => { scene.armed = b; }, count: () => scene.tally });
initTips($('#stage')); initCoach($('#stage'), scene);
let viewT = 0;
let comboK = '';
function hud() { if (v && playing) { ui.update(v); combo(v); } }
/** Hold'em: the crew combo as a badge (its hand and multiplier); pops when it improves. */
function combo(n: View) {
  const b = $('#combo'), on = n.rules === 'holdem' && !!n.combo && ['reveal', 'shuffle', 'live', 'showdown'].includes(n.phase); b.hidden = !on; if (!on) { comboK = ''; return; }
  const k = n.combo!.hand + n.combo!.mult; if (k === comboK) return; const up = comboK !== '' && n.combo!.mult > +(b.dataset.m ?? 1); comboK = k; b.dataset.m = String(n.combo!.mult);
  b.replaceChildren(icon('star'), el('b', '', '×' + n.combo!.mult), el('span', '', n.combo!.hand)); b.classList.toggle('none', n.combo!.mult <= 1);
  if (up) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); sfx.bonus(); }
}
function tickHud() { if (v && playing) ui.tick(v.left - (performance.now() - viewT)); }
const useTrick = (i: number) => ui.useTrick(i);

const table0 = createTable($('#stage'), { act: a => act(a as Action), hold: s => holdStart(s), release: () => holdEnd(false), slotX: i => scene.slotX(i), seatX: i => scene.seatX(i) });
const table = table0; table.onPick = k => { scene.give = k; };
// ---- marks ----
let menuSlot = -1; const mm = $('#marks');
['★', '✕', ...SUITS].forEach((s, i) => { const b = el('button', '', i < 2 ? '' : s); if (i < 2) b.append(icon(i ? 'cross' : 'star')); b.title = i === 0 ? 'Take this' : i === 1 ? 'Avoid this' : SUIT_NAMES[i - 2]; b.setAttribute('aria-label', b.title); b.onclick = () => { if (menuSlot < 0 || !v) return; const had = v.pings.some(p => p.seat === v!.you && p.slot === menuSlot && p.mark === i + 1); act({ t: 'ping', slot: menuSlot, mark: had ? 0 : i + 1 }); sfx.ping(); menu(-1); }; mm.append(b); });
function menu(slot: number) { menuSlot = slot; mm.hidden = slot < 0; if (slot >= 0) { mm.style.left = Math.max(140, Math.min(W - 140, scene.slotX(slot))) + 'px'; mm.style.top = ROW + CH / 2 + 24 + 'px'; } }

// ---- input ----
let down = -1, downT = 0, timer = 0, sent = false, reaching = false;
const at = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return scene.slotAt((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); };
function holdStart(slot: number) {
  if (!v || v.phase !== 'live' || (slot < 0 && slot !== SLEEVE) || (slot >= v.slots.length && slot < BOARD) || down !== -1 || v.mg) return;
  if (scene.armed) { scene.armed = false; if (slot >= 0) act({ t: 'power', id: 'swap', slot }); hud(); return; }
  down = slot; downT = performance.now();
  timer = window.setTimeout(() => { const me = v!.seats[v!.you]; if (me.cuffed) return toast('You are cuffed'); if (!me.lifts && slot !== SLEEVE) return toast('One swap per card turned. Wait for the next one'); menu(-1); sent = true; act({ t: 'reach', slot, give: table.give(v!) }); }, 180);
}
function holdEnd(tap: boolean) { clearTimeout(timer); if (down === -1) return; const slot = down; down = -1; if (sent) { sent = false; act({ t: 'release' }); return; } if (tap && slot >= 0 && slot < BOARD && performance.now() - downT < 260) menu(menuSlot === slot ? -1 : slot); }
let tipT = 0, tipK = '';
cv.addEventListener('pointerleave', () => { clearTimeout(tipT); tipK = ''; hide(); });
cv.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H, t = ui.canvasTip(x, y, i => scene.seatX(i), (a, b) => scene.slotAt(a, b)); if ((t?.[0] ?? '') !== tipK) { clearTimeout(tipT); tipK = t?.[0] ?? ''; hide(); if (t) tipT = window.setTimeout(() => showAt(t[1], t[2], t[0]), 260); }
  scene.hover = at(e); cv.style.cursor = scene.hover !== -1 && v?.phase === 'live' ? 'grab' : ''; });
cv.addEventListener('pointerdown', e => { unlock(); if (v?.phase === 'showdown' && scene.hurry()) return; if (v?.mg && mg.cv.classList.contains('inscene')) { const r = cv.getBoundingClientRect(), q = scene.mgHit((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); mg.tap(q?.u ?? null, q?.v ?? null); return; } if (e.button === 0) { const r = cv.getBoundingClientRect(), k = scene.handAt((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); if (k >= 0 && v && ['reveal', 'shuffle', 'live'].includes(v.phase)) { if (v.rules === 'holdem') table.pick(k, v); else act({ t: 'play', i: k }); sfx.click(); return; } const s = at(e); if (s < 0) { menu(-1); if (scene.armed && s === -1) { scene.armed = false; hud(); } } try { cv.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } holdStart(s); } });
cv.addEventListener('pointerup', () => holdEnd(true)); cv.addEventListener('pointercancel', () => holdEnd(false)); cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => holdEnd(false));
addEventListener('keydown', e => { if (e.repeat || !v || !playing || v.mg || (e.target as HTMLElement).tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toUpperCase(); if (/^[1-9]$/.test(k)) holdStart(+k - 1); const i = 'QWERT'.indexOf(k); if (i >= 0 && v.tricks[i]) useTrick(i); if (k === 'C') act({ t: 'trick', i: -1 }); if (k === 'F') act({ t: 'watch' }); if (k === 'V') act({ t: 'puff' }); if (k === ' ') { e.preventDefault(); if (v.phase === 'showdown') { if (!scene.hurry() && !v.seats[v.you].ready) act({ t: 'ready' }); } else act({ t: 'catch' }); } if (k === 'P') { const me = v.seats[v.you]; act({ t: 'play', i: (me.play + 1) % Math.max(1, me.hand.length) }); } });
addEventListener('keyup', e => { if (/^[1-9]$/.test(e.key) && +e.key - 1 === down) holdEnd(true); });
$('#ready').onclick = () => { sfx.click(); act({ t: 'ready' }); };
Object.assign(window, { lf: { get v() { return v; }, get seat() { return seat; }, get room() { return room; }, act, tx, scene } });
