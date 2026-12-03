// Stage viewer without a server: ?s=boss:<id> or ?s=reveal|swap|touch|sleeve|look|away|lure|reach|win
import { createScene } from './scene3d.ts';
import { W, H, ROW } from './scene.ts';
const cv = document.querySelector<HTMLCanvasElement>('#cv')!, sc = createScene(cv), st = document.querySelector<HTMLElement>('#stage')!;
function fit() { const k = Math.min(innerWidth / W, innerHeight / H), d = Math.min(2, devicePixelRatio || 1); st.style.transform = `translate(${(innerWidth - W * k) / 2}px,${(innerHeight - H * k) / 2}px) scale(${k})`; cv.width = W * k * d; cv.height = H * k * d; }
addEventListener('resize', fit); fit(); sc.names = ['You', 'Moth', 'Vesper', 'Dice'];
const cards = [[13, 1, 'gilt'], [13, 0, ''], [13, 2, 'echo'], [7, 3, ''], [7, 2, ''], [4, 1, 'curse'], [10, 0, '']].map(([r, s, fx], i) => ({ id: i + 1, r, s, fx }));
const seat = (i: number) => ({ hand: [{ id: 20 + i, r: 5 + i, s: i, fx: '' }], stolen: [], suits: [i], lifts: 1, suspicion: i, cuffed: 0, ready: false, vote: -1, reach: null as any, mg: null, tricks: 2, pull: null, opened: false, shield: false, quick: false, ghost: false, powers: [], off: null });
const base: any = { you: 0, tick: 1, round: 0, rnd: 0, level: 0, phase: 'live', heat: 3, slots: cards.map(() => ({ face: null, taken: false, covered: false, only: false })), sleeve: [], house: null, crew: null, won: null, swap: null, gaze: { to: -1, kind: 'look' }, away: 0, seats: [0, 1, 2, 3].map(seat), pings: [{ seat: 1, slot: 2, mark: 2 }], peek: null, ev: [] };
let n = 0; const go = (s: string) => {
  const v = structuredClone(base); v.tick = ++n;
  if (s === 'reveal' || s === 'win') v.slots = cards.map((face, i) => ({ face: s === 'reveal' && i === 3 ? null : face, taken: false, covered: s === 'reveal' && i === 3, only: s === 'reveal' && i === 1 }));
  if (s === 'reveal') v.phase = 'reveal'; if (s === 'win') { v.phase = 'showdown'; v.house = { hand: 'Full house', bonus: 46, used: [1, 2, 3, 4, 5] }; sc.chips(26); sc.hit('#ffc94a', 12); sc.say('Impossible.'); }
  if (['swap', 'touch', 'sleeve'].includes(s)) { v.phase = 'shuffle'; v.swap = { n: Date.now(), a: 1, b: s === 'touch' ? 1 : 4, ms: 1600, left: 1600, kind: s }; }
  if (s === 'look') v.gaze = { to: 2, kind: 'look' }; if (s === 'away' || s === 'lure') { v.gaze = { to: 0, kind: s }; v.away = 3000; }
  if (s === 'reach') { v.gaze = { to: 3, kind: 'away' }; v.away = 2000; v.seats[1].reach = { slot: 3, p: 0.75, exposed: 0.2 }; }
  if (s.startsWith('boss:')) v.boss = s.slice(5);
  if (s === 'stake' || s === 'capsule') v.phase = s;
  if (s.startsWith('x-')) { const seat = (v.tick % 3); v.gaze = { to: seat, kind: 'away' }; (sc as any).props.play(s.slice(2), seat, sc.seatX(seat), false); }
  if (s.startsWith('pull')) { v.phase = 'capsule'; (sc as any).props.pull(+s.slice(4)); }
  sc.set(v);
};
go(new URLSearchParams(location.search).get('s') ?? 'look'); Object.assign(window, { go, sc, ROW });
const loop = (t: number) => { sc.frame(t); requestAnimationFrame(loop); }; requestAnimationFrame(loop);
