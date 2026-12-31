// The village's day, as data: where each of the four goes from their post, by which way, when, and what they do there
// (world/villageDay.ts walks them). Times are seconds of one round, the same on every friend's screen. The ways keep clear of
// everything a body cannot walk through (hubDressing.ts; world/villageDay.test.js holds them to it).
import type { NeighbourRole } from './hubLayout.ts';

type P2 = readonly [x: number, z: number];
export interface Errand {
  /** When they set out, and when they start for home. */
  readonly from: number;
  readonly to: number;
  /** From the post, point by point, to the place. */
  readonly way: readonly P2[];
  /** What they look at there. */
  readonly at: P2;
  /** What the body does there: `sit`, `talk`, or a move of its own (render/folk.ts). */
  readonly does: string;
  /** Whom they meet there: they go only if that one can come too. */
  readonly with?: NeighbourRole;
}

export const ROUND_S = 180;
/** Further off than this nobody makes out who it is they cheer, metres (world/villageCheer.ts). */
export const CHEERS_M = 34;

/** The benches by the fire: where one stands to sit down on each, with the fire ahead. */
const WEST_BENCH: P2 = [-2.36, -4.51], EAST_BENCH: P2 = [3.36, -4.51];

export const ERRANDS: Readonly<Record<NeighbourRole, readonly Errand[]>> = {
  // Mara and Bram meet behind the fire each morning of the round, and have something to say about it.
  smith: [{ from: 6, to: 52, at: [2.65, -6.95], does: 'talk', with: 'merchant', way: [[12.3, -6.85], [11.0, -7.05], [9.7, -6.35], [7.4, -5.3], [5.7, -6.1], [4.0, -6.75]] }],
  merchant: [{ from: 3, to: 50, at: [4.0, -6.75], does: 'talk', with: 'smith', way: [[-11.4, -6.45], [-10.96, -7.25], [-10.53, -7.93], [-10.27, -8.53], [-10.35, -9.05], [-10.52, -9.56], [-9.78, -10.05], [-8.6, -9.4], [-7.6, -8.4], [-5.2, -6.6], [-2.4, -6.7], [0.4, -6.9], [2.65, -6.95]] }],
  guide: [
    { from: 62, to: 86, at: [1.4, 18], does: 'fidget', way: [[-6.1, 9.0], [-4.4, 9.6], [-1.0, 10.1], [0.4, 11.3], [0.6, 12.6]] },            // down the road from the gate
    { from: 100, to: 158, at: [0.5, -3.9], does: 'sit', way: [[-6.1, 9.0], [-5.45, 7.5], [-6.0, 5.8], [-6.3, 4.6], [-5.9, 2.6], [-2.6, -1.9], [-1.7, -3.4], WEST_BENCH] },
  ],
  healer: [
    { from: 58, to: 84, at: [3.2, 7.0], does: 'tend', way: [[8.5, 9.3], [7.7, 8.2], [6.2, 7.6], [4.3, 7.3]] },                              // the flowers by the square
    { from: 112, to: 152, at: [0.5, -3.9], does: 'sit', way: [[8.5, 9.3], [8.0, 7.7], [7.8, 5.6], [6.4, 1.6], [4.2, -2.4], [2.7, -3.4], EAST_BENCH] },
  ],
};
