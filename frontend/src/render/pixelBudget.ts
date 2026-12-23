// pixelBudget — the game canvas spends a PIXEL BUDGET per quality tier, not a pixel ratio (plan
// docs/superpowers/plans/2026-10-27-crafty-steady-cool.md, item a; masterpiece Phase 0g).
//
// The canvas used to be `dpr={[1, q.dprCap]}` with dprCap 2 at high: a 1728x1117 CSS window on an M3 Max drew 7.72 Mpx
// through every full-resolution pass (the scene, the composer's buffers, SMAA, bloom, tone mapping), every frame,
// and Kevin heard it as fans at full speed. A ratio says nothing about cost — the same 2 is 0.6 Mpx on a phone and
// 14.7 Mpx on a 5K display — so each tier names the pixels it can afford (TIERS[tier].budgetPx) and the dpr is
// whatever spends that budget on this window, never above the tier cap or the screen's own ratio, never below 1.
import { useEffect, useState } from 'react';
import { TIERS } from './quality.js';
import type { Tier } from './tierGovernor.ts';

/** The cap the visual baselines were shot under. Capture keeps R3F's legacy `[1, 2]` range so the oracle does not move
 *  (the mobile frame is shot at deviceScaleFactor 2); the budget is a live-play heat change, not a look change. */
export const CAPTURE_DPR_CAP = 2;

/** PURE. The canvas pixel ratio: clamp(min(cap, devicePixelRatio, sqrt(budgetPx / cssPx)), 1, cap). */
export function pixelBudgetDpr({ tier, devicePixelRatio, cssWidth, cssHeight }: { tier: Tier; devicePixelRatio?: number; cssWidth: number; cssHeight: number }) {
  const t = TIERS[tier] || TIERS.low;
  const cap = t.dprCap;
  const native = devicePixelRatio && Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const cssPx = cssWidth * cssHeight;
  const budget = cssPx > 0 ? Math.sqrt(t.budgetPx / cssPx) : cap;
  return Math.min(cap, Math.max(1, Math.min(cap, native, budget)));
}

/** How much sharper than the budget dpr the canvas may draw where three's TAAU rebuilds the frame (the WebGPU temporal
 *  chain, render/nodePostFx.jsx): the world is shaded at 1 / UPSCALE of the canvas at most, FSR's "Quality" ratio. */
export const UPSCALE = 1.5;
/** The upscaled canvas's highest pixel ratio: past 2 the post chain's full-size passes cost more than the eye gains. */
export const UPSCALE_DPR_CAP = 2;

/** PURE. The canvas's pixel ratio under upscaling: the budget dpr times UPSCALE, never past the screen's own ratio or
 *  UPSCALE_DPR_CAP, and never below the budget dpr itself. */
export function upscaledDpr(budgetDpr: number, devicePixelRatio?: number) {
  const native = devicePixelRatio && Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(budgetDpr, Math.min(UPSCALE_DPR_CAP, native, budgetDpr * UPSCALE));
}

/** PURE. The share of the canvas's size the world is shaded at, so it shades what the budget dpr would draw: never
 *  above 1 (a canvas already at or under the budget, as capture's and the perf probe's can be, is shaded whole). */
export function renderScaleFor(budgetDpr: number, canvasDpr: number) {
  return canvasDpr > 0 ? Math.min(1, budgetDpr / canvasDpr) : 1;
}

/** Up to this many points a frame are all shaded; a finer frame shades fewer of its own, down to FEWEST of them. */
const ALL_SHADED = 1.9e6;
/** Two thirds: a fight, a walk and a crowded night look the same (render/crisp.ts, render/sharpTextures.ts), half does not. */
const FEWEST = 0.67;

/** PURE. Of the points a frame would shade, how many it does, TAAU rebuilding the rest. A small screen shades them all: there it saves little. */
export const shadedShare = (points: number) => (points > 0 ? Math.min(1, Math.max(FEWEST, ALL_SHADED / points)) : 1);

const readViewport = () => ({
  devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
  cssWidth: typeof window !== 'undefined' ? window.innerWidth : 0,
  cssHeight: typeof window !== 'undefined' ? window.innerHeight : 0,
});

/** The budget dpr for `tier` on the current window, recomputed on every resize (a window moved to another display
 *  fires one too) and on a tier change. A resize is a rare user action, so a React render per event is acceptable. */
export function usePixelBudgetDpr(tier: Tier) {
  const [viewport, setViewport] = useState(readViewport);
  useEffect(() => {
    const onResize = () => setViewport(readViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return pixelBudgetDpr({ tier, ...viewport });
}
