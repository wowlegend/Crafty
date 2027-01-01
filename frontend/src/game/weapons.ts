// weapons.ts — every weapon a crate can hold, how each kind fights, and the giant two of the same are forged into.
//
// A weapon is its STYLE (how it moves: reach, arc, pace, the held heavy), its RARITY (how hard it hits) and, from
// uncommon up, an ART (the one thing only it does; combat/weaponArts.js). Its name is its inventory key and its equipment
// value, like every other item. Pure: no store, React or THREE. The smith's own line (sword, Stone, Iron, Diamond) keeps
// its numbers in game/equipment.js and swings as a plain sword.
const deg = (d: number) => (d * Math.PI) / 180;

/** The crate's rarities, plainest first (the interface's RARITY_ORDER holds these and the smith's epic). */
export const CRATE_RARITIES = Object.freeze(['common', 'uncommon', 'rare', 'legendary', 'mythic'] as const);
export type Rarity = (typeof CRATE_RARITIES)[number];

export type Style = 'sword' | 'knives' | 'spear' | 'axe' | 'great' | 'hammer';
/** The one thing only this weapon does (arms/strike.ts). */
export type Art = 'snare' | 'longreach' | 'sunder' | 'execute' | 'burn' | 'gust' | 'chill' | 'leech' | 'chain' | 'sunwave' | 'upheaval' | 'freeze';
/** The hand's move for a swing (render/handPose.js). */
export type Cut = 'across' | 'back' | 'down' | 'thrust' | 'slam';

interface Blow { mult: number; staggerMs: number; shove: number; landMs: number }
/**
 * A full charge. Each kind has the measures it needs and no others: a line has no arc and a ring round a point ahead no
 * reach, so whoever reads one asks its `kind` first.
 */
type Kind<K extends string, Measures> = K extends string ? { kind: K } & Measures : never;
export type Heavy = Blow & (
  | Kind<'cleave' | 'whirl', { reach: number; arcRad: number }>
  | Kind<'flurry', { reach: number; arcRad: number; blows: number; everyMs: number }>
  | Kind<'skewer' | 'throw', { reach: number; width: number }>
  | Kind<'quake', { ahead: number; radius: number }>);
/** A heavy as STYLES writes it: degrees, and the reach over the weapon's own (a throw's is its flight). */
type HeavyRow = Heavy extends infer H ? H extends { arcRad: number } ? Omit<H, 'arcRad'> & { arc: number } : H : never;

interface StyleRow {
  reach: number; arc: number; cooldownMs: number; windowMs: number; recoveryMs: number; landMs: number;
  hits: number[]; shove: number; finisherArc: number; finisherShove: number; swingS: number; finisherS: number; cuts: Cut[];
  staggers?: number;
  heavy: HeavyRow;
}

/** A weapon a crate can hold, and the giant two of it make: their names are their keys in the bag. */
export type WeaponName = (typeof ROWS)[number][0];
export type GiantName = `${typeof GIANT_PREFIX}${WeaponName}`;

export interface Weapon {
  name: WeaponName | GiantName;
  /** Its model, icon and lines. */
  slug: string;
  style: Style;
  rarity: Rarity;
  art: Art | null;
  /** The colour a swing leaves. */
  trail: string;
  giant: boolean;
  /** A giant: the weapon two of it were forged from. */
  of?: WeaponName;
  base: number;
  stats: Readonly<{ strength: number; agility: number }>;
  resale: number;
}

/** One step of the string, as it lands. */
export interface Shape { arcRad: number; damageMult: number; shoveMult: number; finisher: boolean }
/** One step of the string, as the hand draws it. */
export interface Sweep { cut: Cut; dir: 1 | -1; durationS: number; widthMult: number }
export interface Moves {
  /** How many times as hard as its kind it hits: a giant's. */
  might: number;
  style: Style; name: string | null; art: Art | null; giant: boolean; rarity: Rarity | null; trail: string | null;
  steps: number; reach: number; cooldownMs: number; windowMs: number; recoveryMs: number; landMs: number; staggerMs: number;
  /** By step, from 1; [0] is the first again. */
  shapes: readonly Shape[];
  sweeps: readonly Sweep[];
  heavy: Heavy;
}

/**
 * How each kind of weapon swings. Times are ms on the real clock, distances metres, arcs degrees across.
 *   hits     the damage of each step of the string, x the weapon's own; its length is the string's, its last the finisher
 *   landMs   from the press to the blow, so a hammer's lands when the hammer does
 *   cuts     the hand's move for each step (render/handPose.js), and `swingS` how long it takes
 *   heavy    what a full charge throws (combat/weaponArts.js)
 */
const STYLES: Record<Style, StyleRow> = {
  sword: {
    reach: 4.5, arc: 90, cooldownMs: 300, windowMs: 650, recoveryMs: 500, landMs: 0, hits: [1, 1, 1.5], shove: 1,
    finisherArc: 140, finisherShove: 2, swingS: 0.2, finisherS: 0.28, cuts: ['across', 'back', 'down'],
    heavy: { kind: 'cleave', mult: 2, reach: 0.3, arc: 130, staggerMs: 800, shove: 2.5, landMs: 0 },
  },
  knives: {
    reach: 3.9, arc: 100, cooldownMs: 180, windowMs: 520, recoveryMs: 380, landMs: 0, hits: [0.6, 0.6, 0.6, 0.6, 1.4], shove: 0.5,
    finisherArc: 130, finisherShove: 1.4, swingS: 0.14, finisherS: 0.2, cuts: ['across', 'back', 'across', 'back', 'down'],
    heavy: { kind: 'flurry', mult: 0.7, blows: 5, everyMs: 75, reach: 0.4, arc: 130, staggerMs: 500, shove: 0.4, landMs: 0 },
  },
  spear: {
    reach: 6.8, arc: 32, cooldownMs: 360, windowMs: 720, recoveryMs: 560, landMs: 70, hits: [1.15, 1.15, 1.8], shove: 1.3,
    finisherArc: 48, finisherShove: 2.6, swingS: 0.24, finisherS: 0.32, cuts: ['thrust', 'thrust', 'thrust'],
    heavy: { kind: 'skewer', mult: 2.3, reach: 5.2, width: 1.5, staggerMs: 700, shove: 3, landMs: 110 },
  },
  axe: {
    reach: 4.6, arc: 120, cooldownMs: 430, windowMs: 820, recoveryMs: 660, landMs: 80, hits: [1.4, 1.4, 2.2], shove: 1.6,
    finisherArc: 150, finisherShove: 2.6, swingS: 0.28, finisherS: 0.36, cuts: ['across', 'back', 'slam'],
    heavy: { kind: 'throw', mult: 1.7, reach: 13, width: 1.7, staggerMs: 500, shove: 1.6, landMs: 90 },
  },
  great: {
    reach: 5.8, arc: 135, cooldownMs: 620, windowMs: 1050, recoveryMs: 820, landMs: 120, hits: [2.1, 2.9], shove: 2.2,
    finisherArc: 170, finisherShove: 3.4, swingS: 0.36, finisherS: 0.46, cuts: ['across', 'back'],
    heavy: { kind: 'whirl', mult: 3.4, reach: 0.6, arc: 360, staggerMs: 900, shove: 3.6, landMs: 160 },
  },
  hammer: {
    reach: 4.7, arc: 110, cooldownMs: 760, windowMs: 1250, recoveryMs: 960, landMs: 190, hits: [2.5, 3.7], shove: 2.6,
    finisherArc: 130, finisherShove: 4, swingS: 0.42, finisherS: 0.5, cuts: ['slam', 'slam'], staggers: 650,
    heavy: { kind: 'quake', mult: 3.6, ahead: 2.2, radius: 5.5, staggerMs: 1200, shove: 4, landMs: 230 },
  },
};

// Per rarity: the blow before strength, what it adds to the player's stats, and what the merchant pays for a spare.
const RARITY: Record<Rarity, { base: number; stats: { strength: number; agility: number }; resale: number }> = {
  common: { base: 16, stats: { strength: 4, agility: 3 }, resale: 8 },
  uncommon: { base: 23, stats: { strength: 6, agility: 4 }, resale: 15 },
  rare: { base: 33, stats: { strength: 10, agility: 6 }, resale: 35 },
  legendary: { base: 45, stats: { strength: 13, agility: 9 }, resale: 110 },
  mythic: { base: 54, stats: { strength: 17, agility: 12 }, resale: 300 },
};

// name, slug (its model, icon and lines), style, rarity, art, the trail a swing leaves
const ROWS = [
  ['Militia Sword', 'militia-sword', 'sword', 'common', null, '#C9D3DC'],
  ['Twin Knives', 'twin-knives', 'knives', 'common', null, '#D9E2E8'],
  ['Hunting Spear', 'hunting-spear', 'spear', 'common', null, '#E8D9B4'],
  ['Wood Axe', 'wood-axe', 'axe', 'common', null, '#C9D3DC'],
  ['Bramble Blade', 'bramble-blade', 'sword', 'uncommon', 'snare', '#93DB7A'],
  ["Watchman's Pike", 'watchmans-pike', 'spear', 'uncommon', 'longreach', '#FFD492'],
  ["Mason's Maul", 'masons-maul', 'hammer', 'uncommon', 'sunder', '#D8CDBB'],
  ['Reaver', 'reaver', 'axe', 'uncommon', 'execute', '#FF8A7A'],
  ['Emberbrand', 'emberbrand', 'sword', 'rare', 'burn', '#FF7A3C'],
  ['Galewing Knives', 'galewing-knives', 'knives', 'rare', 'gust', '#BFF3E4'],
  ['Tidepiercer', 'tidepiercer', 'spear', 'rare', 'chill', '#5FD6E8'],
  ['Gravecleaver', 'gravecleaver', 'great', 'rare', 'leech', '#C8A0FF'],
  ['Stormcaller', 'stormcaller', 'sword', 'legendary', 'chain', '#A9CBFF'],
  ['Sunsplitter', 'sunsplitter', 'great', 'legendary', 'sunwave', '#FFC23D'],
  ['Worldbreaker', 'worldbreaker', 'hammer', 'legendary', 'upheaval', '#FF6A2A'],
  ['Everfrost', 'everfrost', 'sword', 'mythic', 'freeze', '#BFF4FF'],
] as const satisfies readonly (readonly [name: string, slug: string, style: Style, rarity: Rarity, art: Art | null, trail: string])[];

/** The frost Everfrost lets go (game/frost.js): how far it reaches, how long it holds, and the giant's. */
export const FROST = Object.freeze({
  plain: Object.freeze({ radius: 14, holdMs: 4500 }),
  giant: Object.freeze({ radius: 28, holdMs: 7000 }),
});

export const GIANT_PREFIX = 'Giant ';
/** How far any weapon can be made stronger, as far as the dark has steps (game/dark.ts), and what each of them adds to its blow. */
export const TEMPER_MAX = 20;
export const TEMPER_STEP = 0.1;
/** A blow of `base` from a weapon that is `plus` stronger. */
export const tempered = (base: number, plus = 0) => Math.round(base * (1 + TEMPER_STEP * Math.min(TEMPER_MAX, Math.max(0, Math.floor(plus) || 0))));

const PLAIN: Record<string, Weapon & { readonly name: WeaponName }> = {};
for (const [name, slug, style, rarity, art, trail] of ROWS) {
  const r = RARITY[rarity];
  PLAIN[name] = Object.freeze({ name, slug, style, rarity, art, trail, giant: false, base: r.base, stats: Object.freeze({ ...r.stats }), resale: r.resale });
}

// A giant is slower and longer, and hits harder for it: a little more damage a second than one of its two, and a mythic's
// far more.
const GIANT = { reach: 1.1, arc: 25, slow: 1.3, dps: 1.12, mythicDps: 1.7, shove: 1.6 };

const WEAPONS: Record<string, Weapon> = { ...PLAIN };
for (const w of Object.values(PLAIN)) {
  const name: GiantName = `${GIANT_PREFIX}${w.name}`;
  WEAPONS[name] = Object.freeze({ ...w, name, giant: true, of: w.name, resale: w.resale * 3 });
}
Object.freeze(WEAPONS);

/** Every weapon by name, the giants included. */
export const weaponByName = (name: string | null | undefined): Weapon | null => (name && Object.hasOwn(WEAPONS, name) ? WEAPONS[name] : null);
/** The weapons a crate can hold, in the order of their rarity. */
export const CRATE_WEAPONS = Object.freeze(Object.values(PLAIN));
export const ALL_WEAPONS = Object.freeze(Object.values(WEAPONS));
/** The giant two of `name` are forged into, or null for what does not double. */
export const giantOf = (name: string): GiantName | null => (Object.hasOwn(PLAIN, name) ? `${GIANT_PREFIX}${PLAIN[name].name}` : null);

/** The blow of `name` before strength, `plus` stronger; 0 for a name that is not one of these. */
export function weaponBase(name: string | null | undefined, plus = 0): number {
  const w = weaponByName(name);
  return w ? tempered(w.base, plus) : 0;
}

function heavyOf(h: HeavyRow, reach: number, { on, hit }: { on: boolean; hit: number }): Heavy {
  const blow = { mult: h.mult * hit, staggerMs: h.staggerMs, shove: h.shove * (on ? GIANT.shove : 1), landMs: h.landMs * (on ? 1.2 : 1) };
  switch (h.kind) {
    case 'throw': return { ...h, ...blow, reach: h.reach * (on ? 1.2 : 1), width: h.width * (on ? 1.4 : 1) };
    case 'skewer': return { ...h, ...blow, reach: reach + h.reach, width: h.width * (on ? 1.4 : 1) };
    case 'quake': return { ...h, ...blow, radius: h.radius * (on ? 1.35 : 1) };
    default: {
      const { arc, ...rest } = h;
      return { ...rest, ...blow, reach: reach + h.reach, arcRad: Math.min(2 * Math.PI, deg(arc + (on ? GIANT.arc : 0))) };
    }
  }
}

/** One weapon's moves, resolved: what the string (game/meleeString.js), the strike and the hand read. */
function movesOf(styleKey: Style, w: Weapon | null): Moves {
  const s = STYLES[styleKey];
  const on = !!w?.giant;
  const slow = on ? GIANT.slow : 1;
  const hit = on ? slow * (w.rarity === 'mythic' ? GIANT.mythicDps : GIANT.dps) : 1;
  const reach = s.reach + (on ? GIANT.reach : 0) + (w?.art === 'longreach' ? 1.2 : 0);
  const steps = s.hits.length;
  const shapes: Shape[] = [];
  const sweeps: Sweep[] = [];
  for (let i = 1; i <= steps; i++) {
    const last = i === steps;
    shapes.push(Object.freeze({
      arcRad: Math.min(2 * Math.PI, deg((last ? s.finisherArc : s.arc) + (on ? GIANT.arc : 0))),
      damageMult: s.hits[i - 1] * hit,
      shoveMult: (last ? s.finisherShove : s.shove) * (on ? GIANT.shove : 1),
      finisher: last,
    }));
    const cut = s.cuts[i - 1];
    sweeps.push(Object.freeze({ cut, dir: cut === 'back' ? -1 : 1, durationS: (last ? s.finisherS : s.swingS) * (on ? 1.2 : 1), widthMult: last ? 1.5 : 1 }));
  }
  return Object.freeze({
    style: styleKey, might: hit, name: w?.name || null, art: w?.art || null, giant: on, rarity: w?.rarity || null, trail: w?.trail || null,
    steps, reach, cooldownMs: s.cooldownMs * slow, windowMs: s.windowMs * slow, recoveryMs: s.recoveryMs * slow,
    landMs: s.landMs * (on ? 1.2 : 1), staggerMs: s.staggers || 0, shapes: Object.freeze([shapes[0], ...shapes]), sweeps: Object.freeze(sweeps),
    heavy: Object.freeze(heavyOf(s.heavy, reach, { on, hit })),
  });
}

/** How a plain sword, a bare hand or anything not listed here swings. */
export const SWORD_MOVES = movesOf('sword', null);
const MOVES: Record<string, Moves> = Object.fromEntries(Object.values(WEAPONS).map((w) => [w.name, movesOf(w.style, w)]));
/** The moves of the weapon in hand. The same object for the same name, so callers may compare by identity. */
export const weaponMoves = (name: string | null | undefined): Moves => (name && Object.hasOwn(MOVES, name) ? MOVES[name] : SWORD_MOVES);
