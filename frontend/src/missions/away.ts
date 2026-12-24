// away.ts: how far this browser's player is, for a scene that is only drawn near by.
import { useGameStore } from '../store/useGameStore.tsx';
import type { Flat } from '../types/place.ts';

/** Metres over the ground to `at`, Infinity before either has a place. */
export function metresTo(at: Flat | null): number {
  const p = useGameStore.getState().playerPosition as Flat | null;
  return at && p ? Math.hypot(p.x - at.x, p.z - at.z) : Infinity;
}
