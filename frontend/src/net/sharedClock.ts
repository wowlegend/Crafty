// sharedClock.ts: seconds that all who play together count alike, for what goes by the clock alone and all should see at once (a warm spring's vent). Alone it is
// the world's clock (game/worldClock.ts); with friends it is set by the hour of the day, which the leader tells once a second, whenever it is out by more than that explains.
import { GAME_UNITS_PER_SECOND } from '../game/dayNight.ts';
import { worldNow } from '../game/worldClock.ts';
import { useGameStore } from '../store/useGameStore.tsx';
import { inSession } from './role.ts';

const OUT_S = 2.5;
let ahead = 0;
export function sharedSeconds() {
  const here = worldNow() / 1000;
  if (!inSession()) return here + ahead;
  const { gameTime, dawnRush } = useGameStore.getState(), told = gameTime / GAME_UNITS_PER_SECOND;
  if (!dawnRush && Number.isFinite(told) && Math.abs(here + ahead - told) > OUT_S) ahead = told - here;
  return here + ahead;
}
