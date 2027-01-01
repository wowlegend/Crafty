// grottos.ts: blue grottos. A rock stands in the sea off a shore, worn hollow: the way in is under the water, and inside there is air, a shore to climb out on, light
// that falls through a hole in its crown, and a pool that shines blue from below. By night its light falls out through a gap over the shore. Here is
// where one stands and how it is shaped; missions/secrets/grottoRock.ts cuts it, grotto.ts says what lies in it. Pure.
import { hash01 } from '../game/grassVariation.ts';
import { seaAt } from '../sea/seaColumn.ts';
import { landBeforeMissions, waveOf } from './heightAt.ts';
import { SEA_LEVEL } from './oceanProfile.ts';
import type { Bed } from './shoals.ts';
import { columnSurface } from './columnSurface.ts';
import { onStack } from './seaStacks.ts';
import { underWave } from './standingWave.ts';
import type { Noise } from './worldNoise.ts';
import { WRECK_SQUARE_M, wreckIn } from './wrecks.ts';

export interface Grotto { key: string; x: number; z: number; /** The bed at its middle. */ y: number; /** Its own +x, the side of the way in, is turned so about y. */ yaw: number }
export const GROTTO_SQUARE_M = 760;
/** How far from its middle it reaches, metres. */
export const GROTTO_REACH_M = 17;
/** Its shape, y 0 the sea's face: [height, radius] of its outside and of its hollow; its beds' height; and how deep its foot goes. */
export const COURSE_M = 1.7, FOOT_Y = -14;
export const OUTER = [[-14, 15.2], [-5, 13.8], [-0.6, 11.7], [0.9, 12.3], [4, 11.6], [8, 9.4], [11, 6.6], [13.2, 2.4], [14.2, 0]] as const;
export const INNER = [[-14, 8.6], [-3, 8.4], [0, 8.9], [3, 8.2], [6, 6.2], [8.4, 3.2], [9.4, 0.4]] as const;
/** The hole in its crown; the way in (its middle, half its width and height); the gap over the shore; and the shore: its two heights, where it begins, half how far round it goes. */
export const SKYLIGHT = { x: 1.1, z: -0.9, r: 1.9 } as const, WAY_IN = { y: -4.4, z: 0.4, wide: 2.3, high: 1.9 } as const, GAP = { y: 3.6, z: 1.2, wide: 0.55, high: 1.7 } as const;
export const SHELF = { low: -0.9, high: 0.75, from: 4.3, wide: 1.35 } as const;
/** What shines in the pool, as its stone was lit by it. */
export const POOL_LIGHTS = [
  { at: [3.5, -3.4, 0.4], color: [0.1, 0.75, 1.15], reach: 13 }, { at: [0.5, -2.2, 3.6], color: [0.06, 0.6, 1], reach: 11 }, { at: [0.5, -2.2, -3.8], color: [0.08, 0.7, 0.95], reach: 11 }, { at: [0, 0.6, 0], color: [0.04, 0.32, 0.5], reach: 10 },
] as const;
/** Where the shell lies on the shore. */
export const PEARL_AT = { x: -6.3, y: 0.72, z: -0.6 } as const;

/** From its own frame to the world. */
export const fromGrotto = (g: Grotto, p: { x: number; y: number; z: number }) => { const c = Math.cos(g.yaw), s = Math.sin(g.yaw); return { x: g.x + p.x * c + p.z * s, y: SEA_LEVEL + p.y, z: g.z - p.x * s + p.z * c }; };

/** The grotto of square (i, j), or null: of the places with room for it the one nearest a shore. None in the pirates' sea, where ships sail and fight, nor in the ice of the wave, `ice`. */
export function grottoIn(i: number, j: number, bed: (x: number, z: number) => Bed, noise2D: Noise, ice = waveOf(noise2D)): Grotto | null {
  const roll = (salt: number) => hash01(i, j, 6600 + salt), landAt = landBeforeMissions(noise2D);
  let best: Grotto | null = null, least = Infinity;
  for (let k = 0; k < 90; k++) {
    const x = Math.floor((i + 0.04 + 0.92 * roll(10 + k * 2)) * GROTTO_SQUARE_M) + 0.5, z = Math.floor((j + 0.04 + 0.92 * roll(11 + k * 2)) * GROTTO_SQUARE_M) + 0.5, here = bed(x, z), down = SEA_LEVEL - here.groundY;
    if (!here.isWater || here.biome === 'swamp' || down < 7 || down > 13 || seaAt(noise2D, Math.floor(x), Math.floor(z), landAt) || (ice && underWave(ice, x, z, 12))) continue;
    let room = true;
    for (let q = 0; q < 16 && room; q++) { const r = q % 2 ? 17 : 9, at = bed(x + Math.sin(q * 0.3927) * r, z + Math.cos(q * 0.3927) * r); room = at.isWater && SEA_LEVEL - at.groundY > 3 && SEA_LEVEL - at.groundY < 13.8; }
    if (!room) continue;
    let shore = 999, way = 0;
    for (let q = 0; q < 16; q++) for (const r of [22, 30, 40, 55, 75, 100, 135]) {
      if (r >= shore) break;
      const sx = x + Math.sin(q * 0.3927) * r, sz = z + Math.cos(q * 0.3927) * r;
      if (!bed(sx, sz).isWater && !onStack(columnSurface(noise2D, Math.floor(sx), Math.floor(sz)).continent)) { shore = r; way = q * 0.3927; }
    }
    if (shore >= least) continue;
    // Its back, where the gap is, looks at the shore: its own -x is (sin way, cos way).
    least = shore; best = { key: `${i} ${j}`, x, z, y: here.groundY, yaw: Math.atan2(Math.cos(way), -Math.sin(way)) };
  }
  if (!best || least > 140) return null;
  const a = Math.floor(best.x / WRECK_SQUARE_M), b = Math.floor(best.z / WRECK_SQUARE_M);
  for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) { const w = wreckIn(u, v, noise2D, ice); if (w && Math.hypot(w.x - best.x, w.z - best.z) < 60) return null; }
  return best;
}

/** Whether what grows on the sea's bed would grow through its rock there. */
export const underGrotto = (g: Grotto, x: number, z: number) => { const r = Math.hypot(x - g.x, z - g.z); return r > 7 && r < 15.5; };
