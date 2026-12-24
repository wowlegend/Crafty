// pup.js — the storm pup a player keeps: its record, how it grows, and what each stage can do. Pure. The record is the
// player's own (`pup` in the store, saved with the player): { name, stage, wins }. It cannot be lost: nothing hurts it,
// it takes no place in the squad, and one left behind catches up.

export type Stage = 1 | 2 | 3;
/** The body it has at each (HoundBody.tsx). */
export const AGES = Object.freeze({ 1: 'pup', 2: 'youth', 3: 'grown' } as const);
export interface Pup { name: string | null; stage: Stage; wins: number }
interface Biter { speed: number; bite: number; everyMs: number; reach: number; howlMs?: undefined }
export interface Howler extends Omit<Biter, 'howlMs'> { howlMs: number; howlReach: number; howlHit: number; howlMost: number }

/** The three stages: how fast it is, how hard it bites and how often, and what it learned. */
export const STAGES: Readonly<Record<Stage, Readonly<Biter | Howler>>> = Object.freeze({
  1: Object.freeze({ speed: 10, bite: 10, everyMs: 1500, reach: 1.7 }),
  2: Object.freeze({ speed: 13, bite: 24, everyMs: 1200, reach: 2.2 }),
  3: Object.freeze({ speed: 17, bite: 46, everyMs: 1000, reach: 3, howlMs: 9000, howlReach: 10, howlHit: 34, howlMost: 5 }),
});
/** Fights won at its side that each growth asks for, and no more than that once its mission is done. */
export const GROW_WINS = Object.freeze({ 2: 12, 3: 40 });

export const newPup = (): Pup => ({ name: null, stage: 1, wins: 0 });

/** A save's pup, made whole, or null for none. */
export function livePup(raw: { [K in keyof Pup]?: unknown } | null | undefined): Pup | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return {
    name: typeof raw.name === 'string' && raw.name.length <= 24 ? raw.name : null,
    stage: Object.hasOwn(STAGES, raw.stage as PropertyKey) ? Number(raw.stage) as Stage : 1,
    wins: Number.isInteger(raw.wins) && (raw.wins as number) > 0 ? raw.wins as number : 0,
  };
}

/**
 * The stage a pup has earned. It grows by fighting beside its player, and the story never waits for that: the
 * Upside-Down Tower brings the second stage and the treasure island the third, so it stands full grown before the giant.
 */
export function stageOf(pup: Pup, missions: { tower?: { done?: unknown }; maps?: { island?: unknown } } = {}): Stage {
  const tower = missions.tower?.done === true, island = missions.maps?.island === true;
  const second = pup.stage >= 2 || tower || island || pup.wins >= GROW_WINS[2];
  const third = pup.stage >= 3 || island || (second && tower && pup.wins >= GROW_WINS[3]);
  return third ? 3 : second ? 2 : 1;
}
