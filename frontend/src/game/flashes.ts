// flashes.ts: when the picture last lit up, kept in one place for all that lights a good part of it. Light that comes and goes more than three
// times a second can set off a fit, so what flashes asks here first, whoever's doing it is; what is refused shows without its light.

/** The most flashes that begin within a second, and what lights up so soon after one began is still the same flash. */
const MOST = 3, SECOND_MS = 1000, TOGETHER_MS = 70;
/** Whose light, the least first: a glint (a body that whitens, a hand that throws, a far storm), other players' doing, the player's own blows and
 *  parries, their spells, and the great moments (a boss falls, the hero is struck). */
const RANKS = ['glint', 'theirs', 'blow', 'own', 'great'] as const;
export type Whose = (typeof RANKS)[number];
const GLINT = 0, THEIRS = 1, BLOW = 2, OWN = 3, GREAT = 4;
/** From one light to the next of the same kind, ms. */
const APART_MS = 420, OWN_APART_MS = 320;

const begun: { at: number; rank: number }[] = [];
const asked: Partial<Record<Whose, number>> = {};

/** Whether a light of `whose` may come up now. Yes means that it does. */
export function mayLight(whose: Whose, now = performance.now()): boolean {
  if (begun.length && now < begun[begun.length - 1].at) { begun.length = 0; for (const w of RANKS) delete asked[w]; } // another clock: a test's
  while (begun.length && now - begun[0].at >= SECOND_MS) begun.shift();
  const rank = RANKS.indexOf(whose), last = begun.at(-1);
  asked[whose] = now;
  if (last && now - last.at <= TOGETHER_MS) { last.rank = Math.max(last.rank, rank); return true; }
  if (begun.length >= MOST || !hasRoom(rank, now)) return false;
  begun.push({ at: now, rank });
  return true;
}
/** Of a second's three: glints and others together never have more than two, and leave one free while the player strikes, so that their own next
 *  blow is lit; blows leave one for a spell; and while the player and others both light up, others have one and the player's spells two. */
function hasRoom(rank: number, now: number): boolean {
  const lit = (lo: number, hi = lo) => begun.filter((b) => b.rank >= lo && b.rank <= hi);
  const about = (...of: Whose[]) => of.some((w) => now - (asked[w] ?? -Infinity) < SECOND_MS), both = about('theirs') && about('blow', 'own');
  const clear = (of: typeof begun, ms: number) => of.every((b) => now - b.at >= ms);
  switch (rank) {
    case GLINT: return begun.length < (both ? 1 : 2) && clear(begun, APART_MS);
    case THEIRS: return begun.length < (about('blow') ? 2 : MOST) && lit(GLINT, THEIRS).length < 2 && lit(THEIRS).length < (both ? 1 : 2) && clear(lit(THEIRS), APART_MS);
    case GREAT: return clear(lit(GREAT), APART_MS);
    case OWN: return lit(OWN).length < (both ? 2 : MOST) && clear(lit(OWN), OWN_APART_MS);
    default: return lit(BLOW).length < (about('own') ? 2 : MOST) && clear(lit(BLOW, OWN), OWN_APART_MS);
  }
}

/** A light that blows raise on the land about them. */
interface Lamp { intensity: number; heldTill?: number }
/** How long it stands after each: the blows of a quick string are one light and no flicker. */
const HELD_MS = 130;
/** Raise it to `k`; false where `may` finds no room for its light, and the lamp stays as it was. */
export function raise(lamp: Lamp, k: number, may: () => unknown = () => mayLight('blow'), now = performance.now()): boolean {
  if (!(now < (lamp.heldTill ?? 0)) && !may()) return false;
  lamp.intensity = Math.max(lamp.intensity, k);
  lamp.heldTill = now + HELD_MS;
  return true;
}
/** One frame of it, to `left` of what it was once nothing holds it. */
export function sinks(lamp: Lamp, left: number, now = performance.now()) {
  if (now < (lamp.heldTill ?? 0)) return;
  lamp.intensity = lamp.intensity < 0.05 ? 0 : lamp.intensity * left;
}
