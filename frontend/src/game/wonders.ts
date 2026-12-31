// wonders.ts: what makes one weapon unlike every other of its name. A wonder is a thing the weapon does, never a number: its last blow calls a star
// down, whoever it fells grows blades. One is found on a weapon and stays with it; found again it grows, up to WONDER_MOST; and once found it is
// known for good, so that Mara can put it in another weapon (ui/forge). What each does is powers/wonders.ts, its words ui/wonderWords.ts.
//
// Where each comes from is settled here: a place gives its own, those not yet known before any other, and none that can grow no more. Pure.
import { weaponByName, type Rarity } from './weapons.ts';

/** Where one is found: in a crate, or with whoever or whatever the deed is taken from. */
export const SOURCES = ['crate', 'sea', 'deep', 'sky', 'pirates', 'lord', 'blood', 'dragon', 'giant'] as const;
export type Source = (typeof SOURCES)[number];

const ROWS = [
  // the string's last blow
  ['moonfall', 'crate'], // calls a star down on whom it meets
  ['skyhook', 'crate'], // throws them up, and they come down on the rest
  ['longarm', 'giant'], // is a giant's: eight metres of blade
  ['thunderhead', 'sky'], // leaves a storm over them, that goes where they go
  ['shackle', 'deep'], // chains them together: what hurts one hurts all
  // a great blow
  ['riptide', 'sea'], // a wave runs out and carries them off
  ['bellringer', 'sea'], // tolls three times, each ring wider
  ['dragonbreath', 'dragon'], // breathes fire
  ['smallwonder', 'crate'], // makes them small
  ['tickingbomb', 'crate'], // leaves something ticking in them
  ['broadside', 'pirates'], // calls down a ship's guns
  // a kill
  ['irongarden', 'lord'], // blades grow where they fell
  ['firework', 'crate'], // goes up, and comes down on others
  ['piggybank', 'pirates'], // falls apart into coins
  ['keeper', 'lord'], // near the Hearth, feeds it
  // what the player does with their feet and guard
  ['comet', 'crate'], // the blow after a dodge carries you to them
  ['heavyboots', 'giant'], // to land is to strike
  ['runup', 'crate'], // the first blow out of a run throws them all
  ['porcupine', 'crate'], // a parry stands spears round you
  ['bubble', 'sea'], // whoever you parry or just miss floats off
  ['cornered', 'blood'], // when you are nearly down, every blow is a great one
] as const satisfies readonly (readonly [string, Source])[];
export type Wonder = (typeof ROWS)[number][0];
export const WONDERS: readonly Wonder[] = Object.freeze(ROWS.map(([id]) => id));
const FROM = Object.freeze(Object.fromEntries(ROWS)) as Readonly<Record<Wonder, Source>>;
export const sourceOf = (w: Wonder): Source => FROM[w];
export const isWonder = (v: unknown): v is Wonder => typeof v === 'string' && Object.hasOwn(FROM, v);

/** How great one can grow, and what Mara asks to put one in a weapon. */
export const WONDER_MOST = 3, SETS_FOR = 40;
/** How many a weapon holds. The smith's own swords hold one. */
const HOLDS: Readonly<Record<Rarity, number>> = { common: 1, uncommon: 1, rare: 2, legendary: 3, mythic: 3 };
export const holds = (weapon: string) => HOLDS[weaponByName(weapon)?.rarity ?? 'common'];

/** `known`: how great each is, from 1. `on`: those in each weapon, by its name; a giant's are those of what it was forged from. */
export interface Wonders { readonly known: Readonly<Partial<Record<Wonder, number>>>; readonly on: Readonly<Partial<Record<string, readonly Wonder[]>>> }
export const NO_WONDERS: Wonders = Object.freeze({ known: Object.freeze({}), on: Object.freeze({}) });

const own = (weapon: string) => weaponByName(weapon)?.of ?? weapon;
export const inWeapon = (w: Wonders, weapon: string | null | undefined): readonly Wonder[] => (weapon ? w.on[own(weapon)] ?? [] : []);
/** Those in `weapon`, and how great each is. */
export const greatIn = (w: Wonders, weapon: string | null | undefined) => inWeapon(w, weapon).map((id) => [id, w.known[id] ?? 1] as const);

/** The wonder a find from `from` holds, for `roll` in 0 to 1: one nobody here has seen three times as likely as one that grows. Null once that place has nothing more to give. */
export function wonderFrom(w: Wonders, from: Source, roll: number): Wonder | null {
  const pool = WONDERS.filter((id) => FROM[id] === from).map((id) => [id, w.known[id] ? (w.known[id]! < WONDER_MOST ? 1 : 0) : 3] as const);
  let left = roll * pool.reduce((n, [, k]) => n + k, 0);
  for (const [id, k] of pool) if (k && (left -= k) < 0) return id;
  return null;
}
/** One just found: how great it is now, whether nobody here had seen it, and whether it is in the weapon it came with. */
export interface WonderWon { id: Wonder; tier: number; isNew: boolean; inIt: boolean }
/** The same of one that came with a deed: in which weapon, and where from. */
export interface WonderNews extends WonderWon { weapon: string; from: Source }
/** Wonder `id` was found on `weapon`: it is known, or greater, and in that weapon if there is room. */
export function found(w: Wonders, id: Wonder, weapon: string): { wonders: Wonders; won: WonderWon } {
  const was = w.known[id] ?? 0, tier = Math.min(WONDER_MOST, was + 1), here = inWeapon(w, weapon), room = !here.includes(id) && here.length < holds(weapon);
  return { wonders: { known: { ...w.known, [id]: tier }, on: room ? { ...w.on, [own(weapon)]: [...here, id] } : w.on }, won: { id, tier, isNew: !was, inIt: room || here.includes(id) } };
}
/** `weapon` with `id` in its place `at`, or that place empty for null. Null where it may not be: not known, there already, or no such place. */
export function put(w: Wonders, weapon: string, at: number, id: Wonder | null): Wonders | null {
  const here = [...inWeapon(w, weapon)];
  if (!Number.isInteger(at) || at < 0 || at >= holds(weapon) || (id && (!w.known[id] || here.includes(id)))) return null;
  if (id) here[Math.min(at, here.length)] = id; else here.splice(at, 1);
  return { ...w, on: { ...w.on, [own(weapon)]: here } };
}

/** What a save says of them, or a friend's page: only what there is, as great as it can be, and no more in a weapon than it holds. */
export function liveWonders(v: unknown): Wonders {
  const { known, on } = (v && typeof v === 'object' ? v : {}) as { known?: Record<string, unknown>; on?: Record<string, unknown> };
  const k = Object.fromEntries(Object.entries(known ?? {}).filter(([id, n]) => isWonder(id) && Number.isInteger(n) && (n as number) > 0).map(([id, n]) => [id, Math.min(WONDER_MOST, n as number)])) as Wonders['known'];
  return { known: k, on: Object.fromEntries(Object.entries(on ?? {}).filter(([, l]) => Array.isArray(l)).map(([weapon, l]) => [weapon, [...new Set((l as unknown[]).filter((id): id is Wonder => isWonder(id) && !!k[id]))].slice(0, holds(weapon))])) };
}
