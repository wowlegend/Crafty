// The blocks a crag is made of (render/cliffModels.ts models them, coverSolids.ts makes them stop a body): stone broken out of a cliff along its
// joints, no two of its sides as long or as upright. Metres at scale 1, y up, +z down the slope.
import { hash01 } from '../game/grassVariation.ts';

/** The slope it stands on passes this far over its foot at its middle, so its higher blocks lie further back, as steps. */
export const CRAG_SINK = 1.4;
/** How far its beds lie from level, metres a metre: they were laid down flat and tilted since, all alike. */
const DIP = 0.1;

/** Where each has its middle across and down the slope, its half widths, and from what height to what. */
const BLOCKS = [
  { at: [-1.05, 0.25], half: [0.98, 0.95], low: 0, high: 0.7 },
  { at: [0.55, 0.45], half: [0.92, 1.1], low: 0, high: 1.12 },
  { at: [1.7, 0.05], half: [0.52, 0.7], low: 0, high: 0.5 },
  { at: [-0.5, -0.35], half: [1.02, 0.95], low: 0.62, high: 1.5 },
  { at: [1.0, -0.5], half: [0.7, 0.85], low: 0.7, high: 1.9 },
  { at: [0.1, -1], half: [0.85, 0.85], low: 1.4, high: 2.45 },
] as const;
export const CRAG_CORNERS = 8;

export const CRAG_BLOCKS = BLOCKS.map(({ at: [mx, mz], half: [hx, hz], low, high }, b) => {
  let rolls = 0;
  const roll = (lo: number, hi: number) => lo + (hi - lo) * hash01(b, rolls++, 311);
  const turn = roll(-0.42, 0.42), c = Math.cos(turn), s = Math.sin(turn), tall = high - low;
  const corners = ([[1, 1], [-1, 1], [-1, -1], [1, -1]] as const).flatMap(([u, v]) => {
    const p = [[u * hx * roll(0.93, 1.08), v * (hz - hz * roll(0.08, 0.8))], [u * (hx - hx * roll(0.06, 0.75)), v * hz * roll(0.93, 1.1)]] as const;
    return u === v ? p : [p[1], p[0]];
  });
  // Each corner leans its own way, and its top is worn down more or less.
  const lean = corners.map(() => roll(-0.16, 0.13)), worn = corners.map(() => roll(0, 0.2) * Math.min(1, tall));
  return {
    middle: [mx, mz] as const, tall, heart: [mx, high + mx * 0.8 * DIP, mz] as const,
    /** Corner `k` (round and round) at `t` of its height, `wide` times as far out. */
    corner(k: number, t: number, wide = 1) {
      const q = k % CRAG_CORNERS, [x, z] = corners[q]!, w = wide * (1 + lean[q]! * (t - 0.4)), px = mx + (x * c - z * s) * w, pz = mz + (x * s + z * c) * w;
      return [px, low + tall * t - worn[q]! * t + (px - mx * 0.2) * DIP, pz] as const;
    },
  };
});
