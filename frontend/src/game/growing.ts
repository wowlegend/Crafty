// growing.ts: the moment one of the player's creatures becomes the next of its line. The old one leaves the ground, swells and turns to the light of its element;
// what comes down out of that light is the new one. world/creatureEvolution.ts runs it, render/MobModel.tsx draws it, pets/friendFilm.ts films it.

/** On the entity that changes, and then on what it has become (`born`). `at` is the world's clock. */
export interface Change { at: number; colour: string; born?: boolean }

/** How long the old one takes to be all light, and the new one to be itself again. */
export const TURNS_MS = 2300, SETTLES_MS = 1500;
/** How high it hangs at the change, metres. */
export const RISES_M = 0.75;

const smooth = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
/** How much of the body is light, 0 to 1. */
export const lightOf = (c: Change, now: number) => (c.born ? 1 - smooth((now - c.at - 350) / (SETTLES_MS - 350)) : smooth((now - c.at) / (TURNS_MS * 0.75)));
/** How far it swells and draws in again: a heartbeat that quickens, never faster than three a second, since a light that flickers faster can do harm. */
export function swellOf(c: Change, now: number) {
  if (c.born) return 1;
  const t = Math.min(TURNS_MS, Math.max(0, now - c.at)) / 1000;
  return 1 + 0.16 * smooth(t / 1.2) * Math.sin(2 * Math.PI * (0.7 * t + 0.45 * t * t));
}
/** The arc it hangs in: up as the old one, down as the new (`toss`, game/mobSlide.ts). */
export const hangs = (at: number, tall: number) => ({ at, h: RISES_M + tall * 0.1, ms: TURNS_MS * 2 });
/** One that has grown comes down faster than its elder went up. */
export const comesDown = (now: number, tall: number) => ({ at: now - SETTLES_MS * 0.5, h: RISES_M + tall * 0.1, ms: SETTLES_MS });
