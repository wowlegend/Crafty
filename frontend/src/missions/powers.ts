// powers.ts — what the missions have given the player, by name. The one question to ask is hasPower. The record of it is
// travel/gear.ts's, since a power is the player's own and goes with them to a friend's world.
import { useGameStore } from '../store/useGameStore';
import type { GameState } from '../store/gameState.ts';
import { holds } from '../travel/gear.ts';

export type Power = 'toll' | 'mirror' | 'sunstone' | 'glider' | 'hook';

/** Whether this player has won `name`. */
export const hasPower = (name: Power, state: Partial<Pick<GameState, 'missions' | 'travelGear'>> = useGameStore.getState()) => holds(state, name);
