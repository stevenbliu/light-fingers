// Everything drawn in DOM during a game. Pictures first: words live in popovers (tips.ts).
import type { Action, Score, SeatView, View } from '../engine/types.ts';
import { SAYS, SUITS, SUIT_NAMES, trick } from '../engine/content.ts';
import { POWER_MAX, boss, power } from '../engine/powers.ts';
import { handGlyph, icon, trickIcon } from './icons.ts';
import { book, coach } from './coach.ts';
import { sfx, isMuted, toggleMute } from './audio.ts';
import { renderBar, buzzBadge } from './vicesui.ts';
import type { Tally } from './scene.ts';

export const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
export const el = (tag: string, cls = '', txt = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
const tipped = <T extends HTMLElement>(e: T, key: string, label?: string) => { e.dataset.tip = key; if (label) e.setAttribute('aria-label', label); return e; };
const pic = (name: string, cls = '') => icon(name, cls);
export interface Ctx { act(a: Action): void; tx(o: object): void; toast(s: string): void; names(): string[]; host(): number; seat(): number; armed(): boolean; setArmed(b: boolean): void; count?(): Tally | null }
/** Phases added elsewhere (the bar) draw themselves here: return true when handled. */
export const extraModals: Record<string, (m: HTMLElement, v: View, ctx: Ctx) => void> = { bar: (m, v, ctx) => renderBar(m, v, ctx.act) };

export function createHud(ctx: Ctx) {
  let v: View | null = null, sig = '', lastScore = -1, lastChips = -1, cranked = false, popped = false, lastSec = -1, totalsT = 0, lastPhase = '';
  $('#help').append(pic('help')); tipped($('#help'), 'c:help', 'Help'); tipped($('#mute'), 'c:sound', 'Sound');
  $('#stake').prepend(pic('chips')); $('#heat').prepend(pic('heat')); $('#markerp').append(pic('lock'));
  const paintMute = () => $('#mute').replaceChildren(pic(isMuted() ? 'mute' : 'sound')); paintMute(); $('#mute').onclick = () => { toggleMute(); paintMute(); };
  const help = () => { const b = document.querySelector('#book'); if (b) return b.remove(); $('#stage').append(book(() => document.querySelector('#book')?.remove())); }; $('#help').onclick = help; const lh = document.querySelector<HTMLElement>('#lobbyhelp'); if (lh) lh.onclick = help;
  SAYS.forEach((s, i) => { const b = tipped(el('button', 'ib'), 'call:' + i, s); b.append(pic(['cover', 'wait', 'go', 'lost', 'palm', 'fake'][i])); b.onclick = () => ctx.tx({ t: 'say', i }); $('#says').append(b); });
  const ring = $('#ringfill') as unknown as SVGCircleElement;
  const dots = (n: number, at: number, cls: (i: number) => string) => { const d = el('span', 'dots'); for (let i = 0; i < n; i++) d.append(el('i', (i < at ? 'past ' : i === at ? 'now ' : '') + cls(i))); return d; };
  function float(host: HTMLElement, n: number) { if (!n) return; const f = el('span', 'fl ' + (n > 0 ? 'good' : 'bad'), (n > 0 ? '+' : '') + n); host.append(f); setTimeout(() => f.remove(), 1600); }
  const who = (i: number) => i === v!.you ? 'You' : ctx.names()[i] ?? '';

  function update(n: View) {
    v = n; const me = n.seats[n.you], B = boss(n.boss), live = n.phase === 'live';
    if (n.phase !== lastPhase) { lastPhase = n.phase; totalsT = performance.now(); }
    // corner dials
    ring.style.strokeDashoffset = String(264 * (1 - Math.max(0, Math.min(1, n.score / n.target)))); $('#bank').textContent = String(n.score); $('#goal').textContent = String(n.target);
    if (lastScore >= 0 && n.score !== lastScore && n.phase === 'showdown') float($('#dial'), n.score - lastScore); lastScore = n.score;
    $('#stake b').textContent = String(n.chips); if (lastChips >= 0 && n.chips !== lastChips) float($('#stake'), n.chips - lastChips); lastChips = n.chips;
    $('#heat b').textContent = String(n.heat); $('#heatbar').style.width = Math.min(100, n.heat * 4) + '%'; $('#heat').style.setProperty('--h', String(Math.min(1, n.heat / 25)));
    $('#level').replaceChildren(dots(n.levels, n.level, i => i % 2 ? 'boss' : '')); $('#round').replaceChildren(dots(n.rounds, n.rnd, () => 'sq')); $('#markerp').hidden = !n.marker;
    const bb = $('#boss'); bb.hidden = !B; if (B && bb.dataset.tip !== 'boss:' + B.id) { tipped(bb, 'boss:' + B.id, B.name); bb.style.color = B.ink; bb.replaceChildren(pic(B.id)); }
    // what his eyes are doing
    const st = $('#status'), g = n.gaze; st.hidden = !live; if (live) { const k = g.kind === 'look' ? 'bad' : g.kind === 'moving' ? '' : 'good', key = g.kind + g.to; st.className = 'pill ' + k; if (st.dataset.k !== key) { st.dataset.k = key; st.replaceChildren(pic(g.kind === 'look' ? 'eye' : 'eyeoff')); if (g.kind !== 'moving') { if (g.to < 0) st.append(pic('cards')); else st.append(el('span', 'dot s' + g.to)); } st.setAttribute('aria-label', g.kind === 'look' ? `He is watching ${g.to < 0 ? 'the cards' : who(g.to)}` : g.kind === 'moving' ? 'His eyes are moving' : `He is looking away, at ${who(g.to)}`); } }
    totals(n); vices(n, me);
    coach(n);
    const s = JSON.stringify([n.phase, n.tricks, Math.ceil(n.cough.cd / 1000), n.cough.ms, me.ready, me.vote, me.opened, me.pull, n.seats.map(x => [x.vote, x.ready, x.pull]), !!me.reach, !!me.mg, me.cuffed, me.lifts, n.chips, n.menu, n.seats.map(x => x.vice), me.used, n.score, n.offers, n.spent, n.level, ctx.armed(), n.seats.map(x => x.powers), ctx.host(), ctx.names().length, (n as any).sig ?? '']);
    if (s === sig) return; sig = s; tray(me); modal(me); powers(me);
  }
  // ---- vices: buzz badge, sway, blur, smoke ----
  let buzzK = '';
  function vices(n: View, me: SeatView) {
    const k = String(me.buzz >= 2 ? me.buzz : 0); if (k !== buzzK) { buzzK = k; const b = buzzBadge(n); $('#buzz').replaceChildren(...(b ? [b] : [])); }
    const cv = $('#cv'), round = ['reveal', 'shuffle', 'live', 'showdown'].includes(n.phase);
    cv.classList.toggle('tipsy', round && me.buzz >= 2 && me.buzz < 4); cv.classList.toggle('hammered', round && me.buzz >= 4); cv.classList.toggle('blur', n.phase === 'shuffle' && me.vice === 'whiskey');
    const sm = $('#smoke'); sm.style.opacity = String(Math.min(1, n.smoke / 1200)); sm.hidden = !n.smoke;
  }
  // ---- who is ahead: a tug of war ----
  /** stage: 0 nothing yet, 1 card points, 2 hand bonus in, 3 multiplier in. base: the points counted so far. */
  function parts(box: HTMLElement, s: Score | null, stage = 3, base = s?.base ?? 0) {
    box.replaceChildren(); if (!s || !stage) { box.append(el('span', 'q', '?')); return; }
    box.append(el('span', 'num', String(Math.min(base, s.base)))); if (s.bonus && stage >= 2) { const b = tipped(el('span', 'plus' + (stage === 2 ? ' pop' : '')), 'c:poker', s.hand); b.append(handGlyph(s.hand), el('span', '', '+' + s.bonus)); box.append(b); } if (s.mult !== 1 && stage >= 3) box.append(tipped(el('span', 'times pop' + (s.mult < 1 ? ' bad' : ''), 'x' + s.mult), s.mult < 1 ? 'c:curse' : 'c:gilt'));
  }
  /** Hold'em crew side: one glyph per player's hand (bright if it beat him), then the crew combo. Shown once the count is done. */
  function holdemParts(box: HTMLElement, n: View, stage: number) {
    box.replaceChildren(); if (!stage) { box.append(el('span', 'q', '...')); return; }
    n.hands!.forEach(h => { const win = !!n.house && h.str > n.house.str, b = tipped(el('span', 'plus' + (win ? '' : ' lost')), 'c:poker', h.hand); b.append(handGlyph(h.hand)); box.append(b); });
    if (n.combo && n.combo.mult > 1) box.append(tipped(el('span', 'times pop', 'x' + n.combo.mult), 'c:combo', n.combo.hand));
  }
  function totals(n: View) {
    const on = n.phase === 'reveal' || n.phase === 'showdown'; $('#totals').hidden = !on; if (!on) return;
    const tl = n.phase === 'showdown' ? ctx.count?.() ?? null : null, shown = (s: Score | null, v: number, st: number) => !s ? null : !tl ? s.total : st ? v : null;
    const h = shown(n.house, tl?.house ?? 0, tl?.hs ?? 0), c = shown(n.crew, tl?.crew ?? 0, tl?.cs ?? 0) ?? 0; $('#htot').textContent = h === null ? '?' : String(h); $('#ctot').textContent = String(c);
    const key = JSON.stringify([n.phase, n.house, n.crew, tl && [tl.cs, tl.hs, tl.done, tl.cs === 1 && tl.crew, tl.hs === 1 && tl.house]]); const t = $('#totals'); if (t.dataset.k !== key) { t.dataset.k = key; parts($('#hsum'), n.house, tl ? tl.hs : 3, tl ? tl.house : undefined); if (n.rules === 'holdem' && n.hands) holdemParts($('#csum'), n, tl ? (tl.done ? 3 : 0) : 3); else parts($('#csum'), n.crew, tl ? tl.cs : 3, tl ? tl.crew : undefined); }
    const wait = tl ? !tl.done : n.phase === 'showdown' && performance.now() - totalsT < 700, f = h === null ? 0.36 : c / Math.max(1, c + h); $('#tugc').style.width = (n.phase === 'showdown' && wait ? 50 : f * 100) + '%'; $('#tug').className = h === null || wait ? 'unk' : n.phase === 'showdown' ? (n.won ? 'won' : '') : c > h ? 'won' : '';
    const r = $('#gap'); r.hidden = n.phase !== 'showdown' || (tl ? !tl.done : performance.now() - totalsT < 900); if (!r.hidden && r.dataset.k !== n.points + '/' + n.earned) { r.dataset.k = n.points + '/' + n.earned; const a = el('span', n.points < 0 ? 'bad' : 'good'), b = el('span', n.earned < 0 ? 'bad' : 'good'); a.append(pic('target'), document.createTextNode((n.points > 0 ? '+' : '') + n.points)); b.append(pic('chips'), document.createTextNode((n.earned > 0 ? '+' : '') + n.earned)); r.replaceChildren(pic(n.won ? 'crown' : 'cross', n.won ? 'good big' : 'bad big'), a, b); }
  }
  // ---- tricks ----
  const secs = (ms: number) => { const d = el('span', 'secs'); for (let i = 0; i < Math.max(1, Math.round(ms / 1000)); i++) d.append(el('i')); return d; };
  function trickCard(id: string, ms: number, key: string, off: boolean) { const d = trick(id), b = tipped(el('button', `trick r${d.rarity}` + (off ? ' off' : '')), 'trick:' + id, d.name); b.append(pic(trickIcon(id), 'main')); if (d.mg) { const f = el('span', 'foot'); f.append(pic(d.mg, 'mini'), secs(ms)); b.append(f); } b.append(el('kbd', '', key)); return b; }
  function useTrick(i: number) { if (!v || !v.tricks[i]) return; const d = trick(v.tricks[i].id); if (d.kind === 'peek' && !v.pings.some(p => p.seat === v!.you)) return ctx.toast('Mark a card first'); ctx.act({ t: 'trick', i }); }
  function tray(me: SeatView) {
    const n = v!, t = $('#tray'), live = n.phase === 'live'; t.replaceChildren(); t.hidden = !!me.mg || !['live', 'shuffle', 'reveal'].includes(n.phase);
    n.tricks.forEach((x, i) => { const b = trickCard(x.id, x.ms, 'QWERT'[i], !live); b.onclick = () => useTrick(i); t.append(b); });
    const c = trickCard('cough', n.cough.ms, 'C', !live || n.cough.cd > 0 || n.boss === 'bouncer'); if (n.cough.cd > 0) c.append(el('span', 'cd', String(Math.ceil(n.cough.cd / 1000)))); c.onclick = () => ctx.act({ t: 'trick', i: -1 }); t.append(c);
    if (me.vice === 'cigar' && !me.used && live) { const p = tipped(el('button', 'trick r0'), 'vice:cigar', 'Puff'); p.append(pic('heat', 'main'), el('kbd', '', 'V')); p.onclick = () => ctx.act({ t: 'puff' }); t.append(p); }
    const r = $('#ready'); r.hidden = !!me.mg || !(live || n.phase === 'showdown'); r.className = me.ready ? 'sel' : ''; r.replaceChildren(pic(live ? 'check' : 'go')); for (let i = 0; i < n.seats.length; i++) r.append(el('span', 'dot s' + i + (n.seats[i].ready ? '' : ' no'))); tipped(r, 'c:done', live ? 'Done' : 'Continue'); $('#says').hidden = !(live || n.phase === 'shuffle');
  }
  function powers(me: SeatView) {
    const n = v!, p = $('#powers'); p.replaceChildren(); p.hidden = !['live', 'shuffle', 'reveal', 'showdown'].includes(n.phase) || !!me.mg;
    me.powers.forEach(id => { const d = power(id), off = me.off === id, spent = n.spent.includes(id) && !!d.use, can = !!d.use && id !== 'pick' && n.phase === 'live' && !off && !spent; const b = tipped(el('button', 'pw ' + d.kind + (off ? ' offp' : spent ? ' dim' : can ? ' can' : '') + (id === 'swap' && ctx.armed() ? ' sel' : '')), 'power:' + id, d.name); b.append(pic(id)); b.onclick = () => { if (!can) return; if (id === 'swap') { ctx.setArmed(!ctx.armed()); update(n); } else ctx.act({ t: 'power', id }); }; p.append(b); });
  }
  // ---- panels ----
  const crewDots = (ok: (s: SeatView) => boolean) => { const d = el('span', 'crewdots'); v!.seats.forEach((s, i) => d.append(el('span', 'dot s' + i + (ok(s) ? '' : ' no')))); return d; };
  function goBtn(ic: string, label: string, me: SeatView) { const b = el('button', 'primary go' + (me.ready ? ' sel' : '')); b.append(pic(ic)); b.setAttribute('aria-label', label); b.append(crewDots(s => s.ready)); b.onclick = () => ctx.act({ t: 'ready' }); return b; }
  function shop(m: HTMLElement, me: SeatView) {
    const n = v!, top = el('div', 'purse'); top.append(pic('chips'), el('b', '', String(n.chips))); m.append(top); const row = el('div', 'row offers');
    n.offers.forEach((id, i) => { const d = power(id), no = d.cost > n.chips || me.powers.length >= POWER_MAX || me.ready, b = tipped(el('button', 'offer ' + d.kind + (no ? ' dim' : '')), 'power:' + id, `${d.name}, ${d.cost} chips. ${d.text}`); const c = el('span', 'cost'); c.append(pic('chips'), document.createTextNode(String(d.cost))); b.append(pic(id, 'main'), el('b', '', d.name), c); b.onclick = () => { if (me.ready) return; if (me.powers.length >= POWER_MAX) return ctx.toast('Six at most'); if (d.cost > n.chips) return ctx.toast('Not enough chips'); ctx.act({ t: 'buy', i }); }; row.append(b); });
    const r = tipped(el('button', 'offer again' + (n.chips < n.rerollCost || me.ready ? ' dim' : '')), 'c:reroll', 'New shelf'); const rc = el('span', 'cost'); rc.append(pic('chips'), document.createTextNode(String(n.rerollCost))); r.append(pic('reload', 'main'), rc); r.onclick = () => ctx.act({ t: 'reroll' }); row.append(r); m.append(row);
    const own = el('div', 'owns'); n.seats.forEach((x, i) => { const l = el('div', 'own'); l.append(el('b', 's' + i, who(i))); for (let k = 0; k < POWER_MAX; k++) { const id = x.powers[k], s = el('span', 'slot ' + (id ? power(id).kind : 'none')); if (id) { s.append(pic(id)); tipped(s, 'power:' + id); s.tabIndex = 0; } l.append(s); } own.append(l); }); m.append(own, goBtn('check', 'Done shopping', me));
  }
  function modal(me: SeatView) {
    const n = v!, m = $('#modal'), kind = n.phase as string, mine = ['intro', 'shop', 'stake', 'capsule', 'won', 'lost'].includes(kind); m.hidden = !mine && !extraModals[kind]; m.className = 'panel m-' + kind; m.replaceChildren(); if (m.hidden) return;
    if (extraModals[kind]) return extraModals[kind](m, n, ctx);
    if (kind === 'intro') {
      const B = boss(n.boss), f = el('div', 'face'); if (B) { f.style.color = B.ink; tipped(f, 'boss:' + B.id); } f.append(pic(B ? B.id : 'croupier')); const t = el('div', 'goal'); t.append(pic('target'), el('b', '', String(n.target))); m.append(f, el('h2', '', B ? B.name : 'The Croupier')); if (B) m.append(el('p', '', B.text)); m.append(t, goBtn('go', 'Sit down', me));
    }
    if (kind === 'shop') shop(m, me);
    if (kind === 'stake') {
      cranked = popped = false; const need = el('div', 'goal'); need.append(pic('target'), el('b', '', String(Math.max(0, n.target - n.score)))); m.append(need); const row = el('div', 'row');
      ['Careful', 'Bold', 'All in'].forEach((s, i) => { const b = tipped(el('button', 'big' + (me.vote === i ? ' sel' : '')), 'c:bet' + i, s); const pile = el('span', 'pile'); for (let k = 0; k <= i * 2; k++) pile.append(el('i')); const risk = el('span', 'risk'); risk.append(pic('target', 'mini')); const bar = el('span', 'lossbar'), f = el('i'); f.style.width = i * 50 + '%'; bar.append(f); risk.append(bar); const vd = el('span', 'crewdots'); n.seats.forEach((x, k) => { if (x.vote === i) vd.append(el('span', 'dot s' + k)); }); b.append(pile, el('b', '', 'x' + [1, 1.5, 2][i]), risk, vd); b.onclick = () => { sfx.click(); ctx.act({ t: 'stake', i }); }; row.append(b); }); m.append(row);
    }
    if (kind === 'capsule') {
      if (!me.opened) { const cap = el('button', 'capsule' + (cranked ? ' crank' : '')); cap.append(el('span', 'top'), el('span', 'bot')); cap.setAttribute('aria-label', 'Turn the crank'); const a = el('span', 'nudge'); a.append(pic('reload')); m.append(cap, a); cap.onclick = () => { if (cranked) return; cranked = true; sfx.crank(); cap.classList.add('crank'); a.remove(); setTimeout(() => ctx.act({ t: 'open' }), 900); }; }
      else { const d = trick(me.pull!), k = tipped(el('div', `pull r${d.rarity}` + (popped ? ' still' : '')), 'trick:' + d.id); popped = true; k.tabIndex = 0; k.append(pic(trickIcon(d.id), 'main'), el('b', '', d.name)); if (d.mg) { const f = el('span', 'foot'); f.append(pic(d.mg, 'mini'), secs(d.ms)); k.append(f); } m.append(k, goBtn('go', 'Next round', me)); }
      const c = el('div', 'pulls'); n.seats.forEach((x, i) => { const s = el('span', 'slot ' + (x.pull ? 'r' + trick(x.pull).rarity : 'none')); if (x.pull) { s.append(pic(trickIcon(x.pull))); tipped(s, 'trick:' + x.pull); s.tabIndex = 0; } s.append(el('span', 'dot s' + i)); c.append(s); }); const o = tipped(el('button', 'ib'), 'c:odds', 'Odds'); o.append(pic('info')); c.append(o); m.append(c);
    }
    if (kind === 'won' || kind === 'lost') { const f = el('div', 'face ' + (kind === 'won' ? 'good' : 'bad')); f.append(pic(kind === 'won' ? 'crown' : 'cuffs')); m.append(f, el('h2', '', kind === 'won' ? 'You walked out' : 'The House keeps you')); const t = el('div', 'goal'); t.append(pic('target'), el('b', '', `${n.score} / ${n.target}`)); const lv = el('div'); lv.append(dots(n.levels, kind === 'won' ? n.levels : n.level, i => i % 2 ? 'boss' : '')); m.append(lv, t); if (ctx.seat() === ctx.host()) { const b = el('button', 'primary go'); b.append(pic('reload')); b.setAttribute('aria-label', 'Deal again'); b.onclick = () => ctx.tx({ t: 'again' }); m.append(b); } else m.append(crewDots(() => false)); }
  }
  function tick(left: number) { if (!v) return; if (v.phase === 'showdown') totals(v); const f = v.total ? Math.max(0, left / v.total) : 0; $('#timer').style.width = f * 100 + '%'; $('#timer').className = v.phase === 'live' && left < 6000 ? 'hurry' : ''; const s = Math.ceil(left / 1000); if (s !== lastSec) { lastSec = s; if (v.phase === 'live' && s <= 5 && s > 0) sfx.tick(); } }
  /** What the mouse is over on the canvas, as a popover key. */
  function canvasTip(x: number, y: number, seatX: (i: number) => number, slotAt: (x: number, y: number) => number): [string, number, number] | null {
    const n = v; if (!n || !$('#modal').hidden) return null;
    for (let i = 0; i < n.seats.length; i++) { const sx = seatX(i), s = n.seats[i]; if (Math.abs(x - sx) > 122 || y < 464 || y > 582) continue; if (y < 496 && x > sx + 108 - s.suits.length * 27 - 8) return [s.lifts ? 'c:suits' : 'c:lifted', x, y]; if (y < 496 && s.powers.length && x > sx + 10) return ['c:powers', x, y]; if (y > 558 && x > sx + 10 && s.suspicion >= 0.5) return ['c:suspicion', x, y]; if (s.cuffed && y > 558) return ['c:cuffed', x, y]; const k = Math.floor((x - sx + 110) / 46), cd = [...s.hand, ...s.stolen][k]; if (cd?.fx && y > 498) return ['c:' + cd.fx, x, y]; return null; }
    const q = slotAt(x, y); if (q >= 0 && (n.phase === 'reveal' || n.phase === 'showdown')) { const s = n.slots[q]; if (s.covered || s.only) return ['c:hidden', x, 240]; if (s.face?.fx) return ['c:' + s.face.fx, x, 240]; }
    if (Math.abs(x - 640) < 110 && y < 165) return [n.boss ? 'boss:' + n.boss : 'c:gaze', x, 150];
    return null;
  }
  return { update, tick, useTrick, canvasTip, reset() { sig = ''; lastScore = lastChips = -1; } };
}
export { SUITS, SUIT_NAMES };
