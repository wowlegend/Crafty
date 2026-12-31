// book.ts: what a player has of the powers, as the save keeps it: the elements, the runes found and worn, the Heart, and the choices
// a level has given and nobody has made yet. Pure: what comes at which level, what a choice offers, and what an old save's talents turn into.
import { CAST, type Cast } from './elements.ts';
import { bondsIn, countOf, isBond, placed, type Bond } from './bonds.ts';
import { CURSED_FROM, CURSED_ONE_IN, CURSES, MOST_CURSES, isCurse, type Curse } from './curses.ts';
import { bonds as asked } from './on.ts';
import { FAMILIES, HEARTS, HEART_OF, PLACES, TIERS, WAKES, familyOf, isRune, placeOf, runeOf, type Family, type Heart, type Place, type Rune } from './runes.ts';

/** One of three that are offered: a rune, or now and then one with a price. */
export type Choice = Rune | Curse;
/** What is worn, whole: it is laid aside and taken up again as one. */
export interface Outfit { worn: Partial<Record<Place, Rune>>; heart: Heart | null }

export interface Book {
  /** The elements in hand. */
  open: Cast[];
  owned: Partial<Record<Rune, number>>;
  worn: Partial<Record<Place, Rune>>;
  heart: Heart | null;
  /** Hearts won, beside the beast's and those that three runes wake. */
  won: Heart[];
  /** Choices not yet made: each for a place that has just opened, or for any. The first is the one that is offered. */
  owed: (Place | 'any')[];
  /** What the first of them offers, so that closing the page and coming back is not a new throw of the dice. */
  offer: Choice[] | null;
  /** The runes with a price that are on the player. */
  curses?: Curse[];
  /** The other way of fighting, kept beside the one that is worn. */
  aside?: Outfit;
  /** The bonds that have ever woken: there are ten to find. */
  known?: Bond[];
  /** An old save's talents, tiers and points as they were, in case a build from before ever opens this one. */
  was?: Record<string, unknown>;
}
export const newBook = (): Book => ({ open: ['fire'], owned: {}, worn: {}, heart: 'beast', won: [], owed: [], offer: null });

/** The level each element comes at, and the one that opens each place, with a choice of three for it. */
export const ELEMENT_AT: Readonly<Record<Cast, number>> = Object.freeze({ fire: 1, frost: 2, storm: 3, void: 5 });
export const PLACE_AT: Readonly<Record<Place, number>> = Object.freeze({ spell: 2, heavy: 3, dodge: 4, blow: 5, guard: 6, great: 7, kill: 8 });
export const isOpen = (p: Place, level: number) => level >= PLACE_AT[p];

/** How many choices can be made now. An old save of level 1 may be owed one before any place is open: it waits for the first. */
export const choicesNow = (b: Book, level: number) => (b.owed[0] !== 'any' || PLACES.some((p) => isOpen(p, level)) ? b.owed.length : 0);

/** How many runes of each family are worn, and so which Hearts can wake. */
export function heartsOf(b: Book): Heart[] {
  const n = countsOf(b);
  return HEARTS.filter((h) => h === 'beast' || b.won.includes(h) || FAMILIES.some((f) => HEART_OF[f] === h && n[f] >= WAKES));
}
export const countsOf = (b: Pick<Book, 'worn' | 'owned'>) => countOf(placed(b.worn), b.owned);
/** The bonds awake in what is worn. */
export const bondsOf = (b: Pick<Book, 'worn' | 'owned'>): Bond[] => bondsIn(countsOf(b));

/** Writes down the bonds that are awake: once found, they stay found. */
const found = (b: Book): Book => { const more = bondsOf(b).filter((x) => !b.known?.includes(x)); return more.length ? { ...b, known: [...(b.known ?? []), ...more] } : b; };
/** A Heart whose runes are out goes; another that three runes still wake is worn in its place, or the beast. */
const settle = (b: Book): Book => {
  const left = heartsOf(b);
  return b.heart && !left.includes(b.heart) ? { ...b, heart: left.find((h) => h !== 'beast' && !b.won.includes(h)) ?? 'beast' } : b;
};
export function wearRune(b: Book, place: Place, rune: Rune | null): Book {
  const worn = { ...b.worn };
  if (rune && (placeOf(rune) !== place || !b.owned[rune])) return b;
  if (rune) worn[place] = rune; else delete worn[place];
  const before = heartsOf(b), next = { ...b, worn }, woken = heartsOf(next).find((h) => !before.includes(h));
  // Three of a family wake its Heart, and it is the one you meant; but one won from a boss was put on by hand, and stays until another is.
  return found(settle(woken && !(b.heart && b.won.includes(b.heart)) ? { ...next, heart: woken } : next));
}
export const wearHeart = (b: Book, heart: Heart): Book => (heartsOf(b).includes(heart) ? { ...b, heart } : b);

/** A Heart won from a boss: kept for good. It is worn by choice, so nothing changes in the hand. */
export const winHeart = (b: Book, heart: Heart): Book => (b.won.includes(heart) ? b : { ...b, won: [...b.won, heart] });

/** A rune found or taken: a second copy makes it greater. It goes into its place at once if the place is open and bare. */
export function gain(b: Book, rune: Rune, level: number, tiers = 1): Book {
  const had = b.owned[rune] ?? 0, next = { ...b, owned: { ...b.owned, [rune]: Math.min(TIERS, had + tiers) } }, p = placeOf(rune);
  if (isOpen(p, level) && !next.worn[p]) return wearRune(next, p, rune);
  // Made as great as it gets where it is worn, it counts for two, and may wake what one did not.
  return next.worn[p] === rune ? wearRune(next, p, rune) : next;
}

/** What levels `from` + 1 to `to` give. A rune that was found or taken before its place opened goes in as it does. */
export function atLevel(b: Book, from: number, to: number): Book {
  const open = CAST.filter((e) => b.open.includes(e) || to >= ELEMENT_AT[e]), owed = [...b.owed];
  let next = b;
  for (let l = from + 1; l <= to; l++) {
    const p = PLACES.find((x) => PLACE_AT[x] === l);
    if (p) owed.push(p); else if (l > PLACE_AT.kill) owed.push('any');
    const [kept] = p && !next.worn[p] ? FAMILIES.map((f) => runeOf(f, p)).filter((r) => b.owned[r]).sort((x, y) => b.owned[y]! - b.owned[x]!) : [];
    if (p && kept) next = wearRune(next, p, kept);
  }
  return { ...next, open, owed };
}

/** A choice of runes from the world itself: for any open place, or for the first one while none is open yet. */
export const owe = (b: Book, level: number): Book => ({ ...b, owed: [...b.owed, PLACES.some((p) => isOpen(p, level)) ? 'any' : 'spell'] });

/** Three runes for the first choice that is owed: for its place, or for any open place, never one that can grow no further. */
export function offerOf(b: Book, level: number, random: () => number = Math.random): Choice[] {
  const what = b.owed[0];
  if (!what) return [];
  const places = what === 'any' ? PLACES.filter((p) => isOpen(p, level)) : [what];
  const left = places.flatMap((p) => FAMILIES.map((f) => runeOf(f, p))).filter((r) => (b.owned[r] ?? 0) < TIERS);
  // One of the three likes what you already are; the rest are open.
  const mine = FAMILIES.map((f) => [f, PLACES.filter((p) => b.worn[p] && familyOf(b.worn[p]!) === f).length] as const).sort((x, y) => y[1] - x[1])[0];
  const out: Rune[] = [], take = (from: Rune[]) => { const pool = from.filter((r) => !out.includes(r)); if (pool.length) out.push(pool[Math.floor(random() * pool.length)]); };
  if (mine[1] > 0) take(left.filter((r) => familyOf(r) === mine[0]));
  // And one would wake something, where any would.
  if (asked.on && !out.some((r) => stirs(b, r, level))) take(left.filter((r) => stirs(b, r, level)));
  for (let i = 0; i < 12 && out.length < Math.min(3, left.length); i++) {
    // Not two of one family while others are left, nor two of one place where there is a choice of places.
    const fresh = left.filter((r) => !out.some((o) => familyOf(o) === familyOf(r)) && (places.length < 3 || !out.some((o) => placeOf(o) === placeOf(r))));
    take(fresh.length ? fresh : left);
  }
  if (!asked.on || level < CURSED_FROM || out.length < 3 || (b.curses?.length ?? 0) >= MOST_CURSES || random() >= 1 / CURSED_ONE_IN) return out;
  const curses = CURSES.filter((c) => !b.curses?.includes(c));
  return [out[0], out[1], curses[Math.floor(random() * curses.length)]];
}

/** What nobody has the use of who bears `curses`: with Planted Feet there is no dodge, nor what a dodge does. */
export const idleUnder = (curses: readonly Curse[] | undefined, x: Rune | Bond) => !!curses?.includes('rooted') && (x === 'pull-wild' || (isRune(x) && placeOf(x) === 'dodge'));
/** What taking one would change of what is awake: the Heart and the bonds it wakes, what it puts to sleep, and the rune whose place it takes; and `idle`,
 *  what would do nothing because of a price. */
export interface Stir { heart: Heart | null; wakes: Bond[]; sleeps: Bond[]; instead: Rune | null; idle?: (Rune | Bond)[] }
export function stirOf(b: Book, c: Choice, level: number): Stir {
  const s = wakesOf(b, c, level), idle = (isCurse(c) ? [...Object.values(b.worn), ...bondsOf(b)] : [c, ...s.wakes]).filter((x) => idleUnder(isCurse(c) ? [c] : b.curses, x));
  return idle.length ? { ...s, wakes: s.wakes.filter((x) => !idle.includes(x)), idle } : s;
}
function wakesOf(b: Book, c: Choice, level: number): Stir {
  if (isCurse(c)) return { heart: null, wakes: [], sleeps: [], instead: null };
  const next = choose({ ...b, offer: [c] }, c, level), was = bondsOf(b), now = bondsOf(next), hearts = heartsOf(b), { heart } = next, old = b.worn[placeOf(c)];
  return { heart: heart && !hearts.includes(heart) ? heart : null, wakes: now.filter((x) => !was.includes(x)), sleeps: was.filter((x) => !now.includes(x)), instead: old && old !== c && next.worn[placeOf(c)] === c ? old : null };
}
const stirs = (b: Book, r: Rune, level: number) => { const s = stirOf(b, r, level); return !!s.heart || s.wakes.length > 0; };
/** The first choice, with its three runes thrown if they are not yet. A place whose runes are all as great as they get gives none. */
export function offered(b: Book, level: number, random?: () => number): Book {
  if (b.offer || !choicesNow(b, level)) return b;
  const offer = offerOf(b, level, random);
  return offer.length ? { ...b, offer } : offered({ ...b, owed: b.owed.slice(1) }, level, random);
}
/** One of the three is taken, and worn: what was in its place is kept, and goes back in with a press. */
export function choose(b: Book, rune: Choice, level: number): Book {
  if (!b.offer?.includes(rune)) return b;
  if (isCurse(rune)) return { ...b, owed: b.owed.slice(1), offer: null, curses: [...(b.curses ?? []), rune] };
  const next = gain({ ...b, owed: b.owed.slice(1), offer: null }, rune, level), p = placeOf(rune);
  return isOpen(p, level) ? wearRune(next, p, rune) : next;
}

/** One with a price goes back into the ground, and the choice it took is there to be made again. */
export function layDown(b: Book, curse: Curse, level: number): Book {
  if (!b.curses?.includes(curse)) return b;
  return owe({ ...b, curses: b.curses.filter((c) => c !== curse) }, level);
}

/** A second way to fight out of the runes that are owned: the families there is most of that is not worn, and the rest where nothing else fits. */
export function otherWay(b: Book, level: number): Outfit {
  const spare = (f: Family) => PLACES.filter((p) => isOpen(p, level) && b.owned[runeOf(f, p)] && b.worn[p] !== runeOf(f, p)).length;
  const order = [...FAMILIES].sort((x, y) => spare(y) - spare(x));
  let out: Book = { ...b, worn: {}, heart: 'beast' };
  for (const p of PLACES.filter((x) => isOpen(x, level))) { const f = order.find((x) => b.owned[runeOf(x, p)]); if (f) out = wearRune(out, p, runeOf(f, p)); }
  return { worn: out.worn, heart: out.heart };
}
/** What is worn and what is laid aside change places. The first time, a second way is made of what is owned. */
export function swap(b: Book, level: number): Book {
  const on = b.aside ?? otherWay(b, level);
  return found(settle({ ...b, worn: on.worn, heart: on.heart, aside: { worn: b.worn, heart: b.heart } }));
}

/**
 * An old save's powers as a book: every element it could cast (all four, which any old save had from its first minutes), a choice of three
 * for every talent rank, spent or not, and the places its level has opened. Nothing it had is worth less.
 */
export function fromOld(level: number, talents: Record<string, number> | null | undefined, points: number): Book {
  const ranks = Object.values(talents ?? {}).reduce((n, r) => n + Math.max(0, Math.floor(Number(r) || 0)), 0) + Math.max(0, Math.floor(Number(points) || 0));
  const b = atLevel(newBook(), 1, Math.max(1, Math.floor(level) || 1));
  const extra = Math.max(0, ranks - b.owed.length);
  return { ...b, open: [...CAST], owed: [...b.owed, ...Array.from({ length: extra }, () => 'any' as const)], was: { talents: talents ?? {}, points } };
}

/** What a book has had since the bonds came. */
function more(r: Record<string, unknown>, wornIn: (raw: unknown, into: Book['worn']) => Book['worn'], heartIn: (h: unknown) => Heart): Partial<Book> {
  const curses = list(r.curses, CURSES).slice(0, MOST_CURSES), known = Array.isArray(r.known) ? [...new Set(r.known.filter(isBond))] : [], aside = r.aside as Record<string, unknown> | null | undefined;
  return { ...(curses.length && { curses }), ...(known.length && { known }), ...(aside && typeof aside === 'object' && { aside: { worn: wornIn(aside.worn, {}), heart: heartIn(aside.heart) } }) };
}
const list = <T extends string>(v: unknown, of: readonly T[]): T[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is T => (of as readonly unknown[]).includes(x)))] : []);
/** A saved book as this build can hold it, or null when there is none. */
export function liveBook(raw: unknown): Book | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>, owned: Book['owned'] = {}, worn: Book['worn'] = {};
  for (const [k, v] of Object.entries((r.owned ?? {}) as object)) if (isRune(k) && Number(v) >= 1) owned[k] = Math.min(TIERS, Math.floor(Number(v)));
  const wornIn = (raw: unknown, into: Book['worn']) => { for (const p of PLACES) { const w = (raw as Record<string, unknown> | undefined)?.[p]; if (typeof w === 'string' && isRune(w) && placeOf(w) === p && owned[w]) into[p] = w; } return into; };
  const heartIn = (h: unknown): Heart => ((HEARTS as readonly unknown[]).includes(h) ? (h as Heart) : 'beast');
  wornIn(r.worn, worn);
  const owed = Array.isArray(r.owed) ? r.owed.filter((x): x is Place | 'any' => x === 'any' || (PLACES as readonly unknown[]).includes(x)).slice(0, 99) : [];
  const offer = Array.isArray(r.offer) ? r.offer.filter((x): x is Choice => isRune(x) || isCurse(x)) : [];
  const open = list(r.open, CAST);
  const b: Book = {
    open: open.includes('fire') ? open : ['fire', ...open], owned, worn, won: list(r.won, HEARTS), owed, offer: owed.length && offer.length ? offer : null,
    heart: heartIn(r.heart), ...more(r, wornIn, heartIn), ...(r.was && typeof r.was === 'object' ? { was: r.was as Record<string, unknown> } : {}),
  };
  return settle(b);
}
