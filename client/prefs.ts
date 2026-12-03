// The settings button (top right) and its panel: picture quality, motion, suit colours.
import { icon } from './icons.ts';
import { settings, setSetting, type Settings } from './settings.ts';
import { SUITS } from '../engine/content.ts';

const mk = (tag: string, cls = '', txt = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; return e; };
type Opt<K extends keyof Settings> = [Settings[K], string, string]; // value, label, tooltip

export function createPrefs(bar: HTMLElement) {
  const btn = mk('button') as HTMLButtonElement; btn.id = 'gear'; btn.append(icon('gear')); btn.setAttribute('aria-label', 'Settings'); btn.dataset.tip = 'c:settings';
  bar.prepend(btn);
  const panel = mk('div'); panel.id = 'prefs'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Settings');
  document.querySelector('#stage')!.append(panel);
  function row<K extends keyof Settings>(k: K, ic: string, name: string, opts: Opt<K>[]) {
    const r = mk('div', 'prow'), seg = mk('div', 'seg'); r.append(icon(ic), mk('b', '', name), seg);
    const paint = () => seg.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('sel', opts[i][0] === settings[k]); b.setAttribute('aria-pressed', String(opts[i][0] === settings[k])); });
    for (const [val, label, tip] of opts) { const b = mk('button', '', label) as HTMLButtonElement; b.title = tip; b.onclick = () => { setSetting(k, val); paint(); }; seg.append(b); }
    paint(); return r;
  }
  const suits = (four: boolean) => { const s = mk('span', 'suits' + (four ? ' four' : '')); SUITS.forEach((g, i) => s.append(mk('i', 's' + i, g))); return s; };
  const suitRow = row('four', 'cards', 'Suits', [[false, '', 'Two colours: red and black'], [true, '', 'Four colours: every suit its own']]);
  suitRow.querySelectorAll('.seg button').forEach((b, i) => b.append(suits(i === 1)));
  panel.append(
    row('quality', 'star', 'Picture', [['auto', 'Auto', 'Starts high, steps down if frames run slow'], ['high', 'High', 'Glow, shadows, full resolution'], ['medium', 'Medium', 'No glow'], ['low', 'Low', 'No glow or shadows, lower resolution']]),
    row('motion', 'quick', 'Motion', [['system', 'System', 'Follow the computer setting'], ['reduce', 'Calm', 'No shaking, sway or flying chips'], ['full', 'Full', 'Everything moves']]),
    suitRow,
  );
  const close = () => { panel.hidden = true; btn.classList.remove('sel'); };
  btn.onclick = e => { e.stopPropagation(); panel.hidden = !panel.hidden; btn.classList.toggle('sel', !panel.hidden); };
  addEventListener('pointerdown', e => { if (!panel.hidden && !panel.contains(e.target as Node) && e.target !== btn && !btn.contains(e.target as Node)) close(); });
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}
