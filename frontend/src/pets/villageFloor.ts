// villageFloor.ts: how high the village's drawn paving stands, for what is small enough to sink in it.
import { HUB_BUILDINGS } from '../world/hubLayout.ts';

/** How far the drawn flags of the square and of the houses' terraces stand over the floor a body walks on (scripts/art/build-building.py plaza,
 *  terrace): nothing to a boot, and a third of a hen's legs. */
export function flagsAt(x: number, z: number): number {
  const dx = Math.abs(x - 0.5), dz = Math.abs(z - 0.5);
  if (Math.max(dx, dz) < 7.4 && dx + dz < 13.4) return 0.09;
  return HUB_BUILDINGS.some((b) => Math.max(Math.abs(x - b.pos[0] - 0.5), Math.abs(z - b.pos[1] - 0.5)) < 3.6) ? 0.08 : 0;
}
