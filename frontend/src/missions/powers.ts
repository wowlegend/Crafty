// powers.ts — what the missions have given the player, by name, read from the missions' own records (missions/<id>/rules.js),
// so a power and the mission that gave it can never disagree. The one question to ask is hasPower.
import { useGameStore } from '../store/useGameStore';
import type { GameState } from '../store/gameState.ts';

export type Power = 'toll' | 'mirror' | 'sunstone' | 'glider' | 'hook';

const EARNED: Record<Power, (m: GameState['missions']) => boolean> = {
  toll: (m) => m.bell?.power === true,
  mirror: (m) => m.mirror?.power === true,
  sunstone: (m) => m.mirror?.done === true,
  glider: (m) => m.mirror?.done === true,
  hook: (m) => m.tower?.done === true,
};

/** Whether the player of this world has won `name`. */
export const hasPower = (name: Power, state: Partial<Pick<GameState, 'missions'>> = useGameStore.getState()) => EARNED[name](state.missions ?? {});
