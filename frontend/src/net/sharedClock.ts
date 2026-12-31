// sharedClock.ts: seconds that all who play together count alike, for what goes by the clock alone and all should see at once (a warm spring's vent). Alone it is
// the world's clock (game/worldClock.ts); with friends it is set by the hour of the day, which the leader tells once a second, whenever it is out by more than that explains.
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { inSession } from './role.ts';

const OUT_S = 2.5;
let ahead = 0, heard = NaN;
export function sharedSeconds() {
  const here = worldNow() / 1000;
  if (!inSession()) return here + ahead;
  const { gameTime, dawnRush } = useGameStore.getState();
  // The hour stands while a night is held for its lord or for a light (game/useDayNightClock.ts), and these go on: only one that moved sets them.
  if (!dawnRush && gameTime !== heard) {
    heard = gameTime;
    const told = gameTime / GAME_UNITS_PER_SECOND;
    if (Number.isFinite(told) && Math.abs(here + ahead - told) > OUT_S) ahead = told - here;
  }
  return here + ahead;
}
