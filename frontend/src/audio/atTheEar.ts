// atTheEar.ts: a sound of the player's own hands in a menu: it has no place in the world but theirs.
import { useGameStore } from '../store/useGameStore.tsx';
import type { VoiceName } from './voiceNames.ts';

export function atTheEar(name: VoiceName, rate = 1) {
  const { gameCamera, playSpatialSound } = useGameStore.getState(), p = gameCamera?.position;
  playSpatialSound?.(name, p ? [p.x, p.y, p.z] : [0, 0, 0], rate, 30);
}
