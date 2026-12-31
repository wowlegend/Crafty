// atTheEar.ts: a sound of the player's own hands in a menu: it has no place in the world but theirs.
import { faceView } from '../game/faceView.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import type { VoiceName } from './voiceNames.ts';

export function atTheEar(name: VoiceName, rate = 1) {
  const { gameCamera, playSpatialSound } = useGameStore.getState(), p = faceView.on ? faceView.lens : gameCamera?.position; // on the bag's page the picture, and the ear, are out before the hero
  playSpatialSound?.(name, p ? [p.x, p.y, p.z] : [0, 0, 0], rate, 30);
}
