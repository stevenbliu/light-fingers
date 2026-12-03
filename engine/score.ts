import type { Card, Score } from './types.ts';
// Poker decides who wins (best five, kickers count, ties to the House). Points: (hand chips + ranks of the five) x hand mult.
export const HANDS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];
export const CHIPS = [5, 10, 20, 30, 30, 35, 40, 60, 100], MULT = [1, 2, 2, 3, 4, 4, 4, 7, 8];
/** Hold'em crew combo (all crew hole cards, no board): multiplier by hand class. */
export const COMBO = [1, 1.2, 1.5, 2, 3, 3, 4, 6, 6];
const B = 15;

function straight(cs: Card[]): Card[] | null {
  const by = new Map<number, Card>(); for (const c of cs) { if (!by.has(c.r)) by.set(c.r, c); if (c.r === 14 && !by.has(1)) by.set(1, c); }
  for (let hi = 14; hi >= 5; hi--) { const run = [0, 1, 2, 3, 4].map(k => by.get(hi - k)); if (run.every(Boolean)) return run as Card[]; }
  return null;
}
const key = (cls: number, ranks: number[]) => ranks.slice(0, 5).reduce((a, r, i) => a + r * B ** (4 - i), cls * B ** 5);
/** Best five cards among any number. used: the five (fewer if fewer cards); str: bigger wins. */
export function poker(cs: Card[]): { hand: string; cls: number; used: Card[]; str: number } {
  const ranks = new Map<number, Card[]>(), suits: Card[][] = [[], [], [], []];
  for (const c of cs) { (ranks.get(c.r) ?? ranks.set(c.r, []).get(c.r)!).push(c); suits[c.s].push(c); }
  const g = [...ranks.values()].sort((a, b) => b.length - a.length || b[0].r - a[0].r), flush = suits.filter(s => s.length >= 5).sort((a, b) => b.length - a.length)[0];
  const fill = (core: Card[]) => [...core, ...cs.filter(c => !core.includes(c)).sort((a, b) => b.r - a.r)].slice(0, 5);
  const out = (cls: number, used: Card[], ks: number[]) => ({ hand: HANDS[cls], cls, used, str: key(cls, ks) });
  const top = (st: Card[]) => st[0].r === 14 && st[1].r === 5 ? 5 : st[0].r;
  if (flush) { const sf = straight(flush); if (sf) return out(8, sf, [top(sf)]); }
  if (g[0]?.length >= 4) { const u = fill(g[0].slice(0, 4)); return out(7, u, [g[0][0].r, u[4]?.r ?? 0]); }
  if (g[0]?.length === 3 && g[1]?.length >= 2) return out(6, [...g[0], ...g[1].slice(0, 2)], [g[0][0].r, g[1][0].r]);
  if (flush) { const u = [...flush].sort((a, b) => b.r - a.r).slice(0, 5); return out(5, u, u.map(c => c.r)); }
  const st = straight(cs); if (st) return out(4, st, [top(st)]);
  if (g[0]?.length === 3) { const u = fill(g[0]); return out(3, u, [g[0][0].r, ...u.slice(3).map(c => c.r)]); }
  if (g[0]?.length === 2 && g[1]?.length === 2) { const u = fill([...g[0], ...g[1]]); return out(2, u, [g[0][0].r, g[1][0].r, u[4]?.r ?? 0]); }
  if (g[0]?.length === 2) { const u = fill(g[0]); return out(1, u, [g[0][0].r, ...u.slice(2).map(c => c.r)]); }
  const u = fill([]); return out(0, u, u.map(c => c.r));
}
/** cs: every card the side may use (own + board). own: the side's own cards, whose effects count. k: hand chips multiplier, all: multiplier on everything. */
export function score(cs: Card[], crew: boolean, own: Card[] = cs, k = 1, all = 1): Score {
  const p = poker(cs), base = p.used.reduce((a, c) => a + c.r * (c.fx === 'echo' ? 2 : 1) + (c.up ?? 0), 0);
  let mult = MULT[p.cls] * all; for (const c of own) { if (c.fx === 'gilt') mult *= 1.3; if (c.fx === 'curse' && crew) mult *= 0.75; }
  const bonus = Math.round(CHIPS[p.cls] * k);
  return { base, hand: p.hand, bonus, mult: Math.round(mult * 100) / 100, total: Math.round((base + bonus) * mult), used: p.used.map(c => c.id), str: p.str };
}
