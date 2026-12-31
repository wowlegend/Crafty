import { useGameStore } from '../store/useGameStore.tsx';
import { useBossSystem } from './encounter.ts';

/** Keeps the dragon's fight; shows nothing. */
export default function DragonKeeper() {
  useBossSystem(useGameStore((s) => s.level));
  return null;
}
