// stones.ts: where the stones of the lords that fell stand: on a ring about the Hearth's fire, in the order they fell. Pure.
import { HUB_FIRE } from '../../world/hubLayout.ts';
import type { Mark } from './rules.ts';

/** The ring's radius, how many places it has, and where the first is: they begin behind the fire, as a player first sees it, and go out to both sides. */
export const RING = Object.freeze({ r: 3.55, places: 24, from: Math.PI });
/** The `i`th stone's place and the way it looks: at the fire, so that whoever warms themselves there reads them all by turning round. */
export function stonePlace(i: number) {
  const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1), a = RING.from + ((k * Math.PI * 2) / RING.places);
  return { x: HUB_FIRE.x + Math.sin(a) * RING.r, z: HUB_FIRE.z + Math.cos(a) * RING.r, turn: a + Math.PI };
}
const NEAR_M = 1.55;
/** The one somebody at (x, z) stands before. */
export function stoneAt(marks: readonly Mark[], x: number, z: number): Mark | null {
  let best: Mark | null = null, least = NEAR_M;
  marks.forEach((m, i) => { const p = stonePlace(i), d = Math.hypot(p.x - x, p.z - z); if (d < least) { least = d; best = m; } });
  return best;
}
