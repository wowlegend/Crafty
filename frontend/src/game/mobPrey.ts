// mobPrey.ts — which player a mob goes for, when friends share the world. Pure; the AI worker asks once a tick per mob.
//
// The nearest one, but a chase is not dropped for a friend a step closer: two players circling a brute would have it spin
// on the spot. It turns when another is much nearer than the one it chases, which is how a friend pulls a mob off you.

import type { Point } from '../types/place.ts';

/** Another player takes a chasing mob over at this share of the distance to the one it chases. */
export const TURN_AT = 0.6;

/** `vx`, `vz`: how it moves, metres a second. `low`: nearly down, so one fewer dares attack at a time. */
export interface Prey extends Point { id: number; vx?: number; vz?: number; low?: boolean; /** They stand holding a great blow back. */ holds?: boolean }
/** The share of its health a player is nearly down at. */
export const LOW = 0.3;

/** What a mob goes for while a likeness of a player has its eye: no player's number. */
export const DECOY = -1;

/** The player at this browser, by the number a monster knows them by: 0 for whoever leads the world. net/players.ts writes it. */
export const here = { id: 0 };
/** Whether it goes for the player at this browser, and not for a friend or a likeness. One nobody has said it of yet may. */
export const huntsMe = (mob: { prey?: number }) => mob.prey === undefined || mob.prey === here.id;

/** `players` holds at least one. */
export function pickPrey(mob: Point & { prey?: number; isAggro?: boolean }, players: readonly Prey[]): Prey {
  let nearest = players[0], held: Prey | null = null;
  if (players.length === 1) return players[0];
  let nearestSq = Infinity, heldSq = Infinity;
  for (const p of players) {
    const d = (p.x - mob.x) ** 2 + (p.y - mob.y) ** 2 + (p.z - mob.z) ** 2;
    if (d < nearestSq) { nearestSq = d; nearest = p; }
    if (p.id === mob.prey) { held = p; heldSq = d; }
  }
  return held && mob.isAggro && nearestSq > heldSq * TURN_AT * TURN_AT ? held : nearest;
}
