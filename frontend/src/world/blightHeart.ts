import { TIER_RING, MAX_TIER } from './zoneTier.ts';
import type { Flat } from '../types/place.ts';

// S9: the Blight Heart -- a FIXED, foreshadowed far-frontier lair (NOT a random ambush). The same coord
// every game (the world seed is fixed), so it is a learnable destination you see on the horizon + journey
// toward. Pure (no state) -> unit-testable and capture-safe (its monolith, landmarkShapes.js, stands on the
// skyline of a capture frame, but its light is real-play only). Sits deep in the top zone tier (the most dangerous ring) at a fixed bearing,
// so it reads as "the dark thing at the edge of the world" that the whole run builds toward.
// The compass marker (S9b) + the boss spawn (S9b) both consume this one source.
export const BLIGHT_RADIUS = TIER_RING * MAX_TIER; // 256 * 4 = 1024 blocks -> the outer edge of the deepest tier (pulled in from 1280 2026-06-18: the journey was too long — Kevin). All consumers (boss spawn, FarBeacon, compass, minimap) read blightHeartSite() so they move together.

export function blightHeartSite(): Flat {
  // Fixed NE-ish bearing at BLIGHT_RADIUS; integer coords for clean chunk alignment. ceil (not round) so the
  // rounded diagonal coord's radius stays >= BLIGHT_RADIUS (round-down would pull it just inside the ring).
  const d = Math.ceil(BLIGHT_RADIUS / Math.SQRT2);
  return { x: d, z: d };
}

