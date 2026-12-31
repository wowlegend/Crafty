// fireflies.ts: the fireflies of a wood, that light up together. In warm woods and fens they hang over the undergrowth in their hundreds, each about a place of its own,
// and every few seconds one starts, its neighbours answer, and the light runs through the whole wood in a wave and goes out behind itself. Where they are is the land's
// and the world's dice, so friends stand in the same wave. Pure: render/FireflyWood.tsx draws them.
import { hash01 } from '../game/grassVariation.ts';
import type { BiomeName } from './biomeTable.ts';

/** The side of a square of land that keeps its own few, metres; and how many squares lie along the side of what is drawn round the player. */
export const SQUARE_M = 4.2;
/** Seconds from one wave to the next at one place; metres from one to the next at one time; the way it runs. */
export const WAVE_S = 11, WAVE_M = 130;
export const WAY = [Math.sin(0.9), Math.cos(0.9)] as const;

/** Fireflies in a square, by what grows there. */
const LIVES: Partial<Record<BiomeName, number>> = { forest: 3.4, swamp: 3.4, jungle: 3, taiga: 1.9, meadow: 1.1, plains: 0.8 };

export interface Under { biome: BiomeName; isWater: boolean; groundY: number }
/**
 * The `k`th firefly of the square (cx, cz) into `out` at `o`: where it hangs (x, the ground, z) and its dice; the dice are -1 where there is none.
 */
export function fireflyIn(cx: number, cz: number, k: number, seed: number, landAt: (x: number, z: number) => Under, out: Float32Array, o: number) {
  const dice = (n: number) => hash01(cx * 4099 + n * 71 + k * 13, cz * 6151 + n * 29 + k * 7, (seed | 0) + n);
  const x = (cx + dice(1)) * SQUARE_M, z = (cz + dice(2)) * SQUARE_M, here = landAt(x, z);
  // They keep to companies: half of the wood has many, and between them are dark places.
  const company = 0.5 + 0.5 * Math.sin(x * 0.071 + Math.sin(z * 0.053) * 1.7) * Math.cos(z * 0.063 + Math.sin(x * 0.041) * 1.3);
  out[o] = x; out[o + 1] = here.groundY; out[o + 2] = z;
  out[o + 3] = here.isWater || dice(3) * 3 > (LIVES[here.biome] ?? 0) * (0.45 + 1.1 * company) ? -1 : dice(4);
  return out[o + 3]! >= 0;
}

/** How bright the wave is at a place, 0 to 1: it comes up fast and dies away behind. `t` in seconds. */
export function waveAt(x: number, z: number, t: number) {
  const w = t / WAVE_S - (x * WAY[0] + z * WAY[1]) / WAVE_M, c = w - Math.floor(w), s = (a: number, b: number) => { const q = Math.min(1, Math.max(0, (c - a) / (b - a))); return q * q * (3 - 2 * q); };
  return s(0, 0.07) * (1 - s(0.26, 0.5));
}
