// build.ts: what this player wears: the family in each place, how great each rune is, and the Heart.
import { worldNow } from '../game/worldClock.ts';
import type { Wonder } from '../game/wonders.ts';
import type { Book } from './book.ts';
import { bondsIn, countOf, type Bond } from './bonds.ts';
import { canPay, isCurse, type Curse } from './curses.ts';
import { bonds as asked } from './on.ts';
import { CAST, COST, type Cast } from './elements.ts';
import { FAMILIES, HEARTS, HEART_OF, PLACES, TIERS, familyOf, isRune, placeOf, runeOf, type Family, type Heart, type Place, type Rune } from './runes.ts';

export interface Build { worn: Partial<Record<Place, Family>>; tier: Partial<Record<Rune, number>>; heart: Heart; open: Cast[]; /** The runes that the worn relics are, and how great (game/relics.ts). */ relics: readonly (readonly [Rune, number])[]; /** The wonders in the weapon in hand, and how great each is (game/wonders.ts). */ wonders: readonly (readonly [Wonder, number])[]; bonds: readonly Bond[]; curses: readonly Curse[] }
export const build: Build = { worn: {}, tier: {}, heart: 'beast', open: [...CAST], relics: [], wonders: [], bonds: [], curses: [] };
export const bonded = (b: Bond) => build.bonds.includes(b);
export const cursed = (c: Curse) => build.curses.includes(c);

/** How great the rune of `f` in place `p` is, 1 to 3; 0 when another is worn there or none. */
export const wears = (f: Family, p: Place) => (build.worn[p] === f ? Math.min(TIERS, (build.tier[runeOf(f, p)] ?? 1) + (build.relics.some(([r]) => r === runeOf(f, p)) ? 1 : 0)) : 0);
export function wear(f: Family, p: Place, tier = build.tier[runeOf(f, p)] ?? 1) { build.worn[p] = f; build.tier = { ...build.tier, [runeOf(f, p)]: tier }; }

/** The player's book (book.ts), as the fight reads it. */
export function putOn(b: Book) {
  build.worn = Object.fromEntries(Object.entries(b.worn).map(([p, r]) => [p, familyOf(r!)]));
  build.tier = b.owned;
  build.heart = b.heart ?? 'beast';
  build.open = b.open;
  build.bonds = bondsIn(countOf(build.worn, build.tier));
  build.curses = asked.on ? b.curses ?? [] : [];
}

/** The two won from the bosses last longer: there is a flight in one, and a walk in the other. */
export const awakeMs = (h: Heart) => (h === 'dragon' || h === 'giant' ? 20000 : 15000);
/** The Heart awake now, or null. */
export const awake: { heart: Heart | null; until: number; from: number } = { heart: null, until: 0, from: 0 };
export const woken = (h?: Heart) => awake.heart !== null && worldNow() < awake.until && (!h || awake.heart === h);
/** The elements they cannot pay for, in mana or in blood: an awakened Heart casts for nothing. */
export const dryFor = (s: Parameters<typeof canPay>[0]) => (woken() ? [] : CAST.filter((e) => !canPay(s, COST[e].quick)));

/** `?powers=steel` wears a whole family; `?powers=steel-blow,wild-dodge,dragon` what it names, a Heart too. For trying one before it is found. */
export function wearNamed(names: string) {
  for (const n of names.split(',')) {
    if ((FAMILIES as readonly string[]).includes(n)) { for (const p of PLACES) wear(n as Family, p); build.heart = HEART_OF[n as Family]; }
    if ((HEARTS as readonly string[]).includes(n)) build.heart = n as Heart;
    if (isRune(n)) wear(familyOf(n), placeOf(n));
    if (asked.on && isCurse(n)) build.curses = [...build.curses, n];
  }
  build.bonds = bondsIn(countOf(build.worn, build.tier));
}
