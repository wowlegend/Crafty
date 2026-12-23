// FishingSlot.tsx: mounts a part of the fishing chunk once it is in: 'Air' in the world, 'View' beside the hands.
import { useGameStore } from '../store/useGameStore.jsx';

export function FishingSlot({ part }: { part: 'Air' | 'View' }) {
  const Part = useGameStore((s) => s.fishViews?.[part]);
  return Part ? <Part /> : null;
}
