// mobPrey.js — which player a mob goes for, when friends share the world. Pure; the AI worker asks once a tick per mob.
//
// The nearest one, but a chase is not dropped for a friend a step closer: two players circling a brute would have it spin
// on the spot. It turns when another is much nearer than the one it chases, which is how a friend pulls a mob off you.

/** Another player takes a chasing mob over at this share of the distance to the one it chases. */
export const TURN_AT = 0.6;

/**
 * @param {{ x: number, y: number, z: number, prey?: number, isAggro?: boolean }} mob
 * @param {{ id: number, x: number, y: number, z: number }[]} players at least one
 */
export function pickPrey(mob, players) {
  if (players.length === 1) return players[0];
  let nearest = null, held = null;
  let nearestSq = Infinity, heldSq = Infinity;
  for (const p of players) {
    const d = (p.x - mob.x) ** 2 + (p.y - mob.y) ** 2 + (p.z - mob.z) ** 2;
    if (d < nearestSq) { nearestSq = d; nearest = p; }
    if (p.id === mob.prey) { held = p; heldSq = d; }
  }
  return held && mob.isAggro && nearestSq > heldSq * TURN_AT * TURN_AT ? held : nearest;
}
