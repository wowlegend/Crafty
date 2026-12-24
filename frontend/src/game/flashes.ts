// flashes.ts: when the picture last lit up, kept in one place for all that lights a good part of it. Light that comes and goes more than three
// times a second can set off a fit, so what flashes asks here first, whoever's doing it is; what is refused shows without its light.

/** The most flashes that begin within a second, and what lights up so soon after one began is still the same flash. */
const MOST = 3, SECOND_MS = 1000, TOGETHER_MS = 70;
/**
 * Whose light, the least first: a blow's glint, other players' doing, the player's own spells, and the great moments (a boss falls, the hero is
 * struck). Each keeps `apart` ms from one of its own kind or greater, and has `most` of a second's flashes to itself, or `with` of them while
 * the player and others both light up, so that neither puts out the other. A glint comes only where there is room to spare.
 */
const RANKS = ['blow', 'theirs', 'own', 'great'] as const;
export type Whose = (typeof RANKS)[number];
const RULES: Readonly<Record<Whose, { apart: number; most: number; with: number }>> = {
  blow: { apart: 420, most: 2, with: 1 }, theirs: { apart: 420, most: 2, with: 1 }, own: { apart: 320, most: 3, with: 2 }, great: { apart: 420, most: 3, with: 3 },
};

const begun: { at: number; rank: number }[] = [];
const asked: Partial<Record<Whose, number>> = {};

/** Whether a light of `whose` may come up now. Yes means that it does. */
export function mayLight(whose: Whose, now = performance.now()): boolean {
  if (begun.length && now < begun[begun.length - 1].at) { begun.length = 0; asked.own = asked.theirs = -Infinity; } // another clock: a test's
  while (begun.length && now - begun[0].at >= SECOND_MS) begun.shift();
  const rank = RANKS.indexOf(whose), last = begun.at(-1), rule = RULES[whose];
  asked[whose] = now;
  if (last && now - last.at <= TOGETHER_MS) { last.rank = Math.max(last.rank, rank); return true; }
  const about = (w: Whose) => now - (asked[w] ?? -Infinity) < SECOND_MS, both = about('theirs') && (whose !== 'theirs' || about('own'));
  const of = whose === 'blow' ? begun : begun.filter((b) => b.rank === rank);
  if (begun.length >= MOST || of.length >= (both ? rule.with : rule.most) || begun.some((b) => b.rank >= rank && now - b.at < rule.apart)) return false;
  begun.push({ at: now, rank });
  return true;
}

/** A light that blows raise on the land about them. */
interface Lamp { intensity: number; heldTill?: number }
/** How long it stands after each: the blows of a quick string are one light and no flicker. */
const HELD_MS = 130;
/** Raise it to `k`; false where there is no room for its light, and the lamp stays as it was. */
export function raise(lamp: Lamp, k: number, now = performance.now()): boolean {
  if (!(now < (lamp.heldTill ?? 0)) && !mayLight('blow', now)) return false;
  lamp.intensity = Math.max(lamp.intensity, k);
  lamp.heldTill = now + HELD_MS;
  return true;
}
/** One frame of it, to `left` of what it was once nothing holds it. */
export function sinks(lamp: Lamp, left: number, now = performance.now()) {
  if (now < (lamp.heldTill ?? 0)) return;
  lamp.intensity = lamp.intensity < 0.05 ? 0 : lamp.intensity * left;
}
