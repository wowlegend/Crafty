// FriendSerpent.tsx: the Tidewyrm on a friend's line, as whoever stands beside them sees and hears it: the player's own (SerpentView.tsx), from the
// four numbers their page tells (net/ways.ts).
import { useMemo } from 'react';
import { useGameStore } from '../store/useGameStore.tsx';
import type { Point } from '../types/place.ts';
import { SEA_LEVEL } from '../world/oceanProfile.ts';
import Serpent, { type ReadsLine } from './SerpentView.tsx';

/** It is heard as far as the angler's own is (fishing.ts). */
const HEARD_M = 34;
const breaks = (slam: boolean, x: number, z: number) => useGameStore.getState().playSpatialSound?.(slam ? 'wyrmSlam' : 'wyrmRear', [x, SEA_LEVEL, z], 1, HEARD_M);

/** `told`: where the line of the friend at `f` leads, which way that lies from them, and what it is about; null once it is over. */
export default function FriendSerpent({ f, told }: { f: Readonly<Point>; told: () => { x: number; z: number; yaw: number; does: number } | null }) {
  const reads = useMemo<ReadsLine>(() => (out) => {
    const at = told();
    if (!at) return false;
    out.x = at.x; out.z = at.z; out.dx = Math.sin(at.yaw); out.dz = Math.cos(at.yaw); out.does = at.does; out.eye.set(f.x, f.y, f.z);
    return true;
  }, [f, told]);
  return <Serpent reads={reads} breaks={breaks} />;
}
