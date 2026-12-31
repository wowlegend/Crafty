// e2eDpr.ts: the play specs draw on a processor, where a frame costs by the pixel, so they cap the pixel ratio of every canvas
// (tests/e2e/_fixtures.js). The page's layout stays as it is; only the drawing is smaller. DEV only.

import type { Dpr } from '@react-three/fiber';

/** `dpr` as R3F's Canvas takes it, a number or a [min, max], with neither end above `cap`; no positive number is no cap. */
export function capDpr(dpr: Dpr, cap: unknown): Dpr {
  if (typeof cap !== 'number' || !Number.isFinite(cap) || !(cap > 0)) return dpr;
  if (Array.isArray(dpr)) return [Math.min(dpr[0], cap), Math.min(dpr[1], cap)];
  return Math.min(dpr, cap);
}

/** `dpr` under the cap the e2e fixture writes on the page (`window.__craftyE2eDprCap`); unchanged everywhere else. */
export function e2eDpr(dpr: Dpr) {
  if (!import.meta.env.DEV) return dpr;
  return capDpr(dpr, (globalThis as { __craftyE2eDprCap?: unknown }).__craftyE2eDprCap);
}
