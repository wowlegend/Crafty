// leftAlone.ts: whom the player's own creatures, and what else of theirs strikes by itself, keep their hands off: whoever the player
// could still bind (game/spare.ts).
import type { Mob } from '../ecs/entity.ts';
import { readSnareState } from '../game/snareChannel.ts';
import { isSpared } from '../game/spare.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** `foe`: a monster, or the dragon, whom nobody spares. */
export function leftAlone(foe: object): boolean {
  if (!('isMob' in foe)) return false;
  return useGameStore.getState().binds > 0 && isSpared(foe as Mob, worldNow(), readSnareState().targetId);
}
