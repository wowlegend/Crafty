// ground.ts: the ground right under a drawn foot. The game's own index is asked by things that walk whole columns, so it reads each
// a hand's breadth off the place asked for, clear of the seams between cells: on a hillside that is five centimetres too high or too low.
import { useGameStore } from '../store/useGameStore.tsx';
import { OFF_SEAM } from '../world/groundIndex.ts';

/** What a small thing in the air at (x, y, z) comes down on, whatever room there is over it: null inside something solid, or where no ground is known. */
export const groundUnder = (x: number, z: number, y: number): number | null => {
  const g = useGameStore.getState().getMobFloor?.(x - OFF_SEAM, z - OFF_SEAM, y, 0, 0) ?? null;
  return g !== null && Number.isFinite(g) ? g : null;
};

/** The ground's height at (x, z) for a foot near `y`: null where none is known, Infinity in a wall. */
export const groundAt = (x: number, z: number, y: number): number | null => useGameStore.getState().getMobFloor?.(x - OFF_SEAM, z - OFF_SEAM, y) ?? null;
