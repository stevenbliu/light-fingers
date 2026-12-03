// Shared contract between engine, server, bots and client.
export type Phase = 'intro' | 'shop' | 'stake' | 'bar' | 'reveal' | 'shuffle' | 'live' | 'showdown' | 'capsule' | 'won' | 'lost';
export type Rarity = 0 | 1 | 2 | 3;
export type Fx = '' | 'gilt' | 'echo' | 'curse';
/** r: 2..14 (ace high). s: 0 spade, 1 heart, 2 diamond, 3 club. */
export interface Card { id: number; r: number; s: number; fx: Fx; up?: number } // up: extra points
export type TrickKind = 'distract' | 'quick' | 'peek' | 'decoy' | 'ghost' | 'cool';
export type MgKind = 'needle' | 'beat' | 'arrows' | 'pop';
export interface Trick { id: string; name: string; text: string; rarity: Rarity; kind: TrickKind; ms: number; mg?: MgKind; steps?: number }
export interface Score { base: number; hand: string; bonus: number; mult: number; total: number; used: number[]; str: number }

export type Action =
  | { t: 'stake'; i: number }
  | { t: 'ready' }
  | { t: 'ping'; slot: number; mark: number } // 0 clear, 1 take, 2 avoid, 3..6 suit 0..3
  | { t: 'reach'; slot: number; give?: number } // his row, or BOARD + i for a board card; give: Hold'em, which of your cards he gets
  | { t: 'play'; i: number }                  // which of your cards goes into the crew hand
  | { t: 'watch' }                            // toggle: stand watching his hands
  | { t: 'catch' }                            // call out a cheat
  | { t: 'release' }
  | { t: 'trick'; i: number }                 // -1 = cough
  | { t: 'mg'; i: number; x: number }         // minigame input for step i
  | { t: 'order'; id: string }                // at the bar
  | { t: 'puff' }                             // cigar smoke
  | { t: 'open' }
  | { t: 'buy'; i: number }
  | { t: 'reroll' }
  | { t: 'power'; id: string; slot?: number }
  | { t: 'next' };                           // tutorial: go on

/** to: seat index, or -1 = the cards. look = watching, moving = between looks (blind), away = distracted, lure = pretending. */
export interface Gaze { to: number; kind: 'look' | 'moving' | 'away' | 'lure' }
/** touch: his fingers brush slot a. palm and glimpse are touches whose meaning only you can see. */
export interface SwapView { n: number; a: number; b: number; ms: number; left: number; kind: 'swap' | 'feint' | 'sleeve' | 'touch' | 'palm' | 'glimpse'; r?: number; s?: number }
/** needle: p = centre, w = half width, q = sweep ms. beat: p = due ms, w = window ms. arrows: p = 0 up 1 right 2 down 3 left. pop: p, q = place, w = radius. */
/** His cheat, as everyone sees it. cuff: sleeve card into his row (at = slot). board: an unturned board card (at = index). muck: a crew card (at = seat). itch: nothing (at = -1). */
export interface Tell { n: number; kind: 'cuff' | 'board' | 'muck' | 'itch'; at: number; ms: number; left: number }
export interface MgStep { p: number; q: number; w: number; limit: number }
export interface MgView { id: number; trick: string; kind: MgKind; i: number; n: number; hits: number; steps: MgStep[] }
export interface SeatView {
  hand: Card[]; play: number; give: number; watch: boolean; stolen: Card[]; suits: number[]; lifts: number; suspicion: number; cuffed: number; ready: boolean; vote: number;
  reach: { slot: number; p: number; exposed: number } | null;
  mg: { trick: string; kind: MgKind; i: number; n: number; hits: number } | null;
  tricks: number; pull: string | null; opened: boolean; shield: boolean; quick: boolean; ghost: boolean; powers: string[]; off: string | null; vice: string | null; buzz: number; used: boolean; // used: puffed, squawked or peeled
}
export interface Ev { n: number; t: string; seat: number; slot?: number; s?: string; ok?: boolean; v?: number }
export interface View {
  you: number; tick: number; phase: Phase; left: number; total: number;
  level: number; levels: number; rnd: number; rounds: number; score: number; target: number; chips: number; boss: string | null; locked: number;
  bet: number; points: number; earned: number; heat: number; marker: boolean; pity: number;
  slots: { face: Card | null; taken: boolean; covered: boolean; only: boolean; his?: boolean }[]; // only: just you can see it. his: in his hand (reveal and showdown only)
  board: (Card | null)[]; stage: number; tell: Tell | null;
  sleeve: Card[];
  house: Score | null; crew: Score | null; won: boolean | null;
  swap: SwapView | null; gaze: Gaze; away: number; seats: SeatView[];
  pings: { seat: number; slot: number; mark: number }[];
  tricks: { id: string; ms: number }[]; cough: { ms: number; cd: number };
  offers: string[]; rerollCost: number; spent: string[];
  mg: MgView | null; peek: { slot: number; card: Card } | null;
  menu: string[]; smoke: number; // smoke: ms left, hides every mark
  ev: Ev[];
  rules: 'crew' | 'holdem';
  /** Hold'em: each player's hand (live: with the board so far) and the crew combo. */
  hands?: Score[]; combo?: { hand: string; mult: number; used: number[] };
  /** Practice round only: the step, whether it waits for Next, and the spot to point at (a slot; -2 = your hand). */
  tut?: { id: TutStep; n: number; of: number; wait: boolean; ok: boolean | null; at: number };
}
export type TutStep = 'his' | 'track' | 'find' | 'trick' | 'swap' | 'play' | 'catch' | 'watch' | 'show' | 'done';
