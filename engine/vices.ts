// Vices: ordered at the bar before a round, paid from the shared chips, gone when the round ends. Rules live in game.ts.
export interface Vice { id: string; name: string; buff: string; catch: string; cost: number; buzz: number }
export const VICES: Vice[] = [
  { id: 'whiskey', name: 'Whiskey', buff: 'He needs 60% longer to spot your hand.', catch: 'Your sight blurs in the shuffle.', cost: 6, buzz: 2 },
  { id: 'cigar', name: 'Cigar', buff: 'One puff hides you and your neighbours for 3.5s.', catch: 'Nobody sees or places marks in the smoke.', cost: 7, buzz: 1 },
  { id: 'friend', name: 'Charming Friend', buff: 'Your distractions hold 50% longer.', catch: 'Takes 10% of a win, points and chips.', cost: 5, buzz: 1 },
  { id: 'espresso', name: 'Espresso', buff: 'Swaps look up to 25% slower to you. Sobers you up.', catch: 'Shaky hands: Needle and Beat are harder.', cost: 5, buzz: -1 },
  { id: 'shades', name: 'Dark Shades', buff: 'Your suspicion does not rise.', catch: 'You cannot see palms, glimpses or his faking.', cost: 4, buzz: 0 },
  { id: 'parrot', name: 'Parrot', buff: 'Squawks a secret to the whole table.', catch: 'One in five is a lie. Heat rises by 1.', cost: 6, buzz: 0 },
  { id: 'mustache', name: 'Fake Mustache', buff: 'Wipes your suspicion and slips your cuffs.', catch: 'Peels off if he stares: suspicion rises by 2.', cost: 7, buzz: 0 },
  { id: 'steak', name: 'Steak Dinner', buff: 'Swapping across suits adds no extra heat. Sobers you up.', catch: 'Mouth full: no tricks, not even a cough.', cost: 9, buzz: -1 },
];
export const vice = (id: string) => VICES.find(v => v.id === id)!;
export const TIPSY = 2, HAMMERED = 4, BUZZ_MAX = 5, MENU = 4, BAR_MS = 12000;
