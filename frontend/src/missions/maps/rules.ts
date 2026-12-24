// rules.ts — the Pirate's Three Maps as a record, pure, as missions/pup/rules.ts is: every event may come at any time and in
// any order, and sets what it proves, so no save can be stuck and nothing won is ever lost.
//
// The record: { heard, seen, wreck, crews, m1, eyes, m2, ghost, bottle, m3, island, digs, dig, done, hoards, sail }. `m1` to `m3` are the
// three pieces of the map: the wreck's, Skull Rock's and the ghost ship's. `crews` has a bit for each strongbox whose guards have
// fallen, `eyes` has a bit for each lit eye, `ghost` counts the
// blows she has taken, `bottle` is where she left hers (in the sea's frame), `hoards` a bit for each secret island's chest.

import type { Line } from '../../i18n/i18n.ts';

const FLAGS = ['heard', 'seen', 'wreck', 'm1', 'm2', 'm3', 'island', 'dig', 'done'] as const;
type Flag = typeof FLAGS[number];
export interface At { readonly x: number; readonly z: number }
export type MapsStory = Readonly<Record<Flag, boolean> & { crews: number; eyes: number; ghost: number; bottle: At | null; digs: number; hoards: number; sail: number }>;

/** Blows that sink the ghost ship, spades of sand to the treasure, and the secret islands. */
export const BLOWS = 5, DIGS = 3, HOARDS = 5;
const BOTH_EYES = 3, BOTH_CREWS = 3, ALL_HOARDS = 2 ** HOARDS - 1;
/** A bottle floats on the sea: no further than this from its middle, metres. */
const SEA_M = 470;

export const FRESH: MapsStory = Object.freeze({
  ...Object.fromEntries(FLAGS.map((f) => [f, false])) as Record<Flag, false>, crews: 0, eyes: 0, ghost: 0, bottle: null, digs: 0, hoards: 0, sail: 0,
});

const whole = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) > 0 ? Math.min(v as number, max) : 0);
function afloat(v: unknown): At | null {
  const { x, z } = (v ?? {}) as { x?: unknown; z?: unknown };
  return Number.isFinite(x) && Number.isFinite(z) && Math.hypot(x as number, z as number) < SEA_M ? { x: Math.round(x as number), z: Math.round(z as number) } : null;
}

/** A story from a save or a friend: anything may stand in it. */
export function sanitize(raw: { readonly [K in keyof MapsStory]?: unknown } | null | undefined): MapsStory {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...FRESH };
  const s = {} as { -readonly [K in keyof MapsStory]: MapsStory[K] };
  for (const f of FLAGS) s[f] = raw[f] === true;
  s.crews = Number.isInteger(raw.crews) ? (raw.crews as number) & BOTH_CREWS : 0;
  s.eyes = Number.isInteger(raw.eyes) ? (raw.eyes as number) & BOTH_EYES : 0;
  s.ghost = whole(raw.ghost, BLOWS);
  s.bottle = afloat(raw.bottle);
  s.digs = whole(raw.digs, DIGS);
  s.hoards = Number.isInteger(raw.hoards) ? (raw.hoards as number) & ALL_HOARDS : 0;
  s.sail = whole(raw.sail, HOARDS);
  if (s.done) s.dig = true;
  if (s.dig) s.digs = DIGS;
  if (s.digs) s.island = true;
  if (s.island) s.m1 = s.m2 = s.m3 = true;
  if (s.m1) s.wreck = true;
  if (s.m2) s.eyes = BOTH_EYES;
  if (s.m3) s.ghost = BLOWS;
  if (s.wreck || s.eyes || s.ghost) s.seen = true;
  if (s.seen) s.heard = true;
  return s;
}

/** Whether the three pieces are together, and the map shows the way. */
export const joined = (s: MapsStory) => s.m1 && s.m2 && s.m3;

export type Piece = 'wreck' | 'skull' | 'reef';
export const PIECES: readonly Piece[] = Object.freeze(['wreck', 'skull', 'reef'] as const);
const WON: Record<Piece, 'm1' | 'm2' | 'm3'> = { wreck: 'm1', skull: 'm2', reef: 'm3' };
export const has = (s: MapsStory, piece: Piece) => s[WON[piece]];
/** The strongboxes that are watched, and whether those who watched one have fallen. */
export type Watched = Exclude<Piece, 'reef'>;
const CREW_BIT: Record<Watched, number> = { wreck: 1, skull: 2 };
export const cleared = (s: MapsStory, where: Watched) => !!(s.crews & CREW_BIT[where]);

/** The suits of sails the player has: her own, and one for each hoard found. */
export const suits = (s: MapsStory): number[] => [0, 1, 2, 3, 4, 5].filter((n) => !n || s.hoards & (1 << (n - 1)));
const set = (s: MapsStory, flag: Flag): MapsStory => (s[flag] ? s : { ...s, [flag]: true });

export function step(s: MapsStory, event: string, arg?: unknown): MapsStory {
  switch (event) {
    case 'heard': return set(s, 'heard');
    case 'seen': return s.seen ? s : { ...s, heard: true, seen: true };
    case 'wreck': return s.wreck ? s : { ...s, heard: true, seen: true, wreck: true };
    case 'eye': {
      if (arg !== 0 && arg !== 1) return s;
      const eyes = s.eyes | (1 << arg);
      return eyes === s.eyes ? s : { ...s, heard: true, seen: true, eyes };
    }
    case 'clear': return (arg === 'wreck' || arg === 'skull') && !cleared(s, arg) ? { ...s, crews: s.crews | CREW_BIT[arg] } : s;
    case 'blow': {
      if (s.ghost >= BLOWS) return s;
      const ghost = s.ghost + 1;
      return { ...s, heard: true, seen: true, ghost, bottle: ghost >= BLOWS ? afloat(arg) : null };
    }
    case 'piece': {
      if (arg === 'wreck') return s.wreck ? set(s, 'm1') : s;
      if (arg === 'skull') return s.eyes === BOTH_EYES ? set(s, 'm2') : s;
      return arg === 'reef' && s.ghost >= BLOWS ? set(s, 'm3') : s;
    }
    case 'island': return joined(s) ? set(s, 'island') : s;
    case 'dig': {
      if (!joined(s) || s.dig) return s;
      const digs = s.digs + 1, dig = digs >= DIGS;
      // Where the giant's own story has come (missions/giant), waking it is the end of this one and the start of that.
      return { ...s, island: true, digs, dig, done: s.done || (dig && arg === 'giant') };
    }
    case 'chest': return s.dig ? set(s, 'done') : s;
    case 'hoard': {
      if (!Number.isInteger(arg) || (arg as number) < 0 || (arg as number) >= HOARDS || s.hoards & (1 << (arg as number))) return s;
      return { ...s, hoards: s.hoards | (1 << (arg as number)), sail: (arg as number) + 1 };
    }
    case 'sail': return suits(s).includes(arg as number) && s.sail !== arg ? { ...s, sail: arg as number } : s;
    default: return s;
  }
}

/** The next step's line key, with the piece the player is after (`piece`) and whether something bars the way to it (`barred`),
 *  or null when nothing is left to say. */
export function objective(s: MapsStory, piece: Piece | null = null, barred = false): Line | null {
  const go = <Step extends string>(key: Step) => `mission.maps.go.${key}` as const;
  if (s.done) return s.hoards === ALL_HOARDS ? null : go('secrets');
  if (joined(s)) return go(!s.island ? 'sleeper' : !s.dig ? (s.digs ? 'deeper' : 'dig') : 'chest');
  if (!s.seen) return go('captain');
  switch (piece ?? PIECES.find((p) => !has(s, p))) {
    case 'wreck': return go(!s.wreck ? 'hull' : barred ? 'crew' : 'box');
    case 'skull': return go(!s.eyes ? 'eyes' : s.eyes !== BOTH_EYES ? 'eye' : barred ? 'bones' : 'cave');
    default: return go(s.ghost >= BLOWS ? 'bottle' : s.ghost ? 'duel' : 'ghost');
  }
}
