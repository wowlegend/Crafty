// leafFeel.ts: canopies move in the wind and glow when the sun is behind them, in the land's material, on the leaves' layer alone.
// - Sway: a leaf vertex moves by an offset whose phase is a slow function of its world position, so that neighbouring blocks share almost the same
//   and a canopy moves as one soft mass; the amplitude bounds how far a leaf face can open from the trunk beside it.
// - Translucency: light the leaf gives when the camera looks toward the sun through it.
import { BLOCK_ID } from './blockIds.ts';

/** The leaves layer (layer index == block code). */
export const LEAF_LAYER = BLOCK_ID.leaves;

/** Metres a leaf vertex moves at most, per axis. Small: the seam against a trunk face opens by no more than this. */
export const SWAY_AMP = 0.04;
/** Radians of phase per metre. A 1 m step moves both components' phases by this, so neighbours differ by at most
 *  SWAY_AMP x this x sqrt(2) (0.21 x SWAY_AMP) — a merged quad cannot shear. */
export const SWAY_K = 0.15;
/** Radians per second: two slow, unrelated rates so the motion never reads as a metronome. */
export const SWAY_W = [1.3, 0.9];

/** How strongly a back-lit leaf glows, the lobe's tightness, and the warm tint of light through a leaf. */
export const LEAF_TRANSLUCENCY = 0.55;
export const BACK_POWER = 3;
export const LEAF_SUN = [1.0, 0.9, 0.65];
/** The sun heights the translucency fades between: none at DAY_LO and below, full at DAY_HI and above. */
export const DAY_LO = -0.05;
export const DAY_HI = 0.15;
