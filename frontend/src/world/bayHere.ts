// bayHere.ts: the frozen bay that lies nearest (frozenBays.ts), for the page.
import { BAY_SQUARE_M, bayIn, edgeAt, ICE_FACE, type FrozenBay } from './frozenBays.ts';
import { nearest } from './nearest.ts';

/** How far off its ice is drawn, metres. */
export const BAY_SEEN_M = 460;
const it = nearest<FrozenBay>(BAY_SQUARE_M, BAY_SEEN_M, bayIn, (b) => b.r);
export const bayNear = it.near;
/** Whether what swims and leaps within `wide` metres of (x, z) would come up under its ice. */
export const underIce = (x: number, z: number, wide: number) => { const b = it.here(); return !!b && Math.hypot(b.x - x, b.z - z) - wide < b.r + 3; };
/** Whether a body at `p` stands on it. */
export const onIce = (b: FrozenBay, p: { x: number; y: number; z: number }) => p.y > ICE_FACE - 0.1 && p.y < ICE_FACE + 2.4 && Math.hypot(b.x - p.x, b.z - p.z) < edgeAt(b, Math.atan2(p.z - b.z, p.x - b.x)) - 0.4;
