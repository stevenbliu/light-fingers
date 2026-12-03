// Bar menu for the 'bar' phase and a buzz badge. main.ts (other session) calls these; text lives in popovers via data-tip.
import type { Action, View } from '../engine/types.ts';
import { vice, TIPSY, HAMMERED } from '../engine/vices.ts';
import { icon, has } from './icons.ts';
const mk = (tag: string, cls = '', txt = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
const ico = (id: string) => has(id) ? icon(id) : mk('b', '', vice(id).name);
export function renderBar(m: HTMLElement, v: View, act: (a: Action) => void) {
  const me = v.seats[v.you], row = mk('div', 'row offers');
  m.append(mk('h2', '', `Bar · ${v.chips}`));
  for (const id of v.menu) { const d = vice(id), b = mk('button', 'offer vice' + (d.cost > v.chips || me.vice || me.ready ? ' dim' : '')); b.dataset.tip = 'vice:' + id; b.append(ico(id), mk('i', '', String(d.cost))); b.onclick = () => { if (!me.vice && !me.ready && d.cost <= v.chips) act({ t: 'order', id }); }; row.append(b); }
  const go = mk('button', 'primary', me.ready ? '…' : '✓'); go.onclick = () => act({ t: 'ready' }); m.append(row, go);
  const who = mk('p', 'own'); v.seats.forEach((s, i) => { if (s.vice) { const t = mk('span', 's' + i); t.dataset.tip = 'vice:' + s.vice; t.append(ico(s.vice)); who.append(t); } }); m.append(who);
}
/** null when sober. */
export function buzzBadge(v: View): HTMLElement | null {
  const b = v.seats[v.you].buzz; if (b < TIPSY) return null;
  const e = mk('span', 'buzz' + (b >= HAMMERED ? ' hammered' : ''), b >= HAMMERED ? '🥴' : '🍸'); e.dataset.tip = b >= HAMMERED ? 'buzz:hammered' : 'buzz:tipsy'; return e;
}
