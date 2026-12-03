// Renderer comparison: one recorded round (test/record-demo.mjs) played into the current 3D scene and the 2D option side by side.
import type { Ev, View } from '../engine/types.ts';
import { createScene } from './scene3d.ts';
import { W, H } from './scene.ts';
import { BOARD } from '../engine/powers.ts';
import { Toon } from './toon.ts';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const names = ['You', 'Vesper', 'Dice'];
const A = $('#a'), B = $('#b'), cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:1280px;height:720px'; A.append(cv);
const s3 = createScene(cv), toon = new Toon(B); s3.names = names; toon.names = names;

const only = new URLSearchParams(location.search).get('only'); // ?only=a or ?only=b: one renderer, full width
if (only) (only === 'a' ? B : A).closest('figure')!.remove();
function fit() {
  const gap = 16, w = (innerWidth - gap * 3) / (only ? 1 : 2), k = Math.min(w / W, (innerHeight - 140) / H), d = Math.min(2, devicePixelRatio || 1);
  for (const [el, i] of [[A, 0], [B, 1]] as const) { el.style.transform = `scale(${k})`; (el.parentElement as HTMLElement).style.width = W * k + 'px'; (el.parentElement as HTMLElement).style.height = H * k + 'px'; void i; }
  cv.width = W * k * d; cv.height = H * k * d; toon.size(W * k * d, H * k * d);
}
addEventListener('resize', fit); fit();

const fill = (v: View): View => Object.assign({ tricks: [], cough: { ms: 0, cd: 0 }, offers: [], menu: [], spent: [], rerollCost: 0, mg: null }, v); // the recording drops shop and minigame fields
let frames: View[] = [], i = -1, playing = true, speed = 1, clock = 0, lastT = 0;
const marks: { i: number; label: string }[] = [];
const pick = <T,>(a: T[], n: number) => a[n % a.length];
function event3d(e: Ev, v: View) { // what client/main.ts does for the scene on these events
  if (e.t === 'cheat') { s3.hit('#ff3b8a', 18); s3.say(pick(['Hm?', 'Nothing to see.', 'Where were we?'], e.n)); s3.flag(e.s === 'board' ? BOARD + e.slot! : e.s === 'muck' ? -10 - e.slot! : e.slot!); if (e.s === 'muck') s3.bubble(e.slot!, 'Card switched!', false); }
  if (e.t === 'catch') { if (e.ok) { s3.hit('#45e0c8', 14); s3.say('How dare— fine.'); s3.bubble(e.seat, `Caught him! +${e.v}`, true); } else { s3.say('Excuse me?'); s3.bubble(e.seat, 'Wrong call', false); } }
  if (e.t === 'swap' && (e.slot ?? -1) >= 0 && e.slot! < BOARD) { s3.fly(e.slot!, e.seat, null); s3.say('Was that there before?'); s3.bubble(e.seat, 'Swapped', true); }
  if (e.t === 'result') { if (v.won) { s3.chips(26); s3.hit('#ffc94a', 12); s3.say('Impossible.'); } else s3.say('The House thanks you.'); }
}
function show(n: number, events: boolean) {
  n = Math.max(0, Math.min(frames.length - 1, n)); if (n === i) return;
  const v = fill(frames[n]); v.tick = n + 1; // ticks only go forward, so a jump back still counts as fresh
  s3.set(v); toon.set(v);
  if (events) for (const e of frames[n].ev) { event3d(e, v); toon.event(e); }
  i = n; ($('#seek') as HTMLInputElement).value = String(n);
  const tl = v.tell ? ` · tell: ${v.tell.kind === 'itch' ? 'itch (fake)' : v.tell.kind + ' (real)'}` : '';
  $('#now').textContent = `${(n / 10).toFixed(1)} s · ${v.phase}${v.phase === 'live' ? ' street ' + (v.stage + 1) : ''}${tl}`;
}
function seek(n: number) { i = -1; clock = n * 100; show(n, false); }

fetch('demo/round.json').then(r => r.json()).then((f: View[]) => {
  frames = f; ($('#seek') as HTMLInputElement).max = String(f.length - 1);
  let tell = -1; f.forEach((v, n) => {
    if (v.tell && v.tell.n !== tell) { tell = v.tell.n; marks.push({ i: Math.max(0, n - 12), label: v.tell.kind === 'itch' ? 'Fake itch' : 'Cheat ' + v.tell.kind }); }
    for (const e of v.ev) if (e.t === 'cheat') marks[marks.length - 1].label = 'Missed cheat'; else if (e.t === 'catch' && e.ok) marks[marks.length - 1].label = 'Caught cheat';
    if (n && v.phase !== f[n - 1].phase && ['shuffle', 'showdown'].includes(v.phase)) marks.push({ i: n, label: v.phase === 'shuffle' ? 'Shuffle' : 'Showdown' });
  });
  marks.sort((a, b) => a.i - b.i);
  $('#marks').replaceChildren(...[{ i: 0, label: 'Reveal' }, ...marks].map(m => { const b = document.createElement('button'); b.textContent = m.label; b.onclick = () => { seek(m.i); playing = true; sync(); }; return b; }));
  const at = new URLSearchParams(location.search).get('t'); // ?t=<frame>: start there, paused
  if (at) { seek(+at); playing = false; sync(); } else seek(0);
});
const sync = () => { $('#play').textContent = playing ? 'Pause' : 'Play'; };
$('#play').onclick = () => { playing = !playing; sync(); };
($('#seek') as HTMLInputElement).oninput = e => seek(+(e.target as HTMLInputElement).value);
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-speed]')) b.onclick = () => { speed = +b.dataset.speed!; document.querySelectorAll('[data-speed]').forEach(x => x.classList.toggle('on', x === b)); };
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); playing = !playing; sync(); } });

const loop = (t: number) => {
  const dt = Math.min(100, t - (lastT || t)); lastT = t;
  if (playing && frames.length) { clock += dt * speed; const n = Math.floor(clock / 100); if (n >= frames.length) { seek(0); } else while (i < n) show(i + 1, true); }
  s3.frame(t); toon.frame(t); requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
Object.assign(window, { s3, toon, seek });
