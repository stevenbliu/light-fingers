// Permanent power-ups (shop) and bosses. Rules that use them live in game.ts.
export type PowerKind = 'solo' | 'team' | 'risky';
export interface Power { id: string; name: string; text: string; cost: number; kind: PowerKind; use?: 'level' | 'round' }
export const POWERS: Power[] = [
  { id: 'quick', name: 'Quick Hands', text: 'You reach 20% faster.', cost: 16, kind: 'solo' },
  { id: 'soft', name: 'Soft Shoes', text: 'He needs 60% longer to be sure it is you.', cost: 22, kind: 'solo' },
  { id: 'clean', name: 'Clean Swap', text: 'Your first swap each round adds no heat.', cost: 16, kind: 'solo' },
  { id: 'lift', name: 'Second Pocket', text: 'One extra swap each round.', cost: 44, kind: 'solo' },
  { id: 'suit', name: 'Sleight', text: 'Swapping across suits adds no extra heat.', cost: 30, kind: 'solo' },
  { id: 'polish', name: 'Polish', text: 'Cards you swap in are worth 6 more.', cost: 30, kind: 'solo' },
  { id: 'gild', name: 'Gold Thumb', text: 'The first card you swap in each level turns Gilded.', cost: 45, kind: 'solo' },
  { id: 'draw', name: 'Extra Card', text: 'You are dealt a third card: more to play, more to give.', cost: 70, kind: 'solo' },
  { id: 'strong', name: 'Strong Hand', text: 'Cards dealt to you are worth 4 more each.', cost: 20, kind: 'solo' },
  { id: 'echo', name: 'Good Stock', text: 'Your highest dealt card becomes Echo.', cost: 34, kind: 'solo' },
  { id: 'recycle', name: 'Recycle', text: 'Once a round, trade your spare card for a new one.', cost: 32, kind: 'solo', use: 'round' },
  { id: 'swap', name: 'Switcheroo', text: 'Once a level, trade your spare card for any card in his row, instantly and unseen.', cost: 40, kind: 'solo', use: 'level' },
  { id: 'pick', name: 'Pickpocket', text: 'Once a level, trade your spare for whatever he palmed up his sleeve. Slower, and it may be empty.', cost: 58, kind: 'solo', use: 'level' },
  { id: 'easy', name: 'Natural Talent', text: 'Your minigames are 30% easier.', cost: 24, kind: 'solo' },
  { id: 'show', name: 'Showman', text: 'Your distractions last 30% longer.', cost: 28, kind: 'solo' },
  { id: 'encore', name: 'Encore', text: 'Your first trick each round is not used up.', cost: 34, kind: 'solo' },
  { id: 'lungs', name: 'Big Lungs', text: 'Your Cough holds him twice as long.', cost: 18, kind: 'solo' },
  { id: 'keen', name: 'Keen Eye', text: 'You see every palm and glimpse.', cost: 18, kind: 'solo' },
  { id: 'sharp', name: 'Good Seat', text: 'His sleeve never blocks you.', cost: 26, kind: 'solo' },
  { id: 'coach', name: 'Coach', text: 'Your crewmates\' minigames are 20% easier.', cost: 28, kind: 'team' },
  { id: 'lookout', name: 'Lookout', text: 'While you are not reaching, crewmates are spotted 20% slower.', cost: 30, kind: 'team' },
  { id: 'duet', name: 'Duet', text: 'While you and a crewmate both distract him, you both earn 50% more time.', cost: 28, kind: 'team' },
  { id: 'closer', name: 'Closer', text: 'The crew\'s hand chips are 30% bigger.', cost: 40, kind: 'team' },
  { id: 'bag', name: 'Bagman', text: 'The crew earns 25% more chips.', cost: 22, kind: 'team' },
  { id: 'relay', name: 'Relay', text: 'When a crewmate swaps, your next reach is 45% faster.', cost: 26, kind: 'team' },
  { id: 'eagle', name: 'Eagle Eye', text: 'His cheating tells last 50% longer for the whole crew.', cost: 24, kind: 'team' },
  { id: 'snitch', name: 'Snitch', text: 'Catching him pays double chips and rattles him twice as long.', cost: 22, kind: 'team' },
  { id: 'hog', name: 'Spotlight Hog', text: 'One extra swap each round, but crewmates\' minigames are 20% harder.', cost: 34, kind: 'risky' },
  { id: 'loud', name: 'Loudmouth', text: 'Your distractions last 60% longer, but crewmates are spotted 12% faster.', cost: 26, kind: 'risky' },
  { id: 'jinx', name: 'Jinx', text: 'Ties go to the crew, but heat rises by 1 each round.', cost: 34, kind: 'risky' },
];
export const SLEEVE = -2; // the reach target for Pickpocket
export const BOARD = 100; // reach targets BOARD + i are board cards
export const power = (id: string) => POWERS.find(p => p.id === id)!;
export const POWER_MAX = 6;

export interface Boss { id: string; name: string; text: string; ink: string }
export const BOSSES: Boss[] = [
  { id: 'veil', name: 'The Veil', text: 'Covers half of his cards, and his sleeve is everywhere.', ink: '#b59fd8' },
  { id: 'auditor', name: 'The Auditor', text: 'Switches off everyone\'s newest power-up, and takes a fifth of your score.', ink: '#c9c9c9' },
  { id: 'hawk', name: 'The Hawk', text: 'Sees everything at once and is sure much sooner.', ink: '#e0a050' },
  { id: 'metronome', name: 'The Metronome', text: 'Your minigames are far harder.', ink: '#7fb8e0' },
  { id: 'magpie', name: 'The Magpie', text: 'Takes back your latest swap before the last card turns, unless he is distracted.', ink: '#8fe0c8' },
  { id: 'whisper', name: 'The Whisper', text: 'Your marks fade after four seconds.', ink: '#e090b8' },
  { id: 'juggler', name: 'The Juggler', text: 'Keeps shuffling his row while you swap, quickly, and half the time only one of you sees it.', ink: '#e0d070' },
  { id: 'collector', name: 'The Collector', text: 'Nails one suit to the table each round: it cannot be swapped out.', ink: '#d88a70' },
  { id: 'shark', name: 'The Shark', text: 'Cheats twice as often, with quicker tells, often even while watched. Catching him pays half and barely rattles him.', ink: '#6fa8c8' },
  { id: 'bouncer', name: 'The Bouncer', text: 'Two tricks per player each round, and no coughing.', ink: '#e07070' },
];
export const boss = (id: string | null) => BOSSES.find(b => b.id === id) ?? null;
