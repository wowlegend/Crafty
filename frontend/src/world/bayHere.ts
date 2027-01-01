// bayHere.ts: the frozen bay that lies nearest (frozenBays.ts), for the page.
import { BAY_SQUARE_M, bayIn, edgeAt, ICE_FACE, type FrozenBay } from './frozenBays.ts';
import { climateNoise, lawHere, surfaceBlockUnderfoot } from './climate.ts';
import { nearest } from './nearest.ts';
import { iceInSea } from './standingWaveHere.ts';
import { WRECK_SQUARE_M, wreckIn } from './wrecks.ts';

/** How far off its ice is drawn, metres. */
export const BAY_SEEN_M = 460;
/** The bay of square (i, j), or null: none froze over a sunken ship, whose mast would stand through it. */
export function bayOf(i: number, j: number): FrozenBay | null {
  const b = bayIn(i, j, surfaceBlockUnderfoot, iceInSea());
  if (!b) return null;
  const by = b.r + 8, from = (v: number) => Math.floor((v - by) / WRECK_SQUARE_M), to = (v: number) => Math.floor((v + by) / WRECK_SQUARE_M);
  for (let v = from(b.z); v <= to(b.z); v++) for (let u = from(b.x); u <= to(b.x); u++) { const w = wreckIn(u, v, climateNoise(), iceInSea()); if (w && Math.hypot(w.x - b.x, w.z - b.z) < by) return null; }
  return b;
}
// What stands on the ice, or on a jetty where it came, stands on it still: only what reaches down into the water is in its way.
const it = nearest<FrozenBay>(BAY_SQUARE_M, BAY_SEEN_M, bayOf, (b) => b.r, Math.floor(ICE_FACE));
/** None where all the water is ice (law.ts). */
export const bayNear = (x: number, z: number) => (lawHere() === 'winter' ? null : it.near(x, z));
/** Whether what swims and leaps within `wide` metres of (x, z) would come up under its ice. */
export const underIce = (x: number, z: number, wide: number) => { const b = it.here(); return lawHere() === 'winter' || (!!b && Math.hypot(b.x - x, b.z - z) - wide < b.r + 3); };
/** Whether a body at `p` stands on it. */
export const onIce = (b: FrozenBay, p: { x: number; y: number; z: number }) => p.y > ICE_FACE - 0.1 && p.y < ICE_FACE + 2.4 && Math.hypot(b.x - p.x, b.z - p.z) < edgeAt(b, Math.atan2(p.z - b.z, p.x - b.x)) - 0.4;
