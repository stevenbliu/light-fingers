import type { Trick } from './types.ts';
export const RARITY = ['Common', 'Uncommon', 'Rare', 'Mythic'];
export const ODDS = [0.56, 0.29, 0.12, 0.03];
export const PITY = 6; // no rare in this many pulls: the next is rare or better
export const SUITS = ['♠', '♥', '♦', '♣'], SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
export const rankName = (r: number) => r < 11 ? String(r) : 'JQKA'[r - 11];
export const FX_TEXT: Record<string, string> = { '': '', gilt: 'x1.3', echo: 'twice', curse: 'x0.75' };
/** ms = attention time for a perfect performance. */
export const COUGH: Trick = { id: 'cough', name: 'Cough', text: 'Weak, but free.', rarity: 0, kind: 'distract', ms: 2400, mg: 'needle', steps: 2 };
export const TRICKS: Trick[] = [
  { id: 'spill', name: 'Spilled Drink', text: 'Tip it just right.', rarity: 0, kind: 'distract', ms: 5400, mg: 'needle', steps: 3 },
  { id: 'chips', name: 'Dropped Chips', text: 'Chase them around.', rarity: 0, kind: 'distract', ms: 5600, mg: 'pop', steps: 5 },
  { id: 'story', name: 'Endless Story', text: 'Keep the rhythm.', rarity: 0, kind: 'distract', ms: 6000, mg: 'beat', steps: 7 },
  { id: 'sneeze', name: 'Sneezing Fit', text: 'Every direction.', rarity: 0, kind: 'distract', ms: 5200, mg: 'arrows', steps: 5 },
  { id: 'faint', name: 'Fake Faint', text: 'Swoon on the beat.', rarity: 1, kind: 'distract', ms: 7200, mg: 'beat', steps: 6 },
  { id: 'rules', name: 'Argue the Rules', text: 'Point by point.', rarity: 1, kind: 'distract', ms: 7600, mg: 'arrows', steps: 7 },
  { id: 'sleeve', name: 'Oiled Sleeve', text: 'Your next reach is 45% faster.', rarity: 1, kind: 'quick', ms: 0 },
  { id: 'cool', name: 'Buy Him a Drink', text: 'Heat drops by 1.', rarity: 1, kind: 'cool', ms: 1 },
  { id: 'lights', name: 'Power Flicker', text: 'Hit every fuse.', rarity: 2, kind: 'distract', ms: 9000, mg: 'pop', steps: 6 },
  { id: 'mirror', name: 'Pocket Mirror', text: 'See one card you marked.', rarity: 2, kind: 'peek', ms: 0 },
  { id: 'decoy', name: 'Rubber Hand', text: 'Next time, he catches rubber.', rarity: 2, kind: 'decoy', ms: 0 },
  { id: 'ghost', name: 'Perfect Copy', text: 'Your next swap adds no heat.', rarity: 2, kind: 'ghost', ms: 0 },
  { id: 'alarm', name: 'Fire Alarm', text: 'Nobody ignores it.', rarity: 3, kind: 'distract', ms: 12000, mg: 'needle', steps: 4 },
  { id: 'lawyer', name: 'Your Lawyer Calls', text: 'Heat drops by 3.', rarity: 3, kind: 'cool', ms: 3 },
];
export const trick = (id: string): Trick => id === 'cough' ? COUGH : TRICKS.find(t => t.id === id)!;
export const SAYS = ['Cover me!', 'Wait', 'Go now!', 'I lost it', 'He palmed one!', 'He is faking'];
