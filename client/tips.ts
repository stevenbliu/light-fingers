// Popovers. Any element with data-tip="kind:id" explains itself on hover, keyboard focus or a long press; canvas things call showAt().
import { COUGH, RARITY, SUITS, SUIT_NAMES, TRICKS } from '../engine/content.ts';
import { BOSSES, POWERS } from '../engine/powers.ts';
import { VICES } from '../engine/vices.ts';
import { has, icon, trickIcon } from './icons.ts';
export interface Tip { title: string; text: string; icon?: string; tag?: string; color?: string }
const MG: Record<string, string> = { needle: 'Stop the needle in the zone', beat: 'Tap on the beat', arrows: 'Press the arrows in order', pop: 'Click every chip' };
const KIND: Record<string, [string, string]> = { solo: ['For you', '#8fbfa6'], team: ['For the crew', '#45e0c8'], risky: ['Strong, with a catch', '#ff7ab0'] };
/** Everything worth explaining. Short on purpose: two sentences at most. */
export const CONCEPTS: Record<string, Tip> = {
  holdem: { title: "Hold'em", icon: 'cards', text: 'Everyone plays their own two cards with the board against his two. Every hand that beats him scores; matching cards across the crew multiply it. Tap to switch.' },
  classic: { title: 'Classic', icon: 'cards', text: 'One crew hand: each of you plays one card with the board against his. Tap to switch.' },
  combo: { title: 'Crew combo', icon: 'star', text: 'All the crew cards together, no board. A pair, flush or better multiplies every winning hand.' },
  give: { title: 'You give this one', icon: 'reload', text: 'When you swap, he gets this card. Tap your other card to give that one instead.' },
  score: { title: 'Score to beat', icon: 'target', text: 'Win rounds to fill the ring before the rounds run out.' },
  chips: { title: 'Chips', icon: 'chips', text: 'Shared by the whole crew. Spend them in the back room after each level.' },
  heat: { title: 'Heat', icon: 'heat', text: 'Every theft warms him up. The hotter he is, the harder he is to fool. It halves after each level.' },
  level: { title: 'Levels', icon: 'crown', text: 'Six to clear. The horned ones are bosses, and you never know which.' },
  rounds: { title: 'Rounds', icon: 'cards', text: 'Up to three per level. Beat the score early and you skip the rest for extra chips.' },
  cheat: { title: 'He cheats', icon: 'palm', text: 'A card from his sleeve, a switched board card, or your played card mucked. Watch his hands, or catch him in the act.' },
  gaze: { title: 'His eyes', icon: 'eye', text: 'Red: he is watching, hands off. Teal: he is distracted, go. Twitching pupils mean he is only pretending.' },
  timer: { title: 'Time left', icon: 'reload', text: 'When the ring closes, the cards are turned over.' },
  suits: { title: 'Suits', icon: 'suit', text: 'Swapping a card for one of a different suit adds extra heat.' },
  board: { title: 'The board', icon: 'cards', text: 'Five shared cards, turned three, then one, then one. Both you and he use them.' },
  play: { title: 'Your played card', icon: 'go', text: 'This one goes into the crew hand. Tap the other to play it instead.' },
  spare: { title: 'Your spare', icon: 'reload', text: 'This is the card you give him when you swap.' },
  watch: { title: 'Watch his hands', icon: 'eye', text: 'He will not cheat while someone watches. But a watcher cannot swap or distract. (F)' },
  catch: { title: 'Catch him', icon: 'cuffs', text: 'Press the moment he cheats: the cheat is undone, you win chips and he looks away. A wrong call raises heat. (Space)' },
  decoy: { title: 'Decoys', icon: 'cards', text: 'Dead cards shuffled in with his. Swap into one and you get junk.' },
  lifted: { title: 'Swap used', icon: 'hand', text: 'One swap each time a board card turns.' },
  suspicion: { title: 'Suspicion', icon: 'eye', text: 'Each eye makes him look at that player more often. Take turns stealing.' },
  powers: { title: 'Power-ups', icon: 'star', text: 'Each diamond is a permanent power-up that player owns.' },
  mark: { title: 'Marks', icon: 'star', text: 'Tap a card to tell the crew what you know: take it, avoid it, or its suit. Marks stay on the spot, not the card.' },
  lift: { title: 'Swapping', icon: 'hand', text: 'Hold one of his cards to trade your spare for it. The red ring is how sure he is that he saw you. Let go before it closes. Face cards, aces and other suits heat him up more.' },
  tricks: { title: 'Tricks', icon: 'story', text: 'Each starts a small game. Play it well and his eyes stay on you.' },
  totals: { title: 'Who wins', icon: 'dice', text: 'Best five-card poker hand wins, kickers count, ties go to him. Your points: hand chips plus card ranks, times the hand multiplier.' },
  house: { title: 'His hand', icon: 'croupier', text: 'His cards plus the board. Hidden until the end.' },
  crew: { title: 'Crew hand', icon: 'hand', text: 'One played card from each of you, plus the board.' },
  hidden: { title: 'Covered card', icon: 'palm', text: 'His hand hides a card. Only one of you can see it, so ask.' },
  palmed: { title: 'The palm', icon: 'palm', text: 'He swaps his best card for a very low one and keeps the good one up his sleeve. Only one of you sees it happen.' },
  sleeve: { title: 'Sleeve', icon: 'sleeve', text: 'His arm hides two cards from some of you. They may or may not have swapped. Someone else saw.' },
  glimpse: { title: 'Glimpse', icon: 'keen', text: 'A corner lifts and one player sees the rank or the suit.' },
  gilt: { title: 'Gilded', icon: 'crown', text: 'Multiplies the whole score of whoever holds it by 1.3.' }, echo: { title: 'Echo', icon: 'echo', text: 'Counts its rank twice.' }, curse: { title: 'Cursed', icon: 'jinx', text: 'Cuts the crew to 0.75 if you steal it. Leave it with him.' },
  poker: { title: 'Poker hands', icon: 'cards', text: 'Chips x mult: high 5x1, pair 10x2, two pair 20x2, three 30x3, straight 30x4, flush 35x4, full house 40x4, four 60x7, straight flush 100x8.' },
  cuffed: { title: 'Cuffed', icon: 'cuffs', text: 'Caught stealing. No lifting this round or next, but tricks still work.' },
  odds: { title: 'Capsule odds', icon: 'dice', text: 'Common 56%, Uncommon 29%, Rare 12%, Mythic 3%. A rare is guaranteed within six pulls.' },
  bet0: { title: 'Careful', icon: 'cover', text: 'Points x1. Losing costs nothing.' }, bet1: { title: 'Bold', icon: 'dice', text: 'Points x1.5. Losing costs half the level score and a tenth of your chips.' }, bet2: { title: 'All in', icon: 'heat', text: 'Points x2. Losing costs the whole level score and a quarter of your chips.' },
  settings: { title: 'Settings', icon: 'gear', text: 'Picture quality, calmer motion, four-colour suits.' },
  reroll: { title: 'New shelf', icon: 'reload', text: 'Swap your four offers. The price rises each time.' }, done: { title: 'Done', icon: 'check', text: 'Tell the crew you are finished. Tap again to change your mind.' }, help: { title: 'Help', icon: 'help', text: 'Everything in the game, one picture each.' }, sound: { title: 'Sound', icon: 'sound', text: 'Turn sound on or off.' }, marker: { title: 'Marker', icon: 'lock', text: 'You missed a target once. Miss another and the run ends.' },
};
const CALLS = ['Cover me!', 'Wait', 'Go now!', 'I lost it', 'He palmed one!', 'He is faking'];
/** Other modules (vices) can add their own kinds. */
export const sources: Record<string, (id: string) => Tip | null> = {
  c: id => CONCEPTS[id] ?? null,
  trick: id => { const t = id === 'cough' ? COUGH : TRICKS.find(q => q.id === id); return t ? { title: t.name, icon: trickIcon(t.id), tag: t.mg ? MG[t.mg] : RARITY[t.rarity], text: t.text + (t.mg ? ' Distracts him.' : ''), color: ['#8fbfa6', '#45e0c8', '#ff5da2', '#ffc94a'][t.rarity] } : null; },
  power: id => { const p = POWERS.find(q => q.id === id); return p ? { title: p.name, icon: p.id, tag: KIND[p.kind][0], text: p.text, color: KIND[p.kind][1] } : null; },
  boss: id => { const b = BOSSES.find(q => q.id === id); return b ? { title: b.name, icon: b.id, text: b.text, color: b.ink, tag: 'Boss' } : null; },
  call: id => ({ title: CALLS[+id], icon: ['cover', 'wait', 'go', 'lost', 'palm', 'fake'][+id], text: 'Tell the crew.' }),
  vice: id => { const q = VICES.find(x => x.id === id); return q ? { title: q.name, icon: 'chips', tag: q.cost + ' chips' + (q.buzz > 0 ? ', +' + q.buzz + ' buzz' : q.buzz < 0 ? ', sobers you' : ''), text: q.buff + ' But: ' + q.catch, color: '#ffb36b' } : null; },
  buzz: id => id === 'hammered' ? { title: 'Hammered', icon: 'heat', text: 'Vices work 50% better, but your hand may land on the card next door.' } : { title: 'Tipsy', icon: 'heat', text: 'Vices work 25% better. The room sways a little.' },
  suit: id => ({ title: SUITS[+id] + ' ' + SUIT_NAMES[+id], icon: 'suit', text: CONCEPTS.suits.text }),
};
export const lookup = (key: string): Tip | null => { const [k, id] = key.split(':'); return sources[k]?.(id) ?? null; };
let box: HTMLElement, timer = 0, host: HTMLElement | null = null, curKey = '';
export function card(t: Tip): HTMLElement { const d = document.createElement('div'); d.className = 'tipc'; if (t.color) d.style.setProperty('--tc', t.color); if (t.icon && has(t.icon)) d.append(icon(t.icon, 'big')); const b = document.createElement('div'), h = document.createElement('b'), p = document.createElement('p'); h.textContent = t.title; p.textContent = t.text; b.append(h); if (t.tag) { const e = document.createElement('em'); e.textContent = t.tag; b.append(e); } b.append(p); d.append(b); return d; }
/** x, y in stage pixels (1280 x 720). */
export function showAt(x: number, y: number, key: string) {
  if (key === curKey && !box.hidden) return; const t = lookup(key); if (!t) return hide(); curKey = key; box.replaceChildren(card(t)); box.hidden = false;
  const w = box.offsetWidth, h = box.offsetHeight; box.style.left = Math.max(8, Math.min(1272 - w, x - w / 2)) + 'px'; box.style.top = (y - h - 12 > 6 ? y - h - 12 : Math.min(712 - h, y + 26)) + 'px';
}
export function hide() { clearTimeout(timer); host = null; curKey = ''; if (box) box.hidden = true; }
export function initTips(stage: HTMLElement) {
  box = document.createElement('div'); box.id = 'tipbox'; box.setAttribute('role', 'tooltip'); box.hidden = true; stage.append(box);
  const open = (e: HTMLElement) => { const s = stage.getBoundingClientRect(), r = e.getBoundingClientRect(), k = 1280 / s.width; showAt((r.left + r.width / 2 - s.left) * k, (r.top - s.top) * k, e.dataset.tip!); };
  const find = (n: EventTarget | null) => (n as HTMLElement | null)?.closest?.<HTMLElement>('[data-tip]') ?? null;
  stage.addEventListener('pointerover', e => { const el = find(e.target); if (el === host) return; hide(); host = el; if (el && e.pointerType !== 'touch') timer = window.setTimeout(() => { if (el.isConnected) open(el); }, 160); });
  stage.addEventListener('pointerleave', hide); stage.addEventListener('focusin', e => { const el = find(e.target); if (el && el.matches(':focus-visible')) { host = el; open(el); } }); stage.addEventListener('focusout', hide);
  let press = 0; stage.addEventListener('pointerdown', e => { const el = find(e.target); clearTimeout(press); if (el && e.pointerType === 'touch') press = window.setTimeout(() => open(el), 350); else hide(); }, true); stage.addEventListener('pointerup', () => clearTimeout(press), true);
  addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  // the tray and modal are rebuilt often: keep an open popover only while its owner is still there
  setInterval(() => { if (host && !host.isConnected) hide(); }, 200);
}
