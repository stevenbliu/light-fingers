// First-time hints: one picture and a few words at the moment they matter, each shown until done once. Plus the help book.
import type { View } from '../engine/types.ts';
import { BOSSES, POWERS } from '../engine/powers.ts';
import { TRICKS } from '../engine/content.ts';
import { icon, trickIcon } from './icons.ts';
import { CONCEPTS, card, lookup } from './tips.ts';
interface Step { id: string; when(v: View): boolean; done(v: View): boolean; x(v: View): number; y: number; words: string; art: string; min?: number }
type At = { seatX(i: number): number; slotX(i: number): number };
let at: At, node: HTMLElement, cur: Step | null = null, since = 0;
const KEY = 'lf-hints', load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? '[]'); } catch { return []; } }; let seen = new Set(load());
const me = (v: View) => v.seats[v.you];
const STEPS: Step[] = [
  { id: 'his', when: v => v.phase === 'reveal', done: v => v.phase !== 'reveal', x: () => 640, y: 420, words: 'The bright cards are his. The dim ones are decoys', art: 'shuffle', min: 3500 },
  { id: 'hidden', when: v => v.phase === 'reveal' && v.slots.some(s => s.only), done: v => v.phase !== 'reveal', x: v => at.slotX(v.slots.findIndex(s => s.only)), y: 400, words: 'Only you can see this one. Tell them!', art: 'palm', min: 3000 },
  { id: 'track', when: v => v.phase === 'shuffle', done: v => v.phase !== 'shuffle', x: () => 640, y: 420, words: 'Follow his cards', art: 'shuffle', min: 2500 },
  { id: 'palm', when: v => v.phase === 'shuffle' && v.swap?.kind === 'palm', done: v => v.phase !== 'shuffle', x: v => at.slotX(v.swap?.a ?? 0), y: 430, words: 'Now it is a bad card. Warn the crew', art: 'palm', min: 2500 },
  { id: 'look', when: v => v.phase === 'live' && v.gaze.kind === 'look', done: v => v.phase !== 'live' || v.gaze.kind === 'away', x: () => 640, y: 250, words: 'Red eyes: hands off', art: 'eye', min: 2500 },
  { id: 'board', when: v => v.phase === 'live' && v.stage === 0, done: v => v.phase !== 'live' || v.stage > 0, x: () => 640, y: 480, words: 'The board: you both use these', art: 'tap', min: 3000 },
  { id: 'give', when: v => v.rules === 'holdem' && v.phase === 'live' && v.stage === 0 && v.left < 13000, done: v => v.phase !== 'live', x: () => 1000, y: 560, words: 'Both your cards count. The gold one is what he gets if you swap', art: 'tap', min: 3500 },
  { id: 'combo', when: v => v.rules === 'holdem' && v.phase === 'live' && (v.combo?.mult ?? 1) > 1, done: v => v.phase !== 'live', x: () => 640, y: 250, words: 'Crew combo: your cards together multiply every win', art: 'tug', min: 3500 },
  { id: 'play', when: v => v.rules !== 'holdem' && v.phase === 'live' && v.left < 13000, done: v => v.phase !== 'live', x: () => 1000, y: 560, words: 'Tap a card to play it. The other is your spare', art: 'tap', min: 3500 },
  { id: 'tell', when: v => v.phase === 'live' && !!v.tell && v.tell.kind !== 'itch', done: v => !v.tell, x: () => 640, y: 250, words: 'He is cheating! Space to catch him', art: 'eye' },
  { id: 'watch', when: v => v.phase === 'live' && v.stage === 1 && !v.seats.some(s => s.watch), done: v => v.phase !== 'live' || v.seats.some(s => s.watch), x: () => 1000, y: 560, words: 'Someone should watch his hands (F)', art: 'eye', min: 3500 },
  { id: 'trick', when: v => v.phase === 'live' && v.left < 31500 && !me(v).mg, done: v => v.phase !== 'live' || !!me(v).mg, x: () => 190, y: 590, words: 'Play a trick to pull his eyes to you', art: 'tap' },
  { id: 'away', when: v => v.phase === 'live' && v.gaze.kind === 'away' && me(v).lifts > 0 && !me(v).cuffed, done: v => v.phase !== 'live' || !!me(v).reach, x: () => 640, y: 420, words: 'He is distracted. Hold one of his cards to swap', art: 'holdcard' },
  { id: 'mark', when: v => v.phase === 'live' && v.left < 27000 && !me(v).mg, done: v => v.phase !== 'live' || v.pings.some(p => p.seat === v.you), x: () => 640, y: 420, words: 'Tap a card to mark it for the crew', art: 'mark', min: 2500 },
  { id: 'seen', when: v => v.phase === 'live' && !!me(v).reach && me(v).reach!.exposed > 0.25, done: v => v.phase !== 'live' || !me(v).reach, x: () => 640, y: 430, words: 'Red ring closing? Let go!', art: 'eye' },
  { id: 'show', when: v => v.phase === 'showdown', done: v => v.phase !== 'showdown', x: () => 640, y: 560, words: 'Best five cards win. Ties go to him', art: 'tug', min: 3500 },
  { id: 'shop', when: v => v.phase === 'shop', done: v => v.phase !== 'shop', x: () => 640, y: 640, words: 'Point at anything to see what it does', art: 'tap', min: 5000 },
  { id: 'boss', when: v => v.phase === 'intro' && !!v.boss, done: v => v.phase !== 'intro', x: () => 640, y: 560, words: 'Bosses bend the rules. Point at the badge any time', art: 'eye', min: 4000 },
];
/** Small looping pictures. */
const ART: Record<string, string> = {
  suit: '<g class="a-pulse"><circle cx="20" cy="20" r="13"/><text x="20" y="27" text-anchor="middle">♥</text></g><circle class="dim" cx="52" cy="20" r="13"/><text class="dim" x="52" y="27" text-anchor="middle">♠</text><path class="dim" d="M42 10l20 20"/>',
  palm: '<rect x="24" y="6" width="22" height="30" rx="3"/><g class="a-slide"><rect class="hot" x="24" y="6" width="22" height="30" rx="3"/></g><path d="M56 34c-6 6-20 8-30 2"/>',
  shuffle: '<g class="a-sw1"><rect x="6" y="8" width="18" height="26" rx="3"/></g><g class="a-sw2"><rect class="hot" x="46" y="8" width="18" height="26" rx="3"/></g>',
  eye: '<path d="M8 20c9-13 45-13 54 0-9 13-45 13-54 0z"/><g class="a-look"><circle class="hot" cx="35" cy="20" r="7"/></g>',
  tap: '<rect x="16" y="6" width="30" height="28" rx="4"/><g class="a-tap"><path d="M38 24l4 14 3-5 6-1z"/></g>',
  holdcard: '<rect x="24" y="4" width="22" height="30" rx="3"/><circle class="a-ring hot" cx="35" cy="19" r="17" fill="none"/><g class="a-tap"><path d="M34 22l4 14 3-5 6-1z"/></g>',
  mark: '<rect x="24" y="8" width="22" height="28" rx="3"/><g class="a-drop"><circle class="hot" cx="35" cy="8" r="7"/><path d="M32 8l2 2 4-4"/></g>',
  tug: '<rect x="6" y="14" width="58" height="12" rx="6"/><rect class="hot a-tug" x="6" y="14" width="30" height="12" rx="6"/><g class="a-cross"><rect x="40" y="4" width="10" height="14" rx="2"/></g>',
};
export function picture(name: string) { const d = document.createElement('span'); d.className = 'art'; d.innerHTML = `<svg viewBox="0 0 70 40" aria-hidden="true">${ART[name] ?? ''}</svg>`; return d; }
export function initCoach(stage: HTMLElement, a: At) { at = a; node = document.createElement('div'); node.id = 'coach'; node.hidden = true; node.setAttribute('role', 'status'); stage.append(node); }
const stop = () => { cur = null; node.hidden = true; };
export function coach(v: View | null) {
  const now = performance.now(); if (!v) return stop();
  if (cur) { if (!cur.done(v) && !(cur.min && now - since > cur.min + 4500)) return; if (now - since < 900 && cur.done(v)) { stop(); return; } seen.add(cur.id); localStorage.setItem(KEY, JSON.stringify([...seen])); stop(); }
  const s = STEPS.find(q => !seen.has(q.id) && q.when(v)); if (!s) return;
  cur = s; since = now; const p = document.createElement('p'); p.textContent = s.words; const x = document.createElement('button'); x.append(icon('check')); x.setAttribute('aria-label', 'Got it'); x.onclick = () => { seen.add(s.id); localStorage.setItem(KEY, JSON.stringify([...seen])); stop(); };
  node.replaceChildren(picture(s.art), p, x); node.hidden = false; const w = node.offsetWidth; node.style.left = Math.max(10, Math.min(1270 - w, s.x(v) - w / 2)) + 'px'; node.style.top = s.y - node.offsetHeight / 2 + 'px';
}
export function replayHints() { seen = new Set(); localStorage.removeItem(KEY); }
/** Watch, talk, distract, steal: the whole game in four pictures. */
export function strip() { const d = document.createElement('div'); d.className = 'strip'; ([['shuffle', 'Watch'], ['mark', 'Talk'], ['eye', 'Distract'], ['holdcard', 'Swap']] as const).forEach(([a, w]) => { const s = document.createElement('div'); s.append(picture(a)); const b = document.createElement('b'); b.textContent = w; s.append(b); d.append(s); }); return d; }
export function book(close: () => void): HTMLElement {
  const root = document.createElement('section'); root.id = 'book'; root.className = 'panel'; const show = document.createElement('div'); show.className = 'bookshow';
  const tabs: [string, string, string[]][] = [['cards', 'Rules', ['gaze', 'board', 'play', 'spare', 'lift', 'watch', 'catch', 'cheat', 'decoy', 'suits', 'mark', 'tricks', 'totals', 'poker', 'gilt', 'echo', 'curse', 'hidden', 'palmed', 'sleeve', 'glimpse', 'suspicion', 'cuffed', 'heat', 'score', 'chips', 'rounds', 'level', 'bet0', 'bet1', 'bet2'].map(x => 'c:' + x)], ['story', 'Tricks', ['trick:cough', ...TRICKS.map(t => 'trick:' + t.id)]], ['star', 'Power-ups', POWERS.map(p => 'power:' + p.id)], ['croupier', 'Bosses', BOSSES.map(b => 'boss:' + b.id)]];
  const bar = document.createElement('div'); bar.className = 'row'; const grid = document.createElement('div'); grid.className = 'bookgrid';
  const open = (i: number) => { [...bar.children].forEach((c, k) => c.classList.toggle('sel', k === i)); grid.replaceChildren(...tabs[i][2].map(k => { const t = lookup(k)!, b = document.createElement('button'); b.className = 'ib'; b.setAttribute('aria-label', t.title); if (t.color) b.style.color = t.color; b.append(icon(k.startsWith('trick') ? trickIcon(k.split(':')[1]) : t.icon ?? 'info')); const f = () => { show.replaceChildren(card(t)); [...grid.children].forEach(c => c.classList.toggle('sel', c === b)); }; b.onpointerenter = f; b.onfocus = f; b.onclick = f; return b; })); (grid.firstChild as HTMLElement).onclick?.(new MouseEvent('click') as never); };
  tabs.forEach(([ic, name], i) => { const b = document.createElement('button'); b.append(icon(ic), document.createTextNode(' ' + name)); b.onclick = () => open(i); bar.append(b); });
  const foot = document.createElement('div'); foot.className = 'row'; const again = document.createElement('button'); again.append(icon('reload'), document.createTextNode(' Show hints again')); again.onclick = () => { replayHints(); close(); }; const x = document.createElement('button'); x.className = 'primary'; x.textContent = 'Close'; x.onclick = close; foot.append(again, x);
  root.append(strip(), bar, grid, show, foot); open(0); return root;
}
export { CONCEPTS };
