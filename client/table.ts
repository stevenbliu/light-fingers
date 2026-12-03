// The poker half of the table, in DOM until the 3D scene draws it: the board, your two cards (which one you play),
// Watch and Catch, and a stand-in for his cheating tells.
import type { Card, View } from '../engine/types.ts';
import { BOARD } from '../engine/powers.ts';
import { SUITS, rankName } from '../engine/content.ts';
import { icon } from './icons.ts';
import { ROW } from './scene.ts';
export interface TableCtx { act(a: { t: string; [k: string]: unknown }): void; hold(slot: number): void; release(): void; slotX(i: number): number; seatX(i: number): number }
const mk = (tag: string, cls = '', txt = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
export function face(c: Card | null, cls = '') {
  const d = mk('div', 'pc ' + cls + (c ? (c.s === 1 || c.s === 2 ? ' red' : '') + ' s' + c.s + (c.fx ? ' fx-' + c.fx : '') : ' back'));
  if (c) { d.append(mk('b', '', rankName(c.r)), mk('i', '', SUITS[c.s])); if (c.fx) d.dataset.tip = 'c:' + c.fx; }
  return d;
}
export function createTable(stage: HTMLElement, ctx: TableCtx) {
  const board = mk('div'), mine = mk('div'), tell = mk('div'); board.id = 'board'; mine.id = 'mine'; tell.id = 'tell';
  board.hidden = mine.hidden = tell.hidden = true; stage.append(board, mine, tell);
  const watch = mk('button', 'ctl') as HTMLButtonElement, call = mk('button', 'ctl catch') as HTMLButtonElement, cards = mk('div', 'cards');
  watch.append(icon('eye'), mk('kbd', '', 'F')); watch.dataset.tip = 'c:watch'; watch.setAttribute('aria-label', 'Watch his hands');
  call.append(icon('cuffs'), mk('kbd', '', 'Space')); call.dataset.tip = 'c:catch'; call.setAttribute('aria-label', 'Catch him cheating');
  watch.onclick = () => ctx.act({ t: 'watch' }); call.onclick = () => ctx.act({ t: 'catch' });
  mine.append(cards, watch, call);
  let sig = '', tellN = -1, hisK = '', give = -1, handK = '', onPick: ((k: number) => void) | null = null;
  /** Hold'em: the card you give in a swap: your pick, else your lowest (as the engine would). */
  const giveOf = (v: View) => { const h = v.seats[v.you].hand; if (give >= 0 && give < h.length) return give; let k = 0; h.forEach((c, j) => { if (c.r + (c.up ?? 0) < h[k].r + (h[k].up ?? 0)) k = j; }); return k; }; const marks = mk('div'); marks.id = 'hismarks'; stage.append(marks);
  function update(v: View) {
    const me = v.seats[v.you], round = ['reveal', 'shuffle', 'live', 'showdown'].includes(v.phase), live = v.phase === 'live';
    board.hidden = true; // the scene draws the board now
    // whose cards are whose, in the reveal (stand-in until the scene lights them)
    const hk = '';
    if (hk !== hisK) { hisK = hk; marks.replaceChildren(...(hk ? v.slots.map((x, i) => { const d = mk('span', x.his ? 'his' : 'dec'); d.append(icon(x.his ? 'croupier' : 'cross')); d.style.left = ctx.slotX(i) + 'px'; d.dataset.tip = x.his ? 'c:house' : 'c:decoy'; return d; }) : [])); } mine.hidden = !round || !me.hand.length || !!me.mg;
    board.classList.toggle('high', v.phase === 'showdown');
    const used = new Set([...(v.crew?.used ?? []), ...(v.phase === 'showdown' ? v.house?.used ?? [] : [])]);
    const ids = me.hand.map(c => c.id).join(); if (ids !== handK) { handK = ids; give = -1; } // a new hand: back to the default
    const s = JSON.stringify([v.phase, v.board, me.hand, me.play, give, me.watch, me.lifts, v.crew?.used, v.house?.used, live]);
    if (s !== sig) {
      sig = s;
      board.replaceChildren(...v.board.map((c, i) => { const d = face(c, used.has(c?.id ?? -1) ? 'used' : ''); if (c && live) { d.classList.add('grab'); d.onpointerdown = e => { e.preventDefault(); ctx.hold(BOARD + i); }; d.onpointerup = d.onpointerleave = () => ctx.release(); } if (!c) d.dataset.tip = 'c:board'; return d; }));
      board.dataset.tip = 'c:board';
      if (v.rules === 'holdem') { // both cards count; tap the one he gets when you swap
        const g = giveOf(v); cards.replaceChildren(...me.hand.map((c, i) => { const d = face(c, (i === g ? 'give' : 'keep') + (used.has(c.id) ? ' used' : '')); if (i === g) { d.dataset.tip = 'c:give'; d.append(icon('reload', 'mini tag')); } d.onclick = () => { give = i; sig = ''; update(v); onPick?.(i); }; return d; }));
      } else cards.replaceChildren(...me.hand.map((c, i) => { const d = face(c, (i === me.play ? 'play' : 'spare') + (used.has(c.id) ? ' used' : '')); d.dataset.tip = i === me.play ? 'c:play' : 'c:spare'; d.append(icon(i === me.play ? 'go' : 'reload', 'mini tag')); d.onclick = () => ctx.act({ t: 'play', i }); return d; }));
      watch.classList.toggle('sel', me.watch); watch.disabled = call.disabled = !live;
    }
    // his tell (stand-in until the scene acts it out): where his hand goes
    const t = null as View['tell']; tell.hidden = true; // the croupier's hands act tells out now
    if (t && t.n !== tellN) {
      tellN = t.n; tell.className = 'k-' + t.kind;
      const x = t.kind === 'cuff' ? ctx.slotX(t.at) : t.kind === 'muck' ? ctx.seatX(t.at) : t.kind === 'board' ? 640 + (t.at - 2) * 66 : 640, y = t.kind === 'cuff' ? ROW - 40 : t.kind === 'muck' ? 470 : t.kind === 'board' ? 400 : 118;
      tell.style.left = x + 'px'; tell.style.top = y + 'px'; tell.style.setProperty('--ms', t.ms + 'ms'); tell.replaceChildren(icon(t.kind === 'itch' ? 'hand' : 'palm'));
      tell.style.animation = 'none'; void tell.offsetWidth; tell.style.animation = '';
    }
  }
  return { update, give: (v: View) => v.rules === 'holdem' ? giveOf(v) : undefined, pick: (k: number, v: View) => { give = k; sig = ''; update(v); onPick?.(giveOf(v)); }, set onPick(f: ((k: number) => void) | null) { onPick = f; }, giveOf };
}
