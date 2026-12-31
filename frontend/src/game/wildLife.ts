// wildLife.ts: what a beast does with itself while nobody is after it: it grazes, lies down for a while by day, and sleeps most of the night. By its id and
// the leader's clock, so the mind that would walk it off (game/mobBrain.ts) and every friend's picture of it (render/CharacterBody.tsx) agree unasked.
// Whoever comes near wakes it. The dark's own creatures have it the other way round: by day most of those the wild set down lie where they fell, and whoever
// goes softly gets to them before they are up. One bound to a player lies down beside them where they stand a while.
import type { EntityId, Mob } from '../ecs/entity.ts';
import { isCreatureType, isLegend } from './creatureIds.ts';

export type Pastime = 'sleep' | 'graze';

/** It lies, or does not, for so long, seconds; and how likely each is by day and by night. */
const REST_S = 52, BY_DAY = 0.2, BY_NIGHT = 0.86, DOZES = 0.66;
/** The same for its head in the grass, of the time it stands. */
const GRAZE_S = 13, GRAZES = 0.6;
/** Nearer than this and it is up, metres; it lies down again when they are further than that. */
export const WAKES_M = 6.5;
const SETTLES_M = 9.5;
/** Getting up, seconds: its feet are no use to it until then. */
export const RISES_S = 2;
/** An ally lies down where its player has stood so long, seconds; and one that has just fought is on its feet so long. */
const ALLY_S = 14, SORE_S = 12;

const draw = (id: EntityId, k: number, salt: number): number => {
  let h = salt * 0x9e3779b1;
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ k, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/** Which of its stretches of `long` seconds it is in at `t`: every beast's begin at another moment. */
const stretch = (id: EntityId, t: number, long: number) => Math.floor(t / long + draw(id, 0, 1));

/** Beasts, and no people. The four legends come by night to walk their lands (creatures/legendWalk.ts), and lie down only where they are `atHome`. */
export const liesDown = (type: string | undefined, atHome = false): boolean => type === 'cow' || type === 'pig' || isCreatureType(type) && (atHome || !isLegend(type));

/** Whether it would lie at `t`, seconds on the leader's clock. */
export const restsAt = (id: EntityId, t: number, night: boolean): boolean => draw(id, stretch(id, t, REST_S), 2) < (night ? BY_NIGHT : BY_DAY);

/** The dark's creatures that have a way to lie. */
const DARK: ReadonlySet<string> = new Set(['zombie', 'skeleton', 'emberhusk', 'moss_brute', 'duskhound', 'spider', 'skitterling']);
type Dozer = Pick<Mob, 'id' | 'type'> & Partial<Pick<Mob, 'natural' | 'isAggro' | 'passive' | 'mission' | 'siegeRole' | 'hunts' | 'isAlly' | 'isCompanion' | 'rousedUntil'>> & { marchX?: number | null };
/** Whether one of them lies asleep at `t`, seconds on the leader's clock, and `wnow` on this browser's own. */
export const dozes = (m: Dozer, t: number, wnow: number, night: boolean): boolean => !night && !!m.natural && !m.isAggro && !((m.rousedUntil ?? 0) > wnow) && !Number.isFinite(m.marchX) && !m.passive && !m.isAlly && !m.isCompanion && !m.mission && !m.siegeRole && !m.hunts
  && DARK.has(m.type) && draw(m.id, stretch(m.id, t, REST_S), 2) < DOZES;
/** Faster than this is running feet, metres a second. Keys have one pace, the run, and what every hand can slow it with is a heavy blow held ready or the
 *  guard: both are soft, and so is a stick pushed two thirds of its way. The giants of the caves hear by it too (missions/caves/caves.ts). */
export const RUNS_MPS = 9;
/** How near somebody gets who goes `mps` metres a second before it hears them, metres: softly almost to its side, and at a run nobody. */
export const hearsAt = (mps: number): number => 2.4 + (mps > RUNS_MPS ? 0.95 : 0.2) * mps;
/** On its feet and fit to strike, ms after it woke; and among what it is `tired` of (ecs/entity.ts), until when it is not. */
export const WAKING_MS = 1350, WAKES = 'wakes';
export const isWaking = (m: Pick<Mob, 'tired'>, wnow: number): boolean => (m.tired?.[WAKES] ?? 0) > wnow;
/** Once struck it lies down no more for so long, and reels for so long, ms. */
const ROUSED_MS = 25_000, REELS_MS = 1100;
/** Something hurts `m`: asleep, it is up at once, whoever did it. Answers what a player's blow counts for: more where it finds it asleep, still more than usual
 *  while it is getting up, and no more than any other blow while it reels, which has a price of its own (game/perfectDodge.ts). */
export function startle(m: Dozer & Pick<Mob, 'tired' | 'staggerUntil'>, t: number, wnow: number, night: boolean): number {
  const asleep = dozes(m, t, wnow, night);
  if (!asleep && (!isWaking(m, wnow) || (m.staggerUntil ?? 0) > wnow)) return 1;
  if (asleep) m.rousedUntil = wnow + ROUSED_MS;
  m.staggerUntil = Math.max(m.staggerUntil ?? 0, wnow + REELS_MS);
  return asleep ? 2.5 : 1.6;
}

/** What one body remembers of it: seconds it has stood, and whether somebody is about. One first seen has stood long enough to be lying. */
export interface Calm { stood: number; about: boolean }
const STOOD_S = 0.6;
export const makeCalm = (): Calm => ({ stood: STOOD_S, about: false });

export interface Around {
  id: EntityId; t: number; dt: number; night: boolean;
  /** Metres to the nearest player; how fast it goes, metres a second; seconds since it was hurt, struck, or was made much of. */
  near: number; mps: number; sore: number;
  /** It is somebody's: an ally, or the pup. */
  follows: boolean;
}
/** One frame: what it does now, or null while it only stands, or has somebody or something to mind. */
export function stepCalm(me: Calm, a: Around): Pastime | null {
  me.stood = a.mps < 0.15 ? me.stood + a.dt : 0;
  me.about = a.near < (me.about ? SETTLES_M : WAKES_M);
  if (a.sore < SORE_S || me.stood < STOOD_S) return null;
  if (a.follows) return me.stood > ALLY_S ? 'sleep' : null;
  if (me.about) return null;
  if (restsAt(a.id, a.t, a.night)) return 'sleep';
  return draw(a.id, stretch(a.id, a.t, GRAZE_S), 3) < GRAZES ? 'graze' : null;
}
