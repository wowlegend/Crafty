// pixelBudget.ts: the canvas spends a budget of pixels per tier, not a pixel ratio. The same ratio of 2 is 0.6 Mpx on a phone and
// 14.7 on a 5K screen, and the cost of a frame goes by its pixels. So each tier names what it can afford (TIERS[tier].budgetPx),
// and the ratio is whatever spends that on this window, never above the tier's cap or the screen's own, never below 1.
import { useEffect, useState } from 'react';
import { TIERS } from './quality.js';
import type { Tier } from './tierGovernor.ts';

/** The canvas's pixel ratio. */
export function pixelBudgetDpr({ tier, devicePixelRatio, cssWidth, cssHeight }: { tier: Tier; devicePixelRatio: number; cssWidth: number; cssHeight: number }) {
  const { dprCap, budgetPx } = TIERS[tier];
  return Math.max(1, Math.min(dprCap, devicePixelRatio, Math.sqrt(budgetPx / (cssWidth * cssHeight))));
}

/** How much sharper than the budget's ratio the canvas may draw, since TAAU rebuilds the frame (nodePostFx.tsx): FSR's "Quality" ratio. */
export const UPSCALE = 1.5;
/** The upscaled canvas's highest pixel ratio: past 2 the post chain's full-size passes cost more than the eye gains. */
export const UPSCALE_DPR_CAP = 2;

/** The canvas's pixel ratio under upscaling: never past the screen's own, never below the budget's. */
export const upscaledDpr = (budgetDpr: number, devicePixelRatio: number) => Math.max(budgetDpr, Math.min(UPSCALE_DPR_CAP, devicePixelRatio, budgetDpr * UPSCALE));

/** The share of the canvas's size the world is shaded at, so that it shades what the budget's ratio would draw. */
export const renderScaleFor = (budgetDpr: number, canvasDpr: number) => (canvasDpr > 0 ? Math.min(1, budgetDpr / canvasDpr) : 1);

/** Up to this many points a frame are all shaded; a finer frame shades fewer of its own, down to FEWEST of them. */
const ALL_SHADED = 1.9e6;
/** Two thirds: a fight, a walk and a crowded night look the same (render/crisp.ts, render/sharpTextures.ts), half does not. */
const FEWEST = 0.67;

/** Of the points a frame would shade, how many it does, TAAU rebuilding the rest. A small screen shades them all: there it saves little. */
export const shadedShare = (points: number) => (points > 0 ? Math.min(1, Math.max(FEWEST, ALL_SHADED / points)) : 1);

const readViewport = () => ({ devicePixelRatio: window.devicePixelRatio, cssWidth: window.innerWidth, cssHeight: window.innerHeight });

/** The budget's ratio for `tier` on this window, worked out anew on every resize (a window moved to another display fires one too). */
export function usePixelBudgetDpr(tier: Tier) {
  const [viewport, setViewport] = useState(readViewport);
  useEffect(() => {
    const onResize = () => setViewport(readViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return pixelBudgetDpr({ tier, ...viewport });
}
