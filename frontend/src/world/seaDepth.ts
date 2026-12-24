// seaDepth.ts: how deep the water is, for whatever floats (world/seaFace.ts): read from the maps of the ground that the drawn water goes by, which the page
// has already (render/WaterSurface.tsx).
import { getClimateSeed } from './climate.ts';
import { topOf, type Tops } from './waterSight.ts';

/** From SHOAL_M above the water to so many metres in all: past that a wave feels no ground. */
export const RANGE_M = 20;
export const SHOAL_M = 4;

type Map = Tops & { seed: number };
/** The fine map and the wide one. */
const maps: (Map | null)[] = [null, null];
export const takeDepths = (level: 'near' | 'far', map: Map | null) => { maps[level === 'near' ? 0 : 1] = map; };

/** Metres of water at (x, z), RANGE_M - SHOAL_M where it is deeper or no map of this world tells. */
export function depthHere(x: number, z: number) {
  const seed = getClimateSeed(), top = maps.some((m) => m && m.seed !== seed) ? null : topOf(maps, x, z);
  return top === null ? RANGE_M - SHOAL_M : Math.max(-SHOAL_M, Math.min(RANGE_M - SHOAL_M, -top));
}
