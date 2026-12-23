// powers.ts: whether the player owns a way to travel, 'glider' or 'hook': found (gear.ts: the kite waits on the
// watchtower) or won (missions/powers.js). The one switch: every reader asks here.
// `?travel=1` hands both out (a developer's, and the look tools'); `?travel=0` takes both away.
import { GameMethods } from '../GameMethods.ts';
import { useGameStore } from '../store/useGameStore';

const forced = (() => {
  try { return new URLSearchParams(globalThis.location?.search ?? '').get('travel'); } catch { return null; }
})();

/** A way to travel. */
export type TravelPower = 'glider' | 'hook';

/** Whether the player has it; `map` is the pirate's, for the list of keys. */
export function hasPower(name: TravelPower | 'map') {
  if (name === 'map') return useGameStore.getState().missions?.maps?.seen === true;
  if (forced !== null) return forced !== '0';
  return (name === 'glider' && !!useGameStore.getState().travelGear?.glider) || !!GameMethods.hasPower?.(name);
}
