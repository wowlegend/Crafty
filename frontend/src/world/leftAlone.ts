// leftAlone.ts: whom the player's own creatures, and what else of theirs strikes by itself, keep their hands off: whoever lies asleep, since the first
// blow at it is the player's to choose (game/wildLife.ts), whoever the player could still bind (game/spare.ts), and a starlit one, which is one of few.
import type { Mob } from '../ecs/entity.ts';
import { readSnareState } from '../game/snareChannel.ts';
import { isSpared } from '../game/spare.ts';
import { dozes } from '../game/wildLife.ts';
import { leaderNow, worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';

/** `foe`: a monster, or the dragon, whom nobody spares. */
export function leftAlone(foe: object): boolean {
  if (!('isMob' in foe)) return false;
  const e = foe as Mob, s = useGameStore.getState(), now = worldNow();
  return dozes(e, leaderNow() / 1000, now, s.isDay === false) || (s.binds > 0 && (!!e.starlit || isSpared(e, now, readSnareState().targetId)));
}
