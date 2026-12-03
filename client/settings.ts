// Player settings, kept in localStorage: picture quality, motion, four-colour suits.
export type Quality = 'auto' | 'high' | 'medium' | 'low';
export type Motion = 'system' | 'reduce' | 'full';
export interface Settings { quality: Quality; motion: Motion; four: boolean }
const KEY = 'lf-settings', DEF: Settings = { quality: 'auto', motion: 'system', four: false };
function load(): Settings { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEF }; } }
export const settings = load();
const subs: ((s: Settings) => void)[] = [];
export function onSettings(f: (s: Settings) => void) { subs.push(f); f(settings); }
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) { settings[k] = v; try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ } for (const f of subs) f(settings); }
export const systemStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isStill = (s = settings) => s.motion === 'reduce' || (s.motion === 'system' && systemStill());
/** Suit ink. Four-colour: spades black, hearts red, diamonds blue, clubs green, so no two suits share a colour. */
export const suitInk = (s: number) => settings.four ? ['#173c31', '#a5213f', '#1f4fb5', '#1d7a3a'][s] : s === 1 || s === 2 ? '#a5213f' : '#173c31';
